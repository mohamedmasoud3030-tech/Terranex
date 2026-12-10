import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Banner, EmptyState, Section, Stat, StatGrid, StatusBadge } from '@/shared/ui';
import { CompactTabs } from '@/shared/ui/compact-tabs';
import { getCurrentMembership } from '@/features/finance/queries';
import { getProject } from '@/features/projects/queries';
import { ForbiddenCard, WorkspaceChrome } from '@/features/workspace/chrome';
import { newCommandNonce } from '@/features/livestock/idempotency';
import { guidedToday } from '@/features/livestock/guided-setup';
import { currencyDecimals, formatMinorUnits } from '@/shared/money';
import { getLivestockCohorts, getLivestockQuantityRollforward } from '@/features/livestock/queries';
import {
  getLandingBookings,
  getMeatStock,
  getSlaughterEvents,
  type BookingRow,
  type LandingBookingRow,
} from '@/features/livestock/animals-queries';
import { availableDocuments } from '@/features/livestock/booking-documents';
import {
  getAnimalSummary,
  getBookingLists,
  getBookingSummary,
  searchAnimals,
  searchBookings,
  type AnimalSearchRow,
  type AnimalSummary,
  type BookingSummary,
} from '@/features/livestock/search-queries';
import {
  ANIMAL_QUICK_FILTER_HINT,
  ANIMAL_QUICK_FILTER_LABEL,
  ANIMAL_QUICK_FILTERS,
  BOOKING_QUICK_FILTER_HINT,
  BOOKING_QUICK_FILTER_LABEL,
  BOOKING_QUICK_FILTERS,
  animalSearchHref,
  bookingSearchHref,
  isAnimalSearchActive,
  isBookingSearchActive,
  parseAnimalSearch,
  parseBookingSearch,
  type AnimalSearch,
  type BookingSearch,
} from '@/features/livestock/search-schema';
import { getHeadInventoryCosts } from '@/features/livestock/inventory-queries';
import { headCostParts, type HeadInventoryCostRow } from '@/features/livestock/inventory';
import { bookingActions, formatKg, majorUnitsText } from '@/features/livestock/booking-workflow';
import { bookingAmountMinor } from '@/features/livestock/slaughter-bookings';
import {
  ANIMAL_STATUS_LABEL,
  ANIMAL_STATUS_TONE,
  ANIMAL_SEX_LABEL,
  BOOKING_STATUS_LABEL,
  BOOKING_STATUS_TONE,
  DEPOSIT_DISPOSITION_LABEL,
  PORTION_LABEL,
  PRICING_LABEL,
  SPECIES_LABEL,
  WEIGHT_BASIS_LABEL,
} from '@/features/livestock/animals-labels';
import { getPenArchive, getPenFlow, getPenHeadOptions, getPenHeads, getPens } from '@/features/livestock/pens-queries';
import {
  PEN_DIRECTION_LABEL,
  PEN_REASON_LABEL,
  penCapacity,
  penFlow,
  penFlowText,
  type PenMoveReason,
} from '@/features/livestock/pens';
import { isHiddenInPhaseOne } from '@/features/workspace/nav';
import { PenAssignForm, PenForm, PenMoveForm } from './pens-forms';
import {
  AmendBookingForm,
  AnimalExitForm,
  BookingForm,
  CancelBookingForm,
  DeliverForm,
  LandingBookingForm,
  RegisterAnimalForm,
  SlaughterForm,
} from './forms';

export const dynamic = 'force-dynamic';

const dateOnly = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('ar-EG');
const dateTime = (value: string) => new Date(value).toLocaleString('ar-EG');

function BookingCard({ row, mode, context }: Readonly<{
  row: BookingRow & { is_late?: boolean };
  mode: 'action' | 'read';
  context: { organizationId: string; projectId: string; today: string };
}>) {
  const perKg = row.pricing_basis === 'PER_KG';
  const priceMinor = BigInt(row.price_minor_units);
  const deposit = BigInt(row.deposit_minor_units);
  const total = row.total_minor_units
    ? BigInt(row.total_minor_units)
    : bookingAmountMinor({ pricingBasis: row.pricing_basis, priceMinor, weightKg: row.allocated_weight_kg });
  const remaining = row.remaining_minor_units
    ? BigInt(row.remaining_minor_units)
    : total === null ? null : total - deposit;
  const actions = bookingActions(row.status);
  const decimals = currencyDecimals(row.currency);
  return <li className="animals-booking">
    <div className="animals-booking-head">
      <strong>{row.customer_name}</strong>
      <StatusBadge tone={BOOKING_STATUS_TONE[row.status]}>{BOOKING_STATUS_LABEL[row.status]}</StatusBadge>
    </div>
    <p><b>{PORTION_LABEL[row.portion]}</b> · {dateOnly(row.booked_on)}
      {row.is_late ? <span className="animals-late"> · متأخر</span> : null}</p>
    {row.customer_phone || row.customer_address ? <p className="muted">
      {row.customer_phone
        ? <a href={`tel:${row.customer_phone}`} dir="ltr">{row.customer_phone}</a>
        : null}
      {row.customer_phone && row.customer_address ? ' · ' : null}
      {row.customer_address ?? ''}
    </p> : null}
    {row.wanted_on ? <p className="muted">مطلوب {dateOnly(row.wanted_on)}</p> : null}
    <p className="muted">
      السعر {formatMinorUnits(priceMinor, row.currency)} {PRICING_LABEL[row.pricing_basis]}
      {deposit > 0n ? ` · عربون ${formatMinorUnits(deposit, row.currency)}` : ''}
    </p>
    {row.status === 'PARTIAL' ? <p className="animals-need">
      <b>محتاج {formatKg(row.remaining_weight_kg)} كجم كمان</b>
      <span className="muted"> · خد {formatKg(row.allocated_weight_kg)} من {formatKg(row.target_weight_kg)} كجم</span>
    </p> : null}
    {row.status === 'ALLOCATED' ? <p>
      نصيبه من الرأس <b>{formatKg(row.target_weight_kg)} كجم</b>، جاهز للتسليم
    </p> : null}
    {row.status === 'DELIVERED' && row.delivered_weight_kg ? <p className="muted">
      اتسلّم {formatKg(row.delivered_weight_kg)} كجم
    </p> : null}
    {total !== null ? <p>
      {row.status === 'DELIVERED' ? 'الإجمالي' : 'الإجمالي المتوقع'} {formatMinorUnits(total, row.currency)}
      {remaining !== null ? <> · <b>المتبقي {formatMinorUnits(remaining, row.currency)}</b></> : null}
    </p> : null}
    {row.status === 'DELIVERED' && row.delivered_on ? <p className="muted">اتسلّم {dateOnly(row.delivered_on)}</p> : null}
    {row.status === 'CANCELED' ? <p className="muted">اتلغى: {row.cancel_reason}</p> : null}
    {row.status === 'CANCELED' && row.deposit_disposition ? <p className="muted">
      {DEPOSIT_DISPOSITION_LABEL[row.deposit_disposition]}
      {row.deposit_disposition_note ? ` · ${row.deposit_disposition_note}` : ''}
    </p> : null}
    {row.amendment_count > 0 ? <p className="muted">اتعدّل {row.amendment_count} مرة</p> : null}
    {mode === 'action' && actions.amend
      ? <AmendBookingForm {...context} commandNonce={newCommandNonce()} bookingId={row.id}
          booking={{
            portion: row.portion, pricingBasis: row.pricing_basis,
            price: majorUnitsText(row.price_minor_units, decimals),
            deposit: majorUnitsText(row.deposit_minor_units, decimals),
            wantedOn: row.wanted_on, customerPhone: row.customer_phone, customerAddress: row.customer_address,
          }} />
      : null}
    {availableDocuments(row.status).length > 0 ? <p className="animals-docs">
      {availableDocuments(row.status).map((type) =>
        <a key={type} className="button secondary sm" href={`/print/booking/${row.id}?type=${type}`}>
          {type === 'invoice' ? 'فاتورة الحجز' : 'إيصال التسليم'}
        </a>)}
    </p> : null}
    {mode === 'action' && actions.deliver
      ? <DeliverForm {...context} commandNonce={newCommandNonce()} bookingId={row.id} perKg={perKg}
          allocatedWeight={row.allocated_weight_kg} />
      : null}
    {mode === 'action' && actions.cancel
      ? <CancelBookingForm {...context} commandNonce={newCommandNonce()} bookingId={row.id} hasDeposit={deposit > 0n} />
      : null}
  </li>;
}

function LandingBookingCard({ row, context }: Readonly<{
  row: LandingBookingRow;
  context: { organizationId: string; projectId: string; today: string };
}>) {
  return <li className="animals-booking">
    <div className="animals-booking-head">
      <strong>{row.name}</strong>
      <StatusBadge tone="info">من الموقع</StatusBadge>
    </div>
    <p><b>{row.portion}</b> · التسليم {dateOnly(row.delivery_date)}</p>
    <p className="muted">موبايل <a href={`tel:${row.phone}`} dir="ltr">{row.phone}</a></p>
    {row.note ? <p className="muted">{row.note}</p> : null}
    <LandingBookingForm {...context} commandNonce={newCommandNonce()} row={row} />
  </li>;
}

function BookingList({ title, rows, empty, mode, context }: Readonly<{
  title: string; rows: readonly (BookingRow & { is_late?: boolean })[]; empty: string; mode: 'action' | 'read';
  context: { organizationId: string; projectId: string; today: string };
}>) {
  return <section className="stack">
    <h3>{title} <span className="muted">({rows.length})</span></h3>
    {rows.length === 0 ? <p className="muted">{empty}</p>
      : <ul className="animals-booking-list">{rows.map((row) => <BookingCard key={row.id} row={row} mode={mode} context={context} />)}</ul>}
  </section>;
}

function HeadCost({ cost }: Readonly<{ cost: HeadInventoryCostRow | undefined }>) {
  if (!cost?.currency) return null;
  const { direct, share, total } = headCostParts(cost);
  if (total === null) return <p className="muted">تكلفة العلف والدواء: مش محسوبة (مفيش رؤوس في الدفعة).</p>;
  if (total === 0n) return <p className="muted">تكلفة العلف والدواء: لسه مفيش صرف على الرأس.</p>;
  return <p className="muted">
    تكلفة العلف والدواء <b>{formatMinorUnits(total, cost.currency)}</b>
    {' '}(صرف على الرأس {formatMinorUnits(direct, cost.currency)}
    {share !== null && share > 0n ? <> + نصيبه من صرف الدفعة {formatMinorUnits(share, cost.currency)} <span className="status-estimate">تقدير</span></> : null})
  </p>;
}

function RegisterTable({ rows, costs, projectId }: Readonly<{ rows: readonly AnimalSearchRow[]; costs: ReadonlyMap<string, HeadInventoryCostRow>; projectId: string }>) {
  if (rows.length === 0) return <p className="muted">مفيش حيوانات مطابقة.</p>;
  return <ul className="animals-register">
    {rows.map((row) => <li key={row.animal_id} className="animals-booking">
      <div className="animals-booking-head">
        <strong><Link href={`/projects/${projectId}/livestock/animals/${row.animal_id}`}>{row.owner_number}</Link></strong>
        <StatusBadge tone={ANIMAL_STATUS_TONE[row.status]}>{ANIMAL_STATUS_LABEL[row.status]}</StatusBadge>
      </div>
      <p className="muted">
        {SPECIES_LABEL[row.species] ?? row.species} · {ANIMAL_SEX_LABEL[row.sex] ?? row.sex}
        {row.color ? ` · اللون ${row.color}` : ''} · الدفعة {row.cohort_reference}
      </p>
      <p className="muted">
        دخل {row.entry_date ? dateOnly(row.entry_date) : '-'}
        {row.entry_weight_kg ? ` بوزن ${row.entry_weight_kg} كجم` : ''}
        {row.exit_on ? ` · خرج ${dateOnly(row.exit_on)}` : ''}
      </p>
      {row.under_treatment ? <p className="animals-need">
        <b>تحت علاج</b>
        <span className="muted"> · فترة السحب لحد {dateOnly(row.withdrawal_ends_at ?? '')}</span>
      </p> : null}
      <HeadCost cost={costs.get(row.animal_id)} />
    </li>)}
  </ul>;
}

/** The chips: one tap each, no form, and the count is the database's own count. */
function FilterChips({ label, items }: Readonly<{
  label: string;
  items: readonly { href: string; label: string; count: number; current: boolean; hint: string }[];
}>) {
  return <nav className="tab-strip tab-strip-secondary" aria-label={label}>
    {items.map((item) => <Link key={item.href} href={item.href} className="tab"
      aria-current={item.current ? 'page' : undefined} title={item.hint}>
      {item.label} ({item.count})
    </Link>)}
  </nav>;
}

function AnimalFilters({ projectId, search, summary }: Readonly<{
  projectId: string; search: AnimalSearch; summary: AnimalSummary;
}>) {
  const base = `/projects/${projectId}/livestock/animals`;
  const counts: Record<string, number> = {
    all: summary.total, active: summary.active, ready: summary.ready,
    slaughtered: summary.slaughtered, treatment: summary.treatment,
  };
  return <>
    <form method="get" action={base} className="card filter-bar" role="search" aria-label="بحث في سجل الحيوانات">
      <input type="hidden" name="filter" value={search.filter === 'all' ? '' : search.filter} />
      {search.status !== 'all' ? <input type="hidden" name="status" value={search.status} /> : null}
      {search.species ? <input type="hidden" name="species" value={search.species} /> : null}
      {search.cohortId ? <input type="hidden" name="cohort" value={search.cohortId} /> : null}
      <label>
        <span>رقم الحيوان</span>
        <input name="q" defaultValue={search.q} maxLength={100} placeholder="مثال: K-101 أو 101"
          inputMode="search" autoComplete="off" />
      </label>
      <div className="filter-chips">
        <button type="submit" className="button">بحث</button>
        {isAnimalSearchActive(search)
          ? <Link className="button secondary" href={`${base}#register`}>مسح</Link>
          : null}
      </div>
    </form>
    <FilterChips label="فلترة سريعة للحيوانات" items={ANIMAL_QUICK_FILTERS.map((filter) => ({
      href: animalSearchHref(base, { ...search, filter }),
      label: ANIMAL_QUICK_FILTER_LABEL[filter],
      count: counts[filter] ?? 0,
      current: search.filter === filter,
      hint: ANIMAL_QUICK_FILTER_HINT[filter],
    }))} />
  </>;
}

function BookingFilters({ projectId, search, summary }: Readonly<{
  projectId: string; search: BookingSearch; summary: BookingSummary;
}>) {
  const base = `/projects/${projectId}/livestock/animals`;
  const counts: Record<string, number> = {
    all: summary.total, today: summary.today, late: summary.late,
    waiting: summary.waiting, ready: summary.ready, delivered: summary.delivered,
  };
  return <>
    <form method="get" action={base} className="card filter-bar" role="search" aria-label="بحث في الحجوزات">
      <input type="hidden" name="bfilter" value={search.filter === 'all' ? '' : search.filter} />
      {search.status !== 'all' ? <input type="hidden" name="bstatus" value={search.status} /> : null}
      <label>
        <span>اسم العميل أو الموبايل أو التاريخ</span>
        <input name="bq" defaultValue={search.q} maxLength={80} placeholder="مثال: أحمد، 01012345678، أو 2026-12-05"
          inputMode="search" autoComplete="off" />
      </label>
      <label>
        <span>تاريخ الحجز</span>
        <input type="date" name="bdate" defaultValue={search.date} />
      </label>
      <div className="filter-chips">
        <button type="submit" className="button">بحث</button>
        {isBookingSearchActive(search)
          ? <Link className="button secondary" href={`${base}#bookings`}>مسح</Link>
          : null}
      </div>
    </form>
    <FilterChips label="فلترة سريعة للحجوزات" items={BOOKING_QUICK_FILTERS.map((filter) => ({
      href: bookingSearchHref(base, { ...search, filter }),
      label: BOOKING_QUICK_FILTER_LABEL[filter],
      count: counts[filter] ?? 0,
      current: search.filter === filter,
      hint: BOOKING_QUICK_FILTER_HINT[filter],
    }))} />
  </>;
}

function ResultLine({ shown, total, noun }: Readonly<{ shown: number; total: number; noun: string }>) {
  if (total === 0) return null;
  return <p className="muted animals-result-line" role="status">
    بيظهر {shown} من {total} {noun}
    {total > shown ? ' — ضيّق البحث أو استخدم فلتر.' : '.'}
  </p>;
}

type AnimalsPageProps = Readonly<{
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

/** The bookings tab is this same screen with its bookings section on top, so
 * the two tabs never show a second copy of the same numbers. */
export default async function LivestockAnimalsPage(props: AnimalsPageProps) {
  return <LivestockAnimalsScreen {...props} active="livestock-animals" />;
}

export async function LivestockAnimalsScreen({ params, searchParams, active }: AnimalsPageProps & Readonly<{
  active: 'livestock-animals' | 'livestock-bookings';
}>) {
  const { projectId } = await params;
  const rawSearch = await searchParams;
  const animalSearch = parseAnimalSearch(rawSearch);
  const bookingSearch = parseBookingSearch(rawSearch);
  const bookingSearchOn = isBookingSearchActive(bookingSearch);
  const project = await getProject(projectId);
  if (project?.sector !== 'LIVESTOCK') notFound();
  const [membership, cohorts, rollforward, slaughters, stock, animals, animalSummary, bookingSummary, bookingLists, bookingResults, headCosts, landing] = await Promise.all([
    getCurrentMembership(project.organization_id),
    getLivestockCohorts(projectId),
    getLivestockQuantityRollforward(projectId),
    getSlaughterEvents(projectId),
    getMeatStock(projectId),
    searchAnimals(projectId, animalSearch),
    getAnimalSummary(projectId),
    getBookingSummary(projectId),
    getBookingLists(projectId),
    bookingSearchOn ? searchBookings(projectId, bookingSearch) : Promise.resolve(null),
    getHeadInventoryCosts(projectId),
    getLandingBookings(project.organization_id, projectId),
  ]);
  if (!membership) {
    return <ForbiddenCard projectId={projectId} message="لا تسمح عضويتك الحالية بقراءة الحيوانات والحجوزات." />;
  }

  const today = guidedToday();
  const [pens, penHeads, penHeadsIn, penArchive, penFlowRows] = await Promise.all([
    getPens(projectId), getPenHeadOptions(projectId), getPenHeads(projectId),
    getPenArchive(projectId), getPenFlow(projectId),
  ]);
  const openedAt = new Date().toISOString();
  const quantity = new Map(rollforward.map((row) => [row.cohort_id, row.current_quantity]));
  const options = cohorts
    .filter((cohort) => cohort.lifecycle_state === 'ACTIVE' && cohort.is_operational_as_of_now && (quantity.get(cohort.id) ?? 0) > 0)
    .map((cohort) => ({
      id: cohort.id, reference: cohort.cohort_reference, species: cohort.species, heads: quantity.get(cohort.id) ?? 0,
    }));
  const context = { organizationId: project.organization_id, projectId, today };
  const base = `/projects/${projectId}/livestock/animals`;
  const summary: BookingSummary = bookingSummary ?? {
    total: 0, today: 0, waiting: 0, partial: 0, ready: 0, delivered: 0, canceled: 0, late: 0, neededWeightKg: '0',
  };
  const waiting = bookingLists.active.filter((row) => row.status === 'OPEN');
  const partial = bookingLists.active.filter((row) => row.status === 'PARTIAL');
  const ready = bookingLists.active.filter((row) => row.status === 'ALLOCATED');
  const todayRows = [...bookingLists.active, ...bookingLists.delivered].filter((row) => row.booked_today);
  const slaughterToday = slaughters.filter((event) => event.effective_at.slice(0, 10) === today || new Date(event.effective_at).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }) === today);
  const slaughterHeadsToday = slaughterToday.reduce((total, event) => total + event.heads, 0);
  const waitingHint = landing.length > 0 ? `منهم ${landing.length} طلب من الموقع` : undefined;

  return <section className="stack animals-page">
    <WorkspaceChrome projectId={projectId} active={active} sector="LIVESTOCK"
      title="الحيوانات والذبح والحجوزات" subtitle={project.name}
      internalReference={project.internal_reference} lifecycleState={project.lifecycle_state} />
    <StatGrid label="ملخص اليوم" density="compact">
      <Stat label="ذبح النهاردة (رأس)" value={slaughterHeadsToday} href="#slaughter" />
      <Stat label="مستنية ذبح" value={summary.waiting} hint={waitingHint}
        href={bookingSearchHref(base, { filter: 'waiting' })} />
      <Stat label="ناقصة كيلو" value={summary.partial}
        hint={Number(summary.neededWeightKg) > 0 ? `محتاجة ${formatKg(summary.neededWeightKg)} كجم كمان` : undefined}
        href={bookingSearchHref(base, { filter: 'waiting' })} />
      <Stat label="جاهزة للتسليم" value={summary.ready} href={bookingSearchHref(base, { filter: 'ready' })} />
      <Stat label="متأخرة" value={summary.late} href={bookingSearchHref(base, { filter: 'late' })} />
      <Stat label="لحوم متاحة للبيع (كجم)" value={formatKg(stock?.available_weight_kg ?? 0)} href="#slaughter" />
    </StatGrid>
    <Banner tone="info" role="note">
      الذبح بيوزّع اللحوم على الحجوزات بالترتيب: كل حجز ياخد نصيبه، واللي ميكملش يفضل مستني الذبح اللي بعده.
      اللي ميتوزّعش يفضل متاح للبيع. التسليم مش بيعمل قيد محاسبي لوحده.
    </Banner>
    <p className="farm-more-link">
      <Link className="button secondary" href={`/projects/${projectId}/livestock/inventory`}>مخزون الأعلاف والأدوية</Link>
      {' '}
      <Link className="button secondary" href={`/projects/${projectId}/livestock/inventory/issue`}>صرف سريع</Link>
      {' '}
      <Link className="button secondary" href={`/projects/${projectId}/livestock/tables`}>الجداول والرسوم</Link>
    </p>
    <CompactTabs
      label="أقسام الحيوانات والذبح"
      items={[
        // Bookings are parked for phase two: the panel, its route and its data
        // stay, only the tab leaves the phase-one screen.
        ...(isHiddenInPhaseOne('livestock-bookings') ? [] : [{ href: '#bookings', label: 'الحجوزات' }]),
        { href: '#slaughter', label: 'ذبح' },
        { href: '#register', label: 'سجل الحيوانات' },
        { href: '#pens', label: 'العنابر' },
      ]}
      panels={{
        '#pens': <Section id="pens" title="العنابر" description="العنبر هو مكان الرأس: الأرقام اللي جواه دلوقتي، اللي دخل واللي خرج وليه، وأرشيفه. الدفعة تفضل وحدة الحساب.">
          <div className="stack-lg">
            {pens.length === 0
              ? <EmptyState compact title="لسه مفيش عنابر" description="أضف أول عنبر، وبعدها دخّل فيه أرقام الرؤوس." />
              : <ul className="animals-booking-list">
                {pens.map((pen) => {
                  const heads = penHeadsIn.filter((head) => head.pen_id === pen.pen_id);
                  const capacity = penCapacity(pen.heads, pen.capacity_heads);
                  const flowText = penFlowText(penFlow(penFlowRows.filter((row) => row.pen_id === pen.pen_id)));
                  const archive = penArchive.filter((row) => row.pen_id === pen.pen_id).slice(0, 20);
                  return <li key={pen.pen_id} className="animals-booking">
                    <div className="animals-booking-head">
                      <strong>{pen.name}</strong>
                      <span className={capacity.over ? 'animals-late' : 'muted'}>
                        {capacity.text}{capacity.over ? ' · أكتر من طاقته' : ''}
                      </span>
                    </div>
                    {pen.note ? <p className="muted">{pen.note}</p> : null}
                    {flowText ? <p className="muted">{flowText}</p> : null}
                    {heads.length > 0
                      ? <details className="animals-new">
                        <summary>الأرقام اللي جواه ({heads.length})</summary>
                        <p dir="ltr" className="muted">
                          {heads.map((head) => head.owner_number).join(' · ')}
                        </p>
                      </details>
                      : <p className="muted">مفيش رؤوس جواه دلوقتي.</p>}
                    {archive.length > 0
                      ? <details className="animals-new">
                        <summary>أرشيف العنبر ({archive.length})</summary>
                        <ul className="animals-booking-list">
                          {archive.map((row) => <li key={`${row.movement_id}-${row.direction}`}>
                            <span>
                              {PEN_DIRECTION_LABEL[row.direction]} · {PEN_REASON_LABEL[row.reason as PenMoveReason] ?? row.reason}
                              {' '}· <span dir="ltr">{row.owner_number}</span>
                            </span>
                            <span className="muted">
                              {' '}{dateOnly(row.occurred_on)}
                              {row.other_pen_name ? ` · ${row.other_pen_name}` : ''}
                              {row.note ? ` · ${row.note}` : ''}
                            </span>
                          </li>)}
                        </ul>
                      </details>
                      : null}
                  </li>;
                })}
              </ul>}
            <details className="animals-new" open={pens.length === 0}><summary>عنبر جديد</summary>
              <PenForm organizationId={project.organization_id} projectId={projectId} />
            </details>
            {pens.length > 0 ? <details className="animals-new" open={pens.every((pen) => pen.heads === 0)}>
              <summary>دخول أو خروج أو نقل أرقام</summary>
              <PenMoveForm organizationId={project.organization_id} projectId={projectId}
                pens={pens} today={today} commandNonce={newCommandNonce()} />
            </details> : null}
            {pens.length > 0 && penHeads.length > 0 ? <details className="animals-new"><summary>انقل رأس واحد لحظيرة</summary>
              <PenAssignForm organizationId={project.organization_id} projectId={projectId}
                pens={pens} heads={penHeads} today={today} />
            </details> : null}
          </div>
        </Section>,
        '#bookings': <Section id="bookings" title="الحجوزات" description="ابحث باسم العميل أو الموبايل أو التاريخ، أو اضغط فلتر.">
          <div className="stack-lg">
            <details className="animals-new" open={summary.total === 0}>
              <summary>حجز جديد</summary>
              <BookingForm {...context} commandNonce={newCommandNonce()} />
            </details>
            {landing.length > 0 ? <section className="stack">
              <h3>طلبات من الموقع <span className="muted">({landing.length})</span></h3>
              <p className="muted">دول حجزوا من صفحة الهبوط. افتح الطلب، اكتب السعر والعنوان، واضغط «حوّل لحجز» — الحجز بيتسجل بنفس قواعد الحجز العادية والطلب بيتعلّم إنه اتحوّل.</p>
              <ul className="animals-booking-list">{landing.map((row) => <LandingBookingCard key={row.id} row={row} context={context} />)}</ul>
            </section> : null}
            <BookingFilters projectId={projectId} search={bookingSearch} summary={summary} />
            {bookingResults ? <div className="stack">
              <ResultLine shown={bookingResults.rows.length} total={bookingResults.total} noun="حجز" />
              <BookingList title="نتيجة البحث" rows={bookingResults.rows} empty="مفيش حجوزات مطابقة."
                mode="action" context={context} />
            </div> : <div className="stack-lg">
              <BookingList title="حجوزات النهاردة" rows={todayRows} empty="مفيش حجوزات النهاردة." mode="action" context={context} />
              <BookingList title="جاهزة للتسليم" rows={ready} empty="مفيش حجوزات جاهزة." mode="action" context={context} />
              <BookingList title="ناقصة كيلو" rows={partial} empty="مفيش حجوزات ناقصة." mode="action" context={context} />
              <BookingList title="مستنية ذبح" rows={waiting} empty="مفيش حجوزات مستنية." mode="action" context={context} />
              <BookingList title="اتسلّم" rows={bookingLists.delivered} empty="لسه مفيش حجز اتسلّم." mode="read" context={context} />
              {bookingLists.canceled.length > 0
                ? <BookingList title="ملغي" rows={bookingLists.canceled} empty="" mode="read" context={context} />
                : null}
              {summary.waiting + summary.partial + summary.ready > bookingLists.active.length
                ? <p className="muted">فيه {summary.waiting + summary.partial + summary.ready} حجز لسه في الحركة،
                  وبيظهر أقدمهم هنا. اضغط فلتر «مستنية ذبح» أو ابحث بالاسم تشوف الباقي.</p>
                : null}
            </div>}
          </div>
        </Section>,
        '#slaughter': <Section id="slaughter" title="ذبح" description="سجّل الذبح: عدد الرؤوس والوزن. اللحوم بتتوزّع على الحجوزات بالترتيب.">
          <div className="stack-lg">
            <SlaughterForm {...context} commandNonce={newCommandNonce()} cohorts={options} openedAt={openedAt} />
            <h3>آخر عمليات الذبح</h3>
            {slaughters.length === 0 ? <EmptyState compact title="لسه مفيش ذبح مسجل" /> : <ul className="animals-booking-list">
              {slaughters.slice(0, 30).map((event) => <li key={event.id} className="animals-booking">
                <div className="animals-booking-head"><strong>{event.heads} رأس · {formatKg(event.total_weight_kg)} كجم</strong>
                  <span className="muted">{WEIGHT_BASIS_LABEL[event.weight_basis]}</span></div>
                <p className="muted">{dateTime(event.effective_at)} · الدفعة {event.cohort_reference}
                  {event.live_weight_kg ? ` · الوزن الحي ${formatKg(event.live_weight_kg)} كجم` : ''}</p>
                <p className="muted">
                  اتوزّع على الحجوزات {formatKg(event.allocated_weight_kg)} كجم
                  {Number(event.available_weight_kg) > 0
                    ? ` · متاح للبيع ${formatKg(event.available_weight_kg)} كجم`
                    : ' · كله محجوز'}
                  {event.animal_count > 0 ? ` · ${event.animal_count} حيوان برقم` : ''}
                </p>
              </li>)}
            </ul>}
          </div>
        </Section>,
        '#register': <Section id="register" title="سجل الحيوانات" description="ابحث بالرقم أو اختار فلتر بضغطة. النتائج بتتحسب في قاعدة البيانات.">
          <div className="stack-lg">
            <AnimalFilters projectId={projectId} search={animalSearch} summary={animalSummary} />
            <details className="animals-new">
              <summary>فلترة أكتر (النوع والدفعة والحالة)</summary>
              <form method="get" action={base} className="animals-form" role="search" aria-label="فلترة الحيوانات">
                {animalSearch.q ? <input type="hidden" name="q" value={animalSearch.q} /> : null}
                {animalSearch.filter !== 'all' ? <input type="hidden" name="filter" value={animalSearch.filter} /> : null}
                <label className="full">
                  <span>النوع</span>
                  <select name="species" defaultValue={animalSearch.species}>
                    <option value="">كل الأنواع</option>
                    {Object.entries(SPECIES_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className="full">
                  <span>الدفعة</span>
                  <select name="cohort" defaultValue={animalSearch.cohortId}>
                    <option value="">كل الدفعات</option>
                    {options.map((cohort) => <option key={cohort.id} value={cohort.id}>
                      {cohort.reference} ({SPECIES_LABEL[cohort.species] ?? cohort.species})
                    </option>)}
                  </select>
                </label>
                <label className="full">
                  <span>الحالة</span>
                  <select name="status" defaultValue={animalSearch.status}>
                    <option value="">كل الحالات</option>
                    {(Object.keys(ANIMAL_STATUS_LABEL) as (keyof typeof ANIMAL_STATUS_LABEL)[]).map((status) =>
                      <option key={status} value={status}>{ANIMAL_STATUS_LABEL[status]}</option>)}
                  </select>
                </label>
                <div className="filter-chips full">
                  <button type="submit" className="button">طبّق</button>
                </div>
              </form>
            </details>
            <ResultLine shown={animals.rows.length} total={animals.total} noun="حيوان" />
            <RegisterTable rows={animals.rows} costs={headCosts} projectId={projectId} />
            <details className="animals-new">
              <summary>حيوان جديد</summary>
              <RegisterAnimalForm {...context} commandNonce={newCommandNonce()} cohorts={options} />
            </details>
            <AnimalExitForm {...context} commandNonce={newCommandNonce()} cohorts={options} />
          </div>
        </Section>,
      }}
      aliases={{}}
    />
  </section>;
}
