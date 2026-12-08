import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Banner, EmptyState, Section, Stat, StatGrid, StatusBadge } from '@/shared/ui';
import { getCurrentMembership } from '@/features/finance/queries';
import { getProject } from '@/features/projects/queries';
import { ForbiddenCard, WorkspaceChrome } from '@/features/workspace/chrome';
import { getHeadFile } from '@/features/livestock/head-file-queries';
import {
  ANIMAL_SEX_LABEL,
  ANIMAL_STATUS_LABEL,
  ANIMAL_STATUS_TONE,
  SPECIES_LABEL,
} from '@/features/livestock/animals-labels';
import { COST_CATEGORY_LABEL } from '@/features/livestock/batch-money';
import { formatMinorUnits } from '@/shared/money';

export const dynamic = 'force-dynamic';

const dateOnly = (value: string | null | undefined) =>
  value ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('ar-EG') : '-';

const kilos = (value: string | number | null | undefined) =>
  value === null || value === undefined ? null : Number(value);

/**
 * One head, one page: his number and where he stands, what he weighed and when,
 * what he ate and cost, whether he is still inside a withdrawal period, and what
 * he returned once he left. Every figure is a posted fact; a missing weight shows
 * a dash instead of a guess.
 */
export default async function LivestockHeadFilePage({ params }: Readonly<{
  params: Promise<{ projectId: string; animalId: string }>;
}>) {
  const { projectId, animalId } = await params;
  const project = await getProject(projectId);
  if (project?.sector !== 'LIVESTOCK') notFound();
  const membership = await getCurrentMembership(project.organization_id);
  if (!membership) {
    return <ForbiddenCard projectId={projectId} message="لا تسمح عضويتك الحالية بقراءة ملف الرأس." />;
  }

  const file = await getHeadFile(projectId, animalId);
  if (!file.head) notFound();

  const head = file.head;
  const readiness = file.readiness;
  const currency = readiness?.currency ?? project.reporting_currency;
  const entryWeight = kilos(readiness?.arrival_weight_kg ?? readiness?.purchase_weight_kg ?? head.entry_weight_kg);
  const currentWeight = kilos(readiness?.current_weight_kg);
  const gain = entryWeight !== null && currentWeight !== null ? currentWeight - entryWeight : null;
  const withdrawalActive = readiness?.withdrawal_until
    ? new Date(`${readiness.withdrawal_until.slice(0, 10)}T23:59:59`) >= new Date()
    : false;

  return <section className="stack animals-page">
    <WorkspaceChrome projectId={projectId} active="livestock-animals" sector="LIVESTOCK"
      title={`الرأس ${head.owner_number}`} subtitle={project.name}
      internalReference={project.internal_reference} lifecycleState={project.lifecycle_state} />
    <p className="muted">
      <Link href={`/projects/${projectId}/livestock/animals`}>رجوع لسجل الحيوانات</Link>
    </p>
    <div className="batch-money-head">
      <strong>{head.owner_number}</strong>
      <span className="muted">
        {SPECIES_LABEL[head.species] ?? head.species} · {ANIMAL_SEX_LABEL[head.sex] ?? head.sex}
        {head.color ? ` · اللون ${head.color}` : ''} · الدفعة {head.cohort_reference}
        {file.pen ? ` · الحظيرة ${file.pen.name}` : ''}
      </span>
      <StatusBadge tone={ANIMAL_STATUS_TONE[head.status]}>{ANIMAL_STATUS_LABEL[head.status]}</StatusBadge>
    </div>

    {withdrawalActive ? <Banner tone="warning" role="note">
      الرأس ده لسه في فترة سحب الدواء لحد {dateOnly(readiness?.withdrawal_until)}. مينفعش يتباع أو يتذبح قبل التاريخ ده.
    </Banner> : null}

    <Section title="الأرقام" description="من الأوزان والقيود المسجلة على الرأس نفسه.">
      <StatGrid label="ملف الرأس">
        <Stat label="الوزن الحالي" value={currentWeight === null ? '-' : `${currentWeight} كجم`}
          hint={readiness?.last_weighed_on ? `آخر وزن ${dateOnly(readiness.last_weighed_on)}` : 'لسه مفيش وزن مسجل'} />
        <Stat label="الوزن الداخل بيه" value={entryWeight === null ? '-' : `${entryWeight} كجم`}
          hint={head.entry_date ? `دخل ${dateOnly(head.entry_date)}` : undefined} />
        <Stat label="الزيادة" value={gain === null ? '-' : `${Math.round(gain * 1000) / 1000} كجم`}
          hint={readiness?.target_weight_kg ? `المستهدف ${readiness.target_weight_kg} كجم` : undefined}
          tone={gain === null ? undefined : gain >= 0 ? 'positive' : 'negative'} />
        <Stat label="التكلفة لحد دلوقتي"
          value={readiness?.cost_so_far_minor_units ? formatMinorUnits(readiness.cost_so_far_minor_units, currency) : '-'}
          hint="علف وتحصين ونقل مسجلين على الرأس" />
      </StatGrid>
    </Section>

    {file.profit ? <Section title="النتيجة" description="الرأس خرج من المزرعة، دي نتيجته.">
      <StatGrid label="نتيجة الرأس">
        <Stat label="التكلفة" value={formatMinorUnits(file.profit.total_cost_minor_units, file.profit.currency)} />
        <Stat label="الإيراد" value={formatMinorUnits(file.profit.revenue_minor_units, file.profit.currency)} />
        <Stat label="الهامش" value={formatMinorUnits(file.profit.margin_minor_units, file.profit.currency)}
          tone={BigInt(file.profit.margin_minor_units) < 0n ? 'negative' : 'positive'} />
        <Stat label="اللحم الصافي" value={file.profit.head_net_meat_kg ? `${file.profit.head_net_meat_kg} كجم` : '-'}
          hint={file.profit.exit_on ? `خرج ${dateOnly(file.profit.exit_on)}` : undefined} />
      </StatGrid>
    </Section> : null}

    <Section title="الأوزان" description="كل وزنة مسجلة، الأحدث الأول.">
      {file.weights.length === 0 ? <EmptyState compact title="لسه مفيش أوزان" description="أول ما تسجل وزن، هتلاقيه هنا." />
        : <ul className="animals-booking-list">
          {file.weights.map((row) => <li key={`${row.weighed_on}-${row.weight_kg}`} className="animals-booking">
            <div className="animals-booking-head">
              <strong>{row.weight_kg} كجم</strong>
              <span className="muted">{dateOnly(row.weighed_on)}</span>
            </div>
            {row.note ? <p className="muted">{row.note}</p> : null}
          </li>)}
        </ul>}
    </Section>

    <Section title="التكاليف" description="علف وتحصين ونقل مسجلين على الرأس.">
      {file.costs.length === 0 ? <EmptyState compact title="لسه مفيش تكاليف على الرأس" />
        : <ul className="animals-booking-list">
          {file.costs.map((row) => <li key={`${row.effective_on}-${row.cost_kind}-${row.amount_minor_units}`} className="animals-booking">
            <div className="animals-booking-head">
              <strong>{COST_CATEGORY_LABEL[row.cost_kind] ?? row.cost_kind}</strong>
              <span>{formatMinorUnits(row.amount_minor_units, row.currency)}</span>
            </div>
            <p className="muted">{dateOnly(row.effective_on)}{row.note ? ` · ${row.note}` : ''}</p>
          </li>)}
        </ul>}
    </Section>
  </section>;
}
