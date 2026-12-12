import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EmptyState, PageHeader, Section, Stat, StatGrid } from '@/shared/ui';
import { getBarnContext } from '@/features/livestock/barns-data';
import { getHeadFile } from '@/features/livestock/head-file-queries';
import { getPenArchive } from '@/features/livestock/pens-queries';
import { PEN_DIRECTION_LABEL, PEN_REASON_LABEL, type PenMoveReason } from '@/features/livestock/pens';
import {
  ANIMAL_SEX_LABEL,
  ANIMAL_STATUS_LABEL,
  SPECIES_LABEL,
} from '@/features/livestock/animals-labels';

export const dynamic = 'force-dynamic';

const dateOnly = (value: string | null | undefined) =>
  value ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('ar-EG') : '—';

const kilos = (value: string | number | null | undefined) =>
  value === null || value === undefined ? '—' : `${Number(value)} كجم`;

const reasonLabel = (reason: string) => PEN_REASON_LABEL[reason as PenMoveReason] ?? reason;

/**
 * المستوى الثالث: بطاقة الرأس — نوعه، وزنه الحالي، تاريخ أوزانه، والحركات اللي
 * مر بيها بين العنابر. الرقم هو رقم المالك نفسه، ومفيش وزن بيتخمن.
 */
export default async function BarnHeadPage({
  params,
}: Readonly<{ params: Promise<{ penId: string; animalId: string }> }>) {
  const { penId, animalId } = await params;
  const context = await getBarnContext();
  if (!context.projectId) notFound();
  const projectId = context.projectId;

  const [file, archive] = await Promise.all([getHeadFile(projectId, animalId), getPenArchive(projectId)]);
  if (!file.head) notFound();

  const head = file.head;
  const movements = archive.filter((row) => row.animal_id === animalId);

  return (
    <section className="stack-lg">
      <PageHeader
        eyebrow={context.organizationName}
        title={`الرأس ${head.owner_number}`}
        description={`${SPECIES_LABEL[head.species] ?? head.species} · ${ANIMAL_SEX_LABEL[head.sex] ?? head.sex} · ${ANIMAL_STATUS_LABEL[head.status] ?? head.status}`}
        backHref={`/livestock/barns/${penId}`}
        backLabel="رجوع إلى العنبر"
      />
      <StatGrid label="ملخص الرأس">
        <Stat label="الوزن الحالي" value={kilos(file.readiness?.current_weight_kg)} hint={file.readiness?.last_weighed_on ? `آخر وزن ${dateOnly(file.readiness.last_weighed_on)}` : 'مفيش وزن مسجل'}
        />
        <Stat label="عدد الأوزان المسجلة" value={file.weights.length} />
        <Stat label="العنبر" value={file.pen?.name ?? '—'} hint={file.pen?.since ? `من ${dateOnly(file.pen.since)}` : undefined} />
      </StatGrid>

      <Section title="بيانات الرأس" description="اللي اتسجل وقت إدخال الرأس.">
        <dl className="detail-list">
          <div><dt>الرقم</dt><dd>{head.owner_number}</dd></div>
          <div><dt>النوع</dt><dd>{SPECIES_LABEL[head.species] ?? head.species}</dd></div>
          <div><dt>الجنس</dt><dd>{ANIMAL_SEX_LABEL[head.sex] ?? head.sex}</dd></div>
          <div><dt>الحالة</dt><dd>{ANIMAL_STATUS_LABEL[head.status] ?? head.status}</dd></div>
          <div><dt>اللون</dt><dd>{head.color ?? '—'}</dd></div>
          <div><dt>تاريخ الدخول</dt><dd>{dateOnly(head.entry_date)}</dd></div>
        </dl>
      </Section>

      <Section title="تاريخ الأوزان" description={file.weights.length === 0 ? 'مفيش أوزان مسجلة للرأس ده.' : `${file.weights.length} وزن، الأحدث الأول.`}>
        {file.weights.length === 0 ? (
          <EmptyState title="مفيش أوزان" description="الوزن بيتسجل من شاشة التسجيل، وبيظهر هنا بتاريخه." compact />
        ) : (
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">أوزان الرأس: التاريخ والوزن والملاحظة</caption>
              <thead>
                <tr>
                  <th scope="col">التاريخ</th>
                  <th scope="col" className="num">الوزن</th>
                  <th scope="col">ملاحظة</th>
                </tr>
              </thead>
              <tbody>
                {file.weights.map((row) => (
                  <tr key={`${row.weighed_on}-${row.weight_kg}`}>
                    <td data-label="التاريخ">{dateOnly(row.weighed_on)}</td>
                    <td data-label="الوزن" className="num">{kilos(row.weight_kg)}</td>
                    <td data-label="ملاحظة">{row.note ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="الحركات" description={movements.length === 0 ? 'مفيش حركة مسجلة للرأس ده.' : `${movements.length} حركة، الأحدث الأول.`}>
        {movements.length === 0 ? (
          <EmptyState title="مفيش حركات" description="دخول الرأس أو نقله بين العنابر بيتسجل هنا." compact />
        ) : (
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">حركات الرأس: التاريخ والعنبر والاتجاه والسبب</caption>
              <thead>
                <tr>
                  <th scope="col">التاريخ</th>
                  <th scope="col">العنبر</th>
                  <th scope="col">الحركة</th>
                  <th scope="col">السبب</th>
                  <th scope="col">العنبر التاني</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((row) => (
                  <tr key={row.movement_id}>
                    <td data-label="التاريخ">{dateOnly(row.occurred_on)}</td>
                    <td data-label="العنبر">{row.pen_id === penId ? 'العنبر الحالي' : row.other_pen_name ?? '—'}</td>
                    <td data-label="الحركة">{PEN_DIRECTION_LABEL[row.direction] ?? row.direction}</td>
                    <td data-label="السبب">{reasonLabel(row.reason)}</td>
                    <td data-label="العنبر التاني">{row.other_pen_name ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <p className="muted">
        الملف الكامل للرأس (التكاليف والجاهزية والسجل الكامل):{' '}
        <Link href={`/projects/${projectId}/livestock/animals/${animalId}`}>فتح ملف الرأس</Link>
      </p>
    </section>
  );
}
