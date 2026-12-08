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
import { getHeadCards, getHeadCycle, type HeadCardRow, type HeadExtraRow, type HeadChangeRow, type HeadHealthRow, type HeadProfitRow, type HeadReadinessRow, type CycleBookingRow } from '@/features/livestock/head-cycle-queries';
import {
  BOOKING_CYCLE_LABEL,
  BOOKING_CYCLE_TONE,
  CYCLE_STEPS,
  READINESS_LABEL,
  headProfit,
  headsToCover,
} from '@/features/livestock/head-cycle';
import { HEAD_BUILTIN_BREEDS, HEAD_PURPOSE_LABEL, HEAD_REPRO_LABEL, HEAD_SEX_LABEL } from '@/features/livestock/head-cycle-schema';
import { PORTION_LABEL, PRICING_LABEL } from '@/features/livestock/animals-labels';
import { farmSummary } from '@/features/livestock/farm-summary';
import { daysBetween } from '@/features/livestock/batch-finance';
import { CancelBookingForm, DeliverForm } from '../animals/forms';
import {
  AddBreedForm,
  CycleSettingsForm,
  HeadContactForm,
  HeadDetailsForm,
  MarketPriceForm,
  HeadCostForm,
  HeadEntryForm,
  HeadSlaughterForm,
  HeadWeightForm,
  SurplusSaleForm,
} from './forms';

export const dynamic = 'force-dynamic';

const READINESS_TONE = { READY: 'success', WITHDRAWAL: 'warning', GROWING: 'neutral', EXITED: 'neutral' } as const;
const dateOnly = (value: string | null) => (value ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('ar-EG') : '-');

const EST = <span className="hc-est">تقدير</span>;
const money = (v: string | null, currency: string) => (v === null ? '-' : formatMinorUnits(BigInt(v), currency));
const FIELD_LABEL: Record<string, string> = {
  breed_code: 'السلالة', sex: 'الجنس', purpose: 'الغرض', age_months_estimate: 'العمر',
  reproductive_status: 'الحالة', last_birth_on: 'آخر ولادة', seller_phone: 'تليفون البائع', note: 'الملاحظة', age_as_of: 'تاريخ العمر',
};

const VALUE_LABEL: Record<string, string> = {
  ...HEAD_PURPOSE_LABEL, ...HEAD_SEX_LABEL, ...HEAD_REPRO_LABEL,
  BALADI: 'بلدي', ROUMI: 'رومي', BARQI: 'برقي',
};
const shown = (v: string | null) => (v === null ? 'فاضي' : VALUE_LABEL[v] ?? v);

function HeadRow({ row, card, extra, health, changes, breeds, context }: Readonly<{
  row: HeadReadinessRow; card: HeadCardRow | undefined; extra: HeadExtraRow | undefined; health: HeadHealthRow[]; changes: HeadChangeRow[];
  breeds: { code: string; label: string }[];
  context: { organizationId: string; projectId: string; today: string };
}>) {
  const cur = row.currency;
  const breedLabel = (code: string | null) => breeds.find((b) => b.code === code)?.label ?? card?.breed_descriptor ?? 'غير محدد';
  return <li className="animals-booking">
    <div className="animals-booking-head">
      <strong>{row.owner_number}</strong>
      <StatusBadge tone={READINESS_TONE[row.readiness]}>{READINESS_LABEL[row.readiness]}</StatusBadge>
    </div>
    <p className="muted">
      {card ? `${breedLabel(card.breed_code)} · ${card.sex ? HEAD_SEX_LABEL[card.sex as keyof typeof HEAD_SEX_LABEL] ?? '' : 'جنس غير محدد'}` : 'بيانات غير مكتملة'}
    </p>
    <p>الوزن <b>{row.current_weight_kg ?? '-'}</b> كجم من {row.target_weight_kg} المستهدف</p>
    {card?.booking_customer_name
      ? <p className="muted">محجوز لـ {card.booking_customer_name}{card.booking_count > 1 ? ` و${card.booking_count - 1} كمان` : ''}</p>
      : <p className="muted">مفيش حجز مربوط</p>}
    {extra?.note ? <p className="hc-note">{extra.note}</p> : null}
    {row.withdrawal_until ? <p className="muted">ممنوع يتذبح قبل {dateOnly(row.withdrawal_until)}</p> : null}
    {card ? <details className="hc-card-more">
      <summary>تفاصيل الرأس</summary>
      <div className="stack-lg">
        <dl className="hc-facts">
          <dt>النمو اليومي</dt><dd>{card.daily_gain_kg ? `${card.daily_gain_kg} كجم` : '-'}</dd>
          <dt>تكلفة الكيلو لحد دلوقتي</dt><dd>{money(card.cost_per_kg_minor_units, cur)}</dd>
          <dt>إجمالي التكلفة</dt><dd>{money(card.total_cost_minor_units, cur)}</dd>
          <dt>صافي اللحم المتوقع {EST}</dt><dd>{card.expected_meat_kg ? `${card.expected_meat_kg} كجم` : '-'}</dd>
          <dt>تاريخ الجاهزية المتوقع {EST}</dt><dd>{card.expected_ready_on ? dateOnly(card.expected_ready_on) : '-'}</dd>
          <dt>الهامش المتوقع {EST}</dt>
          <dd>{card.expected_margin_minor_units === null ? 'اكتب سعر السوق الأول' : money(card.expected_margin_minor_units, cur)}</dd>
        </dl>
        <details className="hc-card-more">
          <summary>تفصيل التكلفة</summary>
          <dl className="hc-facts">
            <dt>شراء (الإجمالي)</dt><dd>{money(card.purchase_minor_units, cur)}</dd>
            {extra?.purchase_price_per_kg_minor_units ? <><dt>سعر كيلو الشراء</dt><dd>{money(extra.purchase_price_per_kg_minor_units, cur)}</dd></> : null}
            <dt>علف</dt><dd>{money(card.feed_minor_units, cur)}</dd>
            <dt>تحصين وعلاج</dt><dd>{money(card.health_minor_units, cur)}</dd>
            <dt>نقل</dt><dd>{money(card.transport_minor_units, cur)}</dd>
            <dt>نصيب العمالة {EST}</dt><dd>{money(card.labor_share_minor_units, cur)}</dd>
            <dt>نصيب الكهرباء والمياه {EST}</dt><dd>{money(card.facilities_share_minor_units, cur)}</dd>
            <dt>نصيب الفاقد {EST}</dt><dd>{money(card.loss_share_minor_units, cur)}</dd>
          </dl>
        </details>
        <details className="hc-card-more">
          <summary>التحصينات والعلاج ({health.length})</summary>
          {card.last_medicine_on ? <p className="muted">آخر دواء {dateOnly(card.last_medicine_on)}{card.withdrawal_until ? ` · الفترة تخلص ${dateOnly(card.withdrawal_until)}` : ''}</p> : null}
          {health.length === 0 ? <p className="muted">مفيش تحصين أو علاج متسجل.</p>
            : <ul className="hc-log">{health.map((h, i) => <li key={`${h.effective_at}-${i}`}>
              {dateOnly(h.effective_at)} · {h.product_name ?? h.condition_name ?? h.event_type}
              {h.withdrawal_ends_at ? ` · سحب لحد ${dateOnly(h.withdrawal_ends_at)}` : ''}</li>)}</ul>}
        </details>
        <details className="hc-card-more">
          <summary>الحجز المربوط</summary>
          {card.booking_customer_name
            ? <p>{card.booking_customer_name} · {card.booking_portion ? PORTION_LABEL[card.booking_portion] : ''} · {card.booking_pricing_basis === 'PER_KG' ? 'سعر الكيلو' : 'السعر'} {money(card.booking_price_minor_units, cur)}</p>
            : <p className="muted">لسه مفيش حجز اتوزع عليه.</p>}
        </details>
        <details className="hc-card-more">
          <summary>بيانات الرأس</summary>
          <p className="muted">
            {HEAD_PURPOSE_LABEL[card.purpose as keyof typeof HEAD_PURPOSE_LABEL] ?? 'الغرض غير محدد'}
            {card.age_months !== null ? ` · العمر ${card.age_months} شهر` : ''}
            {card.reproductive_status ? ` · ${HEAD_REPRO_LABEL[card.reproductive_status as keyof typeof HEAD_REPRO_LABEL] ?? ''}` : ''}
            {card.last_birth_on ? ` · آخر ولادة ${dateOnly(card.last_birth_on)}` : ''}
          </p>
          <HeadContactForm {...context} commandNonce={newCommandNonce()} animalId={row.animal_id}
            sellerName={extra?.seller_name ?? null} sellerPhone={extra?.seller_phone ?? null} note={extra?.note ?? null} />
          <HeadDetailsForm {...context} commandNonce={newCommandNonce()} animalId={row.animal_id} breeds={breeds}
            current={{ breed: card.breed_code, sex: card.sex, purpose: card.purpose, ageMonths: card.age_months,
              repro: card.reproductive_status, lastBirthOn: card.last_birth_on }} />
          {changes.length > 0 ? <>
            <h4>سجل التغييرات</h4>
            <ul className="hc-log">{changes.map((c, i) => <li key={`${c.changed_at}-${i}`}>
              {dateOnly(c.changed_at)} · {FIELD_LABEL[c.field] ?? c.field}: من {shown(c.old_value)} إلى {shown(c.new_value)}</li>)}</ul>
          </> : null}
        </details>
      </div>
    </details> : null}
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
      ? <CancelBookingForm {...context} commandNonce={newCommandNonce()} bookingId={row.id} hasDeposit={false} />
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
  const [membership, cohorts, rollforward, cycle, cards] = await Promise.all([
    getCurrentMembership(project.organization_id),
    getLivestockCohorts(projectId),
    getLivestockQuantityRollforward(projectId),
    getHeadCycle(projectId),
    getHeadCards(projectId),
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
  // What the owner asks first: how many heads, how heavy, and when they leave.
  const overview = farmSummary(
    cycle.heads.map((row) => ({
      currentWeightKg: row.current_weight_kg === null ? null : Number(row.current_weight_kg),
      entryWeightKg: row.purchase_weight_kg !== null ? Number(row.purchase_weight_kg)
        : row.arrival_weight_kg !== null ? Number(row.arrival_weight_kg) : null,
      targetWeightKg: row.target_weight_kg === null ? null : Number(row.target_weight_kg),
      daysOnFeed: row.purchased_on && row.last_weighed_on ? daysBetween(row.purchased_on, row.last_weighed_on) : null,
      readiness: row.readiness,
    })),
    today,
  );
  const extraById = new Map(cards.extras.map((c) => [c.animal_id, c]));
  const cardById = new Map(cards.cards.map((c) => [c.animal_id, c]));
  const breedOptions = [...HEAD_BUILTIN_BREEDS, ...cards.breeds.filter((b) => !HEAD_BUILTIN_BREEDS.some((x) => x.code === b.code))];
  const marketPrice = cards.cards.find((c) => c.market_price_per_kg_minor_units !== null);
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
      <Stat label="رؤوس في المزرعة" value={overview.headsCount} href="#heads" />
      <Stat label="متوسط الوزن" href="#heads"
        value={overview.avgWeightKg === null ? 'مش كفاية بيانات' : `${overview.avgWeightKg} كجم`}
        hint={overview.weighedCount === 0 ? 'مفيش وزن مسجل لسه' : `متوسط ${overview.weighedCount} رأس متوزّن`} />
      <Stat label="البيع المتوقع" href="#heads"
        value={overview.expectedSaleDate === null ? 'مش كفاية بيانات' : dateOnly(overview.expectedSaleDate)}
        hint={overview.expectedSaleDate === null
          ? 'محتاج أوزان كفاية ووزن مستهدف'
          : `تقديري — بزيادة ${overview.adgKgPerHead} كجم في اليوم`} />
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
            <details className="animals-new">
              <summary>سعر السوق وسلالات المزرعة</summary>
              <MarketPriceForm {...context} commandNonce={newCommandNonce()}
                current={marketPrice?.market_price_per_kg_minor_units ? String(Number(marketPrice.market_price_per_kg_minor_units) / 100) : ''} />
              <AddBreedForm {...context} commandNonce={newCommandNonce()} />
            </details>
            <h3 id="heads">الرؤوس <span className="muted">({heads.length})</span></h3>
            {heads.length === 0 ? <EmptyState compact title="لسه مفيش رؤوس" description="ابدأ بتسجيل رأس بالشراء." />
              : <ul className="animals-booking-list">{heads.map((row) => <HeadRow key={row.animal_id} row={row} card={cardById.get(row.animal_id)} extra={extraById.get(row.animal_id)}
                health={cards.health.filter((h) => h.animal_id === row.animal_id)}
                changes={cards.changes.filter((c) => c.animal_id === row.animal_id)}
                breeds={breedOptions} context={context} />)}</ul>}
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
