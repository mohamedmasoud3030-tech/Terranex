import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/shared/supabase/server';
import { getProject } from '@/features/projects/queries';
import { getSlaughterBooking } from '@/features/livestock/animals-queries';
import {
  buildBookingDocument,
  isBookingDocumentType,
  whatsappShareUrl,
} from '@/features/livestock/booking-documents';
import { DocumentActions } from './actions-bar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ورقة حجز', robots: { index: false, follow: false } };

const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/;

/**
 * Clean customer paper (A5): no menu, no buttons on paper. `?pdf=1` is the
 * server PDF renderer's own view of this same page, so the PDF and the print
 * can never differ.
 */
export default async function BookingDocumentPage({ params, searchParams }: Readonly<{
  params: Promise<{ bookingId: string }>;
  searchParams: Promise<{ type?: string; pdf?: string }>;
}>) {
  const { bookingId } = await params;
  const query = await searchParams;
  if (!SAFE_ID.test(bookingId)) notFound();
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');

  const row = await getSlaughterBooking(bookingId);
  if (!row) notFound();
  const type = isBookingDocumentType(query.type) ? query.type : row.status === 'DELIVERED' ? 'receipt' : 'invoice';
  const project = await getProject(row.project_id);
  const doc = buildBookingDocument(type, row, project?.name ?? 'تيرانكس');
  if (!doc) notFound();

  const base = `/print/booking/${bookingId}`;
  const backHref = `/projects/${row.project_id}/livestock/animals#bookings`;
  return <main className="doc-page">
    {query.pdf === '1' ? null : <DocumentActions
      pdfUnavailable={query.pdf === 'unavailable'}
      pdfHref={`/api/booking-documents/${bookingId}/pdf?type=${type}`}
      whatsappHref={whatsappShareUrl(doc.whatsappText)}
      whatsappText={doc.whatsappText}
      backHref={backHref} />}
    <article className="doc-sheet" aria-label={doc.title}>
      <header className="doc-head">
        <div>
          <p className="doc-farm">{doc.farmName}</p>
          <h1>{doc.title}</h1>
        </div>
        <div className="doc-meta">
          <p><span>الرقم المرجعي</span><b dir="ltr">{doc.reference}</b></p>
          <p><span>التاريخ</span><b>{doc.dateText}</b></p>
        </div>
      </header>
      <p className="doc-customer"><span>العميل</span> <strong>{doc.customerName}</strong></p>
      {/* The contact the booking was taken with. A missing address prints as a
          blank line the owner can write on, never as the word "null". */}
      <p className="doc-customer"><span>الموبايل</span> <b dir="ltr">{doc.customerPhone ?? '\u00A0'}</b></p>
      <p className="doc-customer"><span>العنوان</span> <span>{doc.customerAddress ?? '\u00A0'}</span></p>
      <div className="doc-rows" role="list">
        {doc.lines.map((line) => <p key={line.label} role="listitem" className={line.strong ? 'doc-row strong' : 'doc-row'}>
          <span>{line.label}</span>
          <b>{line.value}</b>
        </p>)}
      </div>
      {doc.note ? <p className="doc-note">{doc.note}</p> : null}
      {doc.confirmation ? <div className="doc-confirm">
        <p>{doc.confirmation}</p>
        <div className="doc-sign"><span>توقيع المستلم</span><i /></div>
      </div> : null}
      <footer className="doc-foot">شكرًا لتعاملكم مع {doc.farmName}</footer>
    </article>
    {query.pdf === '1' ? null : <p className="doc-hint">
      {type === 'invoice' && row.status === 'DELIVERED'
        ? <a href={`${base}?type=receipt`}>افتح إيصال التسليم</a>
        : type === 'receipt' ? <a href={`${base}?type=invoice`}>افتح فاتورة الحجز</a> : null}
    </p>}
  </main>;
}
