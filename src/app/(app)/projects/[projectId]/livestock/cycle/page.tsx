import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Banner, EmptyState, Section, Stat, StatGrid, StatusBadge } from '@/shared/ui';
import { CompactTabs } from '@/shared/ui/compact-tabs';
import { getCurrentMembership } from '@/features/finance/queries';
import { getProject } from '@/features/projects/queries';
import { ForbiddenCard, WorkspaceChrome } from '@/features/workspace/chrome';
import { newCommandNonce } from '@/features/livestock/idempotency';
import { guidedToday } from '@/features/livestock/guided-setup';
import { formatMinorUnits } from '@/shared/money';
import { getLivestockCohorts, getLivestockQuantityRollforward } from '@/features/livestock/queries';
import { getHeadCycle, type HeadProfitRow, type HeadReadinessRow, type CycleBookingRow } from '@/features/livestock/head-cycle-queries';
import {
  BOOKING_CYCLE_LABEL,
  BOOKING_CYCLE_TONE,
  CYCLE_STEPS,
  READINESS_LABEL,
  headProfit,
  headsToCover,
} from '@/features/livestock/head-cycle';
import { PORTION_LABEL, PRICING_LABEL } from '@/features/livestock/animals-labels';
import { CancelBookingForm, DeliverForm } from '../animals/forms';
import {
  CycleSettingsForm,
  HeadCostForm,
  HeadEntryForm,
  HeadSlaughterForm,
  HeadWeightForm,
  SurplusSaleForm,
} from './forms';

export const dynamic = 'force-dynamic';

const READINESS_TONE = { READY: 'success', WITHDRAWAL: 'warning', GROWING: 'neutral', EXITED: 'neutral' } as const;
const dateOnly = (value: string | null) => (value ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('ar-EG') : '-');

function HeadRow({ row }: Readonly<{ row: HeadReadinessRow }>) {
  return <li className="animals-booking">
    <div className="animals-booking-head">
      <strong>{row.owner_number}</strong>
      <StatusBadge tone={READINESS_TONE[row.readiness]}>{READINESS_LABEL[row.readiness]}</StatusBadge>
    </div>
    <p className="muted">
      الوزن {row.current_weight_kg ?? '-'} كجم من {row.target_weight_kg} · الدفعة {row.cohort_reference}
    </p>
    <p className="muted">
      {row.purchased_on ? `شراء ${dateOnly(row.purchased_on)}` : 'مولود في المزرعة'}
      {row.purchase_weight_kg ? ` بوزن ${row.purchase_weight_kg}` : ''}
      {row.arrival_weight_kg ? ` · وصل ${row.arrival_weight_kg}` : ''}
    </p>
    <p>تكلفته لحد دلوقتي <b>{formatMinorUnits(BigInt(row.cost_so_far_minor_units), row.currency)}</b></p>
    {row.withdrawal_until ? <p className="muted">ممنوع يتذبح قبل {dateOnly(row.withdrawal_until)}</p> : null}
  </li>;
}

function BookingCard({ row, context }: Readonly<{
  row: CycleBookingRow; context: { organizationId: string; projectId: string; today: string };
}>) {
  const needed = row.needed_units;
  const got = row.allocated_units ?? 0;
  return <li className="animals-booking">
    <div className="animals-booking-head">
      <strong>{row.customer_name}</strong>
      <StatusBadge tone={BOOKING_CYCLE_TONE[row.status]}>{BOOKING_CYCLE_LABEL[row.status]}</StatusBadge>
    </div>
    <p><b>{PORTION_LABEL[row.portion]}</b> · {dateOnly(row.booked_on)} · {PRICING_LABEL[row.pricing_basis]}</p>
    <p className="muted">
      {row.pricing_basis === 'PER_PORTION' ? 'السعر' : 'سعر الكيلو'} {formatMinorUnits(BigInt(row.price_minor_units), row.currency)}
      {BigInt(row.deposit_minor_units) > 0n ? ` · عربون ${formatMinorUnits(BigInt(row.deposit_minor_units), row.currency)}` : ''}
    </p>
    {row.status === 'PARTIAL'
      ? <p>استلم {got} من {needed} أنصبة ({row.allocated_weight_total_kg} كجم) · فاضل {needed - got} نصيب</p>
      : row.allocated_weight_total_kg !== '0.000'
        ? <p className="muted">نصيبه {row.allocated_weight_total_kg} كجم</p>
        : null}
    {row.status === 'DELIVERED' && row.total_minor_units
      ? <p>الإجمالي {formatMinorUnits(BigInt(row.total_minor_units), row.currency)}
          {row.remaining_minor_units ? <> · <b>المتبقي {formatMinorUnits(BigInt(row.remaining_minor_units), row.currency)}</b></> : null}</p>
      : null}
    {row.status === 'ALLOCATED'
      ? <DeliverForm {...context} commandNonce={newCommandNonce()} bookingId={row.id}
          perKg={row.pricing_basis === 'PER_KG'} allocatedWeight={row.allocated_weight_total_kg} />
      : null}
    {row.status === 'OPEN' || row.status === 'PARTIAL' || row.status === 'ALLOCATED'
      ? <CancelBookingForm {...context} commandNonce={newCommandNonce()} bookingId={row.id} />
      : null}
  </li>;
}

function ProfitCard({ row }: Readonly<{ row: HeadProfitRow }>) {
  const profit = headProfit({
    purchaseMinor: Number(row.purchase_minor_units),
    transportMinor: Number(row.entry_transport_minor_units) + Number(row.other_transport_minor_units),
    feedMinor: Number(row.feed_minor_units),
    healthMinor: Number(row.health_minor_units),
    slaughterMinor: Number(row.slaughter_minor_units) + Number(row.other_minor_units),
    revenueMinor: Number(row.revenue_minor_units),
    meatKg: Number(row.head_net_meat_kg),
  });
  const positive = profit.marginMinor >= 0;
  return <li className="animals-booking">
    <div className="animals-booking-head">
      <strong>{row.owner_number}</strong>
      <StatusBadge tone={positive ? 'success' : 'danger'}>
        {positive ? 'مكسب' : 'خسارة'} {formatMinorUnits(BigInt(Math.abs(profit.marginMinor)), row.currency)}
      </StatusBadge>
    </div>
    <p className="muted">{row.head_net_meat_kg} كجم لحمة · اتذبح {dateOnly(row.exit_on)}</p>
    <p className="muted">
      شراء {formatMinorUnits(BigInt(row.purchase_minor_units), row.currency)} ·
      علف {formatMinorUnits(BigInt(row.feed_minor_units), row.currency)} ·
      تحصين {formatMinorUnits(BigInt(row.health_minor_units), row.currency)} ·
      ذبح {formatMinorUnits(BigInt(row.slaughter_minor_units), row.currency)}
    </p>
    <p>
      التكلفة {formatMinorUnits(BigInt(row.total_cost_minor_units), row.currency)} ·
      البيع {formatMinorUnits(BigInt(row.revenue_minor_units), row.currency)}
      {profit.marginPct !== null ? ` · هامش ${profit.marginPct}%` : ''}
    </p>
    <p className="muted">
      تكلفة الكيلو {row.cost_per_kg_minor_units ? formatMinorUnits(BigInt(row.cost_per_kg_minor_units), row.currency) : '-'} ·
      بيع الكيلو {row.sale_price_per_kg_minor_units ? formatMinorUnits(BigInt(row.sale_price_per_kg_minor_units), row.currency) : '-'}
    </p>
  </li>;
}

export default async function HeadCyclePage({ params }: Readonly<{ params: Promise<{ projectId: string }> }>) {
  const { projectId } = await params;
  const project = await getProject(projectId);
  if (project?.sector !== 'LIVESTOCK') notFound();
  const [membership, cohorts, rollforward, cycle] = await Promise.all([
    getCurrentMembership(project.organization_id),
    getLivestockCohorts(projectId),
    getLivestockQuantityRollforward(projectId),
    getHeadCycle(projectId),
  ]);
  if (!membership) {
    return <ForbiddenCard projectId={projectId} message="لا تسمح عضويتك الحالية بقراءة دورة الرأس." />;
  }

  const today = guidedToday();
  const openedAt = new Date().toISOString();
  const quantity = new Map(rollforward.map((row) => [row.cohort_id, row.current_quantity]));
  const cohortOptions = cohorts
    .filter((cohort) => cohort.lifecycle_state === 'ACTIVE' && cohort.is_operational_as_of_now && (quantity.get(cohort.id) ?? 0) > 0)
    .map((cohort) => ({ id: cohort.id, reference: cohort.cohort_reference, species: cohort.species, heads: quantity.get(cohort.id) ?? 0 }));
  const heads = cycle.heads.filter((row) => row.readiness !== 'EXITED');
  const headOptions = heads.map((row) => ({ id: row.animal_id, number: row.owner_number, weightKg: row.current_weight_kg, readiness: row.readiness }));
  const readyHeads = headOptions.filter((row) => row.readiness === 'READY');
  const summary = cycle.summary;
  const context = { organizationId: project.organization_id, projectId, today };
  const steps = CYCLE_STEPS;
  const counts: Record<string, string> = {
    entry: String(heads.length),
    fattening: String(heads.filter((row) => row.readiness === 'GROWING').length),
    readiness: String(heads.filter((row) => row.readiness === 'READY').length),
    booking: String(summary?.bookings_waiting ?? 0),
    slaughter: String(summary?.bookings_ready ?? 0),
    delivery: String(summary?.bookings_delivered ?? 0),
    surplus: `${summary?.surplus_available_kg ?? '0'} كجم`,
    profit: formatMinorUnits(BigInt(summary?.margin_minor_units ?? '0'), project.reporting_currency),
  };

  return <section className="stack animals-page">
    <WorkspaceChrome projectId={projectId} active="livestock-cycle" sector="LIVESTOCK"
      title="دورة الرأس" subtitle={project.name}
      internalReference={project.internal_reference} lifecycleState={project.lifecycle_state} />
    <StatGrid label="ملخص الدورة" density="compact">
      <Stat label="رؤوس في المزرعة" value={summary?.heads_in_farm ?? 0} href="#heads" />
      <Stat label="جاهزة للذبح" value={summary?.heads_ready ?? 0} href="#heads"
        hint={summary && summary.heads_in_withdrawal > 0 ? `${summary.heads_in_withdrawal} تحت علاج` : undefined} />
      <Stat label="حجوزات مستنية" value={summary?.bookings_waiting ?? 0} href="#bookings"
        hint={summary ? `محتاجة ${headsToCover(summary.waiting_units)} رأس` : undefined} />
      <Stat label="فايض لحمة" value={`${summary?.surplus_available_kg ?? '0'} كجم`} href="#surplus" />
      <Stat label="صافي الربح" value={formatMinorUnits(BigInt(summary?.margin_minor_units ?? '0'), project.reporting_currency)} href="#profit" />
    </StatGrid>
    <Banner tone="info" role="note">
      الدورة من الشراء لحد الربحية في شاشة واحدة. مفيش قيد محاسبي بيتعمل لوحده: التسليم والبيع بيتسجلوا هنا، والمحاسب بيعتمدهم بعد كده.
    </Banner>
    <CompactTabs
      label="أقسام دورة الرأس"
      items={[
        { href: '#cycle', label: 'الدورة' },
        { href: '#slaughter', label: 'ذبح وتوزيع' },
        { href: '#profit', label: 'ربحية الرأس' },
      ]}
      panels={{
        '#cycle': <Section id="cycle" title="خطوات الدورة" description="كل خطوة بتفتح على الشاشة اللي بتعملها.">
          <div className="stack-lg">
            <ol className="hc-steps">
              {steps.map((step) => <li key={step.id} className="hc-step">
                <div className="animals-booking-head">
                  <strong>{step.title}</strong>
                  <span className="muted">{counts[step.id]}</span>
                </div>
                <p className="muted">{step.hint}</p>
              </li>)}
            </ol>
            <details className="animals-new" open={heads.length === 0}>
              <summary>شراء ودخول رأس</summary>
              <HeadEntryForm {...context} commandNonce={newCommandNonce()} cohorts={cohortOptions} />
            </details>
            <details className="animals-new">
              <summary>وزن جديد</summary>
              <HeadWeightForm {...context} commandNonce={newCommandNonce()} heads={headOptions} />
            </details>
            <details className="animals-new">
              <summary>تكلفة على رأس (علف أو تحصين)</summary>
              <HeadCostForm {...context} commandNonce={newCommandNonce()} heads={headOptions} />
            </details>
            <details className="animals-new">
              <summary>إعدادات الدورة</summary>
              <CycleSettingsForm {...context} commandNonce={newCommandNonce()}
                targetWeightKg={heads[0]?.target_weight_kg ?? '45'} yieldPct={heads[0]?.yield_pct ?? '50'} />
            </details>
            <h3 id="heads">الرؤوس <span className="muted">({heads.length})</span></h3>
            {heads.length === 0 ? <EmptyState compact title="لسه مفيش رؤوس" description="ابدأ بتسجيل رأس بالشراء." />
              : <ul className="animals-booking-list">{heads.map((row) => <HeadRow key={row.animal_id} row={row} />)}</ul>}
          </div>
        </Section>,
        '#slaughter': <Section id="slaughter" title="ذبح وتوزيع" description="اختار الرؤوس الجاهزة، سجّل الوزن القائم والتصافي، والتوزيع بيمشي على الحجوزات بالترتيب.">
          <div className="stack-lg">
            <HeadSlaughterForm {...context} commandNonce={newCommandNonce()} cohorts={cohortOptions}
              readyHeads={readyHeads} openedAt={openedAt} />
            <h3 id="bookings">الحجوزات <span className="muted">({cycle.bookings.length})</span></h3>
            <p className="muted">
              محتاج <b>{headsToCover(summary?.waiting_units ?? 0)}</b> رأس لتغطية اللي مستني.
              {' '}<Link className="button secondary" href={`/projects/${projectId}/livestock/animals#bookings`}>حجز جديد</Link>
            </p>
            {cycle.bookings.length === 0 ? <p className="muted">مفيش حجوزات لسه.</p>
              : <ul className="animals-booking-list">{cycle.bookings.map((row) => <BookingCard key={row.id} row={row} context={context} />)}</ul>}
            <h3 id="surplus">فايض اللحم</h3>
            {cycle.surplus.length === 0 ? <p className="muted">لسه مفيش ذبح بيسيب فايض.</p>
              : <ul className="animals-booking-list">{cycle.surplus.map((row) => <li key={row.slaughter_event_id} className="animals-booking">
                <div className="animals-booking-head">
                  <strong>{row.heads} رأس · {row.net_meat_kg} كجم لحمة</strong>
                  <StatusBadge tone={Number(row.available_weight_kg) > 0 ? 'warning' : 'neutral'}>
                    متاح {row.available_weight_kg} كجم
                  </StatusBadge>
                </div>
                <p className="muted">محجوز {row.booked_weight_kg} · اتباع {row.sold_weight_kg} · إيراد الفايض {formatMinorUnits(BigInt(row.surplus_revenue_minor_units), row.currency)}</p>
              </li>)}</ul>}
            <details className="animals-new">
              <summary>بيع فايض</summary>
              <SurplusSaleForm {...context} commandNonce={newCommandNonce()} events={cycle.surplus
                .filter((row) => Number(row.available_weight_kg) > 0)
                .map((row) => ({ id: row.slaughter_event_id, label: dateOnly(row.effective_at), availableKg: row.available_weight_kg }))} />
            </details>
          </div>
        </Section>,
        '#profit': <Section id="profit" title="ربحية الرأس" description="كل رأس مذبوح: التكلفة، البيع، والهامش.">
          {cycle.profits.length === 0 ? <EmptyState compact title="لسه مفيش رأس مذبوح" description="أول ما تسجل ذبح، ربحية كل رأس هتظهر هنا." />
            : <ul className="animals-booking-list">{cycle.profits.map((row) => <ProfitCard key={row.animal_id} row={row} />)}</ul>}
        </Section>,
      }}
      aliases={{}}
    />
  </section>;
}
