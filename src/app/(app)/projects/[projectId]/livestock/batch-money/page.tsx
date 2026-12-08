import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Banner, EmptyState, Section, Stat, StatGrid, StatusBadge } from '@/shared/ui';
import { CompactTabs } from '@/shared/ui/compact-tabs';
import { getCurrentMembership, getCashAccountPositions } from '@/features/finance/queries';
import { getProject } from '@/features/projects/queries';
import { getParties } from '@/features/parties/queries';
import { ForbiddenCard, WorkspaceChrome } from '@/features/workspace/chrome';
import { newCommandNonce } from '@/features/livestock/idempotency';
import { guidedToday } from '@/features/livestock/guided-setup';
import { getSlaughterBookings } from '@/features/livestock/animals-queries';
import {
  getAnimalCosts,
  getBatchExpenses,
  getBatchMoney,
  getBatchPartners,
  getCohortHeads,
  getRecognizedBookingIds,
} from '@/features/livestock/batch-money-queries';
import {
  batchPerformance,
  daysBetween,
  fundingCoverage,
  partnerPosition,
} from '@/features/livestock/batch-finance';
import {
  ANIMAL_KIND_LABEL,
  COST_CATEGORY_LABEL,
  CYCLE_STATUS_LABEL,
  PARTNER_ROLE_LABEL,
  formatBps,
  shareMethodLabel,
} from '@/features/livestock/batch-money';
import { formatMinorUnits } from '@/shared/money';
import { AddPartnerForm, CloseForm, CycleForm, PartnerMoneyForm, RecognizeForm } from './forms';

export const dynamic = 'force-dynamic';

const dateOnly = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('ar-EG');
const orDash = (value: string | number | bigint | null | undefined, currency: string) =>
  value === null || value === undefined ? '-' : formatMinorUnits(String(value), currency);
const asMinor = (value: string | number | null | undefined): bigint =>
  value === null || value === undefined ? 0n : BigInt(String(value).split('.')[0]);
const numberOrNull = (value: string | number | null | undefined): number | null =>
  value === null || value === undefined ? null : Number(value);

export default async function LivestockBatchMoneyPage({ params, searchParams }: Readonly<{
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ cohort?: string }>;
}>) {
  const { projectId } = await params;
  const wanted = (await searchParams).cohort;
  const project = await getProject(projectId);
  if (project?.sector !== 'LIVESTOCK') notFound();
  const membership = await getCurrentMembership(project.organization_id);
  if (!membership) {
    return <ForbiddenCard projectId={projectId} message="لا تسمح عضويتك الحالية بقراءة فلوس الدفعات." />;
  }
  const currency = project.reporting_currency;
  const [batches, partners, expenses, bookings, recognized, parties, cash] = await Promise.all([
    getBatchMoney(projectId), getBatchPartners(projectId), getBatchExpenses(projectId),
    getSlaughterBookings(projectId), getRecognizedBookingIds(projectId),
    getParties(project.organization_id), getCashAccountPositions(projectId),
  ]);
  const mine = batches.filter((row) => row.currency === currency);
  const batch = mine.find((row) => row.cohort_id === wanted) ?? mine[0];
  const chrome = <WorkspaceChrome projectId={projectId} active="livestock-batch-money" sector="LIVESTOCK"
    title="فلوس الدفعة والشركاء" subtitle={project.name}
    internalReference={project.internal_reference} lifecycleState={project.lifecycle_state} />;
  if (!batch) {
    return <section className="stack">{chrome}<EmptyState compact title="مفيش دفعة لسه" /></section>;
  }

  const animals = await getAnimalCosts(projectId, batch.cohort_id);
  const batchPartners = partners.filter((row) => row.cohort_id === batch.cohort_id);
  const batchExpenses = expenses.filter((row) => row.cohort_id === batch.cohort_id);
  const closed = batch.cycle_status === 'CLOSED';
  const unrecognized = bookings.filter((row) => row.status === 'DELIVERED' && !recognized.has(row.id));
  const noMoney = batchPartners.filter((row) => row.money_entries === 0);
  const blockers: string[] = [];
  if (batch.open_bookings > 0) blockers.push(`${batch.open_bookings} حجز مفتوح`);
  if (unrecognized.length > 0) blockers.push(`${unrecognized.length} حجز اتسلّم ومتسجّلش إيراده`);
  if (BigInt(batch.receivable_minor_units) > 0n) blockers.push(`فلوس لسه ما اتحصّلتش ${formatMinorUnits(batch.receivable_minor_units, currency)}`);
  if (noMoney.length > 0) blockers.push(`${noMoney.length} شريك مفيش له مساهمة`);

  const today = guidedToday();
  const base = { organizationId: project.organization_id, projectId, cohortId: batch.cohort_id, today };
  const partnerOptions = batchPartners.map((row) => ({ id: row.partner_id, label: row.legal_name }));
  const cashOptions = cash.filter((row) => row.currency === currency).map((row) => ({ id: row.cash_account_id, label: row.name }));
  const partyOptions = parties.map((row) => ({ id: row.id, label: row.legal_name }));
  const headRows = animals.slice(0, 1);
  const head = headRows[0];

  // Money the participants put in against what the batch has spent, and how the
  // heads are converting feed into weight. Both read posted facts only.
  const coverage = fundingCoverage({
    moneyInMinor: batch.money_in_minor_units,
    expensesMinor: batch.expenses_minor_units,
  });
  const cohortHeads = await getCohortHeads(projectId, batch.cohort_id);
  const performance = batchPerformance({
    heads: cohortHeads.map((row) => ({
      entryWeightKg: numberOrNull(row.arrival_weight_kg ?? row.purchase_weight_kg),
      currentWeightKg: numberOrNull(row.current_weight_kg),
      daysOnFeed: row.purchased_on ? daysBetween(row.purchased_on, today) : null,
    })),
    feedAndHealthCostMinor: asMinor(head?.feed_cost_minor_units) + asMinor(head?.health_cost_minor_units),
    totalCostMinor: batch.expenses_minor_units,
  });
  // Heads equivalent uses the batch's own purchase price per head, not the
  // all-in cost: a participant asking "how many heads is my money" means the
  // heads his money bought.
  const partnerLines = batchPartners.map((row) => ({
    row,
    position: partnerPosition({
      contributionMinor: row.paid_in_minor_units,
      shareMinor: row.share_minor_units,
      withdrawnMinor: row.drawn_minor_units,
      headCostMinor: head?.acquisition_cost_minor_units ?? null,
    }),
  }));

  return <section className="stack animals-page batch-money-page">
    {chrome}
    {mine.length > 1 ? <nav className="batch-money-switch" aria-label="الدفعات">
      {mine.map((row) => <Link key={row.cohort_id} aria-current={row.cohort_id === batch.cohort_id ? 'page' : undefined}
        href={`/projects/${projectId}/livestock/batch-money?cohort=${row.cohort_id}`}>{row.cohort_reference}</Link>)}
    </nav> : null}
    <div className="batch-money-head">
      <strong>{batch.cohort_reference}</strong>
      <span className="muted">{ANIMAL_KIND_LABEL[batch.animal_kind]}
        {batch.opened_on ? ` · فُتحت ${dateOnly(batch.opened_on)}` : ''}
        {batch.planned_close_on ? ` · إقفال متوقع ${dateOnly(batch.planned_close_on)}` : ''}</span>
      <StatusBadge tone={closed ? 'neutral' : 'success'}>{CYCLE_STATUS_LABEL[batch.cycle_status]}</StatusBadge>
    </div>
    <CompactTabs
      label="أقسام فلوس الدفعة"
      items={[
        { href: '#money', label: 'فلوس الدفعة' },
        { href: '#funding', label: 'التمويل والأداء' },
        { href: '#head', label: 'تكلفة الرأس' },
        { href: '#partners', label: 'الشركاء' },
      ]}
      panels={{
        '#money': <Section id="money" title="فلوس الدفعة" description="الأرقام دي من القيود المسجلة بس.">
          <div className="stack-lg">
            <StatGrid label="فلوس الدفعة">
              <Stat label="فلوس دخلت من الشركاء" value={formatMinorUnits(batch.money_in_minor_units, currency)}
                hint={BigInt(batch.withdrawals_minor_units) > 0n ? `سحب ${formatMinorUnits(batch.withdrawals_minor_units, currency)}` : undefined} />
              <Stat label="مصروفات الدفعة" value={formatMinorUnits(batch.expenses_minor_units, currency)} />
              <Stat label="إيراد المبيعات" value={formatMinorUnits(batch.revenue_recognized_minor_units, currency)}
                hint={`اتحصّل ${formatMinorUnits(batch.revenue_collected_minor_units, currency)}`} />
              <Stat label="الرصيد الحالي" value={formatMinorUnits(batch.cash_balance_minor_units, currency)} />
              <Stat label="العائد" value={formatBps(batch.return_bps)}
                tone={BigInt(batch.result_minor_units) < 0n ? 'negative' : 'positive'}
                hint={`النتيجة ${formatMinorUnits(batch.result_minor_units, currency)}`} />
            </StatGrid>
            {!closed ? <div className="stack">
              <h3>قبل الإقفال</h3>
              {blockers.length === 0 ? <p className="muted">مفيش حاجة تمنع الإقفال.</p>
                : <Banner tone="warning" role="note"><ul>{blockers.map((text) => <li key={text}>{text}</li>)}</ul></Banner>}
              {unrecognized.map((row) => <div key={row.id} className="animals-booking">
                <strong>{row.customer_name}</strong>
                <p className="muted">اتسلّم · {orDash(row.total_minor_units, currency)}</p>
                <RecognizeForm {...base} commandNonce={newCommandNonce()} bookingId={row.id} cashAccounts={cashOptions} />
              </div>)}
              <details className="animals-new"><summary>اقفل الدفعة</summary>
                <CloseForm {...base} commandNonce={newCommandNonce()} /></details>
              <details className="animals-new"><summary>بيانات الدفعة</summary>
                <CycleForm {...base} commandNonce={newCommandNonce()}
                  current={{ kind: batch.animal_kind, openedOn: batch.opened_on, plannedCloseOn: batch.planned_close_on }} />
              </details>
            </div> : <p className="muted">الدفعة اتقفلت {batch.closed_at ? dateOnly(batch.closed_at) : ''}.</p>}
          </div>
        </Section>,
        '#funding': <Section id="funding" title="تمويل الدفعة وأداؤها" description="مين دفع تمن الدفعة، وهل كفّى مصروفاتها، والرأس بيكسب كام في اليوم.">
          <div className="stack-lg">
            <StatGrid label="تغطية تمويل الدفعة">
              <Stat label="دفعه الشركاء" value={formatMinorUnits(batch.money_in_minor_units, currency)} />
              <Stat label="مصروفات الدفعة" value={formatMinorUnits(batch.expenses_minor_units, currency)} />
              <Stat
                label={coverage.status === 'GAP' ? 'ناقص تغطية' : 'فايض تغطية'}
                value={formatMinorUnits(String(coverage.status === 'GAP' ? coverage.gapMinor : coverage.surplusMinor), currency)}
                tone={coverage.status === 'GAP' ? 'negative' : 'positive'}
                hint={coverage.status === 'NO_MONEY' ? 'لسه محدش دفع' : coverage.coverPct === null ? undefined : `التغطية ${coverage.coverPct}%`}
              />
            </StatGrid>
            {coverage.status === 'GAP' ? <Banner tone="warning" role="note">
              الشركاء دفعوا {formatMinorUnits(batch.money_in_minor_units, currency)} والمصروفات {formatMinorUnits(batch.expenses_minor_units, currency)} — ناقص {formatMinorUnits(String(coverage.gapMinor), currency)}.
            </Banner> : null}
            <StatGrid label="أداء الدفعة">
              <Stat label="الزيادة اليومية للرأس" value={performance.adgKgPerHead === null ? '-' : `${performance.adgKgPerHead} كجم`}
                hint={performance.headsMeasured === 0 ? 'محتاج وزن أول ووزن حالي' : `${performance.headsMeasured} رأس بوزنين`} />
              <Stat label="إجمالي الزيادة" value={performance.gainKg === null ? '-' : `${performance.gainKg} كجم`}
                hint={performance.days === null ? undefined : `${performance.days} يوم في المتوسط`} />
              <Stat label="تكلفة الكيلو المكتسب" value={orDash(performance.costPerKgGainedMinor, currency)}
                hint="علف وتحصين بس" />
              <Stat label="تعادل الكيلو" value={orDash(performance.breakEvenPerKgMinor, currency)}
                hint={performance.liveWeightKg === null ? undefined : `${performance.liveWeightKg} كجم قايم`} />
            </StatGrid>
            <p className="muted">الأرقام دي من الأوزان والقيود المسجلة بس. لو ناقص وزن، السطر بيقف على - بدل ما يخمّن.</p>
          </div>
        </Section>,
        '#head': <Section id="head" title="تكلفة الرأس" description="التكلفة والسعر والهامش للرأس الواحد.">
          <div className="stack-lg">
            {head ? <StatGrid label="تكلفة الرأس">
              <Stat label="تكلفة الرأس" value={orDash(head.head_cost_minor_units, currency)} />
              <Stat label="متوسط سعر البيع" value={orDash(head.selling_price_per_head_minor_units, currency)} />
              <Stat label="هامش الرأس" value={orDash(head.margin_per_head_minor_units, currency)}
                tone={head.margin_per_head_minor_units !== null && Number(head.margin_per_head_minor_units) < 0 ? 'negative' : 'positive'} />
              <Stat label="تكلفة الكيلو المباع" value={orDash(batch.cost_per_kg_sold_minor_units, currency)}
                hint={Number(batch.sold_weight_kg) > 0 ? `${batch.sold_weight_kg} كجم مباع` : 'لسه مفيش كيلو مباع'} />
            </StatGrid> : <EmptyState compact title="مفيش حيوانات مسجلة على الدفعة" />}
            {head ? <ul className="animals-booking-list">
              <li className="animals-booking"><strong>مكوّنات تكلفة الرأس</strong>
                <p>شراء {orDash(head.acquisition_cost_minor_units, currency)} · علف {orDash(head.feed_cost_minor_units, currency)}</p>
                <p>تحصين {orDash(head.health_cost_minor_units, currency)} · عمالة وكهرباء {orDash(head.labour_utilities_cost_minor_units, currency)}</p>
                <p className="muted">النافق {head.dead_heads} · نصيب الخسارة {orDash(head.loss_share_minor_units, currency)} · المذبحة داخلية (مفيش رسوم)</p>
                {head.carcass_weight_per_head_kg !== null ? <p className="muted">وزن الذبيحة للرأس {String(head.carcass_weight_per_head_kg)} كجم</p> : null}
              </li>
              <li className="animals-booking"><strong>مصروفات الدفعة حسب النوع</strong>
                {batchExpenses.length === 0 ? <p className="muted">لسه مفيش مصروفات.</p>
                  : batchExpenses.map((row) => <p key={row.cost_category}>
                    {COST_CATEGORY_LABEL[row.cost_category] ?? row.cost_category} {formatMinorUnits(row.amount_minor_units, currency)}</p>)}
                <p className="muted">هامش الدفعة {formatBps(batch.margin_bps)}</p>
              </li>
            </ul> : null}
          </div>
        </Section>,
        '#partners': <Section id="partners" title="الشركاء" description="مين دفع كام واتفاقه إيه ونصيبه.">
          <div className="stack-lg">
            {partnerLines.length === 0 ? <EmptyState compact title="لسه مفيش شركاء" /> : <ul className="animals-booking-list">
              {partnerLines.map(({ row, position }) => <li key={row.partner_id} className="animals-booking">
                <div className="animals-booking-head"><strong>{row.legal_name}</strong>
                  <StatusBadge tone="info">{PARTNER_ROLE_LABEL[row.partner_role]}</StatusBadge></div>
                <p>دفع <b>{formatMinorUnits(row.paid_in_minor_units, currency)}</b>
                  {BigInt(row.drawn_minor_units) > 0n ? ` · سحب ${formatMinorUnits(row.drawn_minor_units, currency)}` : ''}</p>
                <p className="muted">{shareMethodLabel(row.share_basis, row.share_bps)} · انضم {dateOnly(row.joined_on)}</p>
                {row.share_minor_units !== null
                  ? <p><b>النصيب {formatMinorUnits(row.share_minor_units, currency)}</b> · المستحق بعد السحب <b>{orDash(row.net_due_minor_units, currency)}</b></p>
                  : <p className="muted">النصيب بيتحسب عند الإقفال.</p>}
                {position.headsEquivalent !== null
                  ? <p className="muted">بفلوسه دي {position.headsEquivalent} رأس بسعر الشراء في الدفعة · رأس ماله اللي لسه جوّه الدفعة {formatMinorUnits(String(position.capitalOutstandingMinor), currency)}</p>
                  : null}
                {position.totalDueMinor !== null
                  ? <p><b>المستحق له {formatMinorUnits(String(position.totalDueMinor), currency)}</b> <span className="muted">(مساهمته + نصيبه − اللي سحبه)</span></p>
                  : null}
              </li>)}
            </ul>}
            <p className="muted">
              نصيب الشركة ٢٠٪ من الربح بيتخصم الأول عند الإقفال، والباقي بيتقسم على المشاركين بنسبة فلوس كل واحد.
            </p>
            {closed && batch.unallocated_minor_units && BigInt(batch.unallocated_minor_units) > 0n
              ? <Banner tone="info" role="note">متبقي غير موزع {formatMinorUnits(batch.unallocated_minor_units, currency)}</Banner> : null}
            {!closed ? <>
              <details className="animals-new"><summary>سجّل دفع أو سحب</summary>
                <PartnerMoneyForm {...base} commandNonce={newCommandNonce()} partners={partnerOptions} cashAccounts={cashOptions} /></details>
              <details className="animals-new"><summary>شريك جديد</summary>
                <AddPartnerForm {...base} commandNonce={newCommandNonce()} parties={partyOptions} /></details>
            </> : null}
          </div>
        </Section>,
      }}
      aliases={{}}
    />
  </section>;
}
