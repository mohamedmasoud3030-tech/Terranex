import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EmptyState, PageHeader, Section, Stat, StatGrid } from '@/shared/ui';
import { getBarnContext } from '@/features/livestock/barns-data';
import { getPenArchive, getPenHeads, getPens } from '@/features/livestock/pens-queries';
import { PEN_DIRECTION_LABEL, PEN_REASON_LABEL, type PenMoveReason } from '@/features/livestock/pens';
import { SPECIES_LABEL, SEX_LABEL } from '@/features/livestock/labels';

export const dynamic = 'force-dynamic';

const dateOnly = (value: string | null | undefined) =>
  value ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('ar-EG') : '—';

const reasonLabel = (reason: string) => PEN_REASON_LABEL[reason as PenMoveReason] ?? reason;

/**
 * المستوى الثاني: قائمة الرؤوس اللي في العنبر بأرقامها، وتحتها سجل الحركة
 * اللي حصلت في العنبر ده بالتحديد. الأرقام بتتعرض زي ما هي، مش تسلسل.
 */
export default async function BarnPage({ params }: Readonly<{ params: Promise<{ penId: string }> }>) {
  const { penId } = await params;
  const context = await getBarnContext();
  if (!context.projectId) notFound();
  const projectId = context.projectId;

  const [pens, heads, archive] = await Promise.all([
    getPens(projectId),
    getPenHeads(projectId),
    getPenArchive(projectId),
  ]);
  const pen = pens.find((row) => row.pen_id === penId);
  if (!pen) notFound();

  const penHeads = heads.filter((row) => row.pen_id === penId);
  const penMoves = archive.filter((row) => row.pen_id === penId);

  return (
    <section className="stack-lg">
      <PageHeader
        eyebrow={context.organizationName}
        title={pen.name}
        description="الرؤوس اللي في العنبر بأرقامها، وتحتها سجل الحركة بتاع العنبر ده."
        backHref="/livestock/barns"
        backLabel="كل العنابر"
      />
      <StatGrid label="ملخص العنبر">
        <Stat label="رؤوس في العنبر دلوقتي" value={`${pen.heads} رأس`} />
        <Stat label="حركات مسجلة" value={penMoves.length} />
        {pen.capacity_heads ? <Stat label="السعة" value={`${pen.capacity_heads} رأس`} /> : null}
      </StatGrid>

      <Section title="الرؤوس" description={penHeads.length === 0 ? 'مفيش رؤوس مسجلة بأرقامها في العنبر ده.' : `${penHeads.length} رأس بأرقامهم.`}>
        {penHeads.length === 0 ? (
          <EmptyState
            title="مفيش رؤوس مسجلة في العنبر"
            description="الرأس بيظهر هنا لما يتسجل برقمه ويتحط في العنبر."
            compact
          />
        ) : (
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">رؤوس العنبر: الرقم والنوع والجنس ومن إمتى في العنبر</caption>
              <thead>
                <tr>
                  <th scope="col">رقم الرأس</th>
                  <th scope="col">النوع</th>
                  <th scope="col">الجنس</th>
                  <th scope="col">في العنبر من</th>
                </tr>
              </thead>
              <tbody>
                {penHeads.map((row) => (
                  <tr key={row.animal_id}>
                    <td data-label="رقم الرأس">
                      <Link href={`/livestock/barns/${penId}/heads/${row.animal_id}`}>
                        <strong>{row.owner_number}</strong>
                      </Link>
                    </td>
                    <td data-label="النوع">{SPECIES_LABEL[row.species] ?? row.species}</td>
                    <td data-label="الجنس">{SEX_LABEL[row.sex] ?? row.sex}</td>
                    <td data-label="في العنبر من">{dateOnly(row.pen_since)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="سجل الحركة" description={penMoves.length === 0 ? 'مفيش حركة اتسجلت في العنبر ده لسه.' : `${penMoves.length} حركة، الأحدث الأول.`}>
        {penMoves.length === 0 ? (
          <EmptyState title="مفيش حركة في العنبر" description="كل دخول أو خروج أو نقل بيتسجل هنا بتاريخه وسببه." compact />
        ) : (
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">سجل حركة العنبر: التاريخ والاتجاه والرقم والسبب</caption>
              <thead>
                <tr>
                  <th scope="col">التاريخ</th>
                  <th scope="col">الحركة</th>
                  <th scope="col">رقم الرأس</th>
                  <th scope="col">السبب</th>
                  <th scope="col">العنبر التاني</th>
                  <th scope="col">ملاحظة</th>
                </tr>
              </thead>
              <tbody>
                {penMoves.map((row) => (
                  <tr key={row.movement_id}>
                    <td data-label="التاريخ">{dateOnly(row.occurred_on)}</td>
                    <td data-label="الحركة">{PEN_DIRECTION_LABEL[row.direction] ?? row.direction}</td>
                    <td data-label="رقم الرأس">
                      <Link href={`/livestock/barns/${penId}/heads/${row.animal_id}`}>{row.owner_number}</Link>
                    </td>
                    <td data-label="السبب">{reasonLabel(row.reason)}</td>
                    <td data-label="العنبر التاني">{row.other_pen_name ?? '—'}</td>
                    <td data-label="ملاحظة">{row.note ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </section>
  );
}
