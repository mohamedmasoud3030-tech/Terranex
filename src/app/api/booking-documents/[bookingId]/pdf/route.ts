import { createClient } from '@/shared/supabase/server';
import { getSlaughterBooking } from '@/features/livestock/animals-queries';
import { availableDocuments, bookingReference, isBookingDocumentType } from '@/features/livestock/booking-documents';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/;
const text = (status: number, body: string) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

/**
 * A5 PDF of the booking paper, rendered on the server from the same print page
 * the owner sees. The signed-in session cookie is the only authority: the
 * booking is read through the signed-in client first (row-level security), and
 * the page is fetched with that same cookie, so nobody can print another
 * organization's booking. Nothing is stored and nothing is sent.
 */
export async function GET(request: Request, { params }: { params: Promise<{ bookingId: string }> }): Promise<Response> {
  const { bookingId } = await params;
  const url = new URL(request.url);
  const type = url.searchParams.get('type');
  if (!SAFE_ID.test(bookingId) || !isBookingDocumentType(type)) return text(400, 'طلب غير صحيح.');

  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return text(401, 'سجّل الدخول الأول.');
  const row = await getSlaughterBooking(bookingId);
  if (!row) return text(404, 'الحجز مش موجود.');
  if (!availableDocuments(row.status).includes(type)) return text(409, 'الورقة دي مش متاحة لحالة الحجز.');

  const cookie = request.headers.get('cookie') ?? '';
  const target = `${url.origin}/print/booking/${bookingId}?type=${type}&pdf=1`;
  // Printing is the path that always works. If the server browser cannot start
  // (no binary on this host, a cold function, a timeout) the owner lands on the
  // same sheet with the print button instead of a wall of text.
  const fallback = new Response(null, {
    status: 303,
    headers: { location: `/print/booking/${bookingId}?type=${type}&pdf=unavailable` },
  });
  try {
    const [{ default: puppeteer }, { default: chromium }] = await Promise.all([
      import('puppeteer-core'),
      import('@sparticuz/chromium'),
    ]);
    const executablePath = process.env.CHROME_PATH || (await chromium.executablePath());
    const browser = await puppeteer.launch({
      executablePath,
      args: process.env.CHROME_PATH ? ['--no-sandbox', '--disable-gpu'] : chromium.args,
      headless: true,
    });
    try {
      const page = await browser.newPage();
      await page.setExtraHTTPHeaders({ cookie });
      const response = await page.goto(target, { waitUntil: 'networkidle0', timeout: 30_000 });
      if (!response || !response.ok()) return fallback;
      await page.evaluate(() => document.fonts.ready);
      const pdf = await page.pdf({ format: 'A5', printBackground: true, preferCSSPageSize: true });
      const filename = `${bookingReference(type, row)}.pdf`;
      return new Response(Buffer.from(pdf), {
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': `attachment; filename="${filename}"`,
          'cache-control': 'private, no-store',
        },
      });
    } finally {
      await browser.close();
    }
  } catch {
    return fallback;
  }
}
