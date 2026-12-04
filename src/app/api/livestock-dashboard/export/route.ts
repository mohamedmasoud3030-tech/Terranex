import { getActiveOrganization } from '@/features/organizations/context';
import { buildLivestockDashboard, parseDateRange } from '@/features/livestock/dashboard';
import { buildDashboardCsv, dashboardCsvFilename } from '@/features/livestock/dashboard-csv';
import { loadLivestockDashboardInput } from '@/features/livestock/dashboard-queries';

export const dynamic = 'force-dynamic';

/**
 * CSV of the farm dashboard for the same period the page is showing.
 *
 * Same loader, same builder, same numbers: the export cannot drift from the
 * screen because there is exactly one aggregation. The session cookie is the
 * only authority — every read model is queried through the signed-in client,
 * so row-level security decides what this file may contain.
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const range = parseDateRange(url.searchParams.get('from'), url.searchParams.get('to'));

  const { organization } = await getActiveOrganization();
  if (!organization) {
    return new Response('لا توجد منظمة نشطة لهذه الجلسة.', {
      status: 400,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  const input = await loadLivestockDashboardInput(organization.id);
  const csv = buildDashboardCsv(buildLivestockDashboard(input, range));

  return new Response(csv, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${dashboardCsvFilename(range)}"`,
      'cache-control': 'no-store',
    },
  });
}
