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
import {
  getAnimalRegister,
  getLandingBookings,
  getSlaughterBookings,
  getSlaughterEvents,
  type AnimalRegisterRow,
  type BookingRow,
  type LandingBookingRow,
} from '@/features/livestock/animals-queries';
import {
  bookingAmountMinor,
  bucketBookings,
  headsToCover,
  waitingUnits,
} from '@/features/livestock/slaughter-bookings';
import {
  ANIMAL_STATUS_LABEL,
  ANIMAL_STATUS_TONE,
  ANIMAL_SEX_LABEL,
  BOOKING_STATUS_LABEL,
  BOOKING_STATUS_TONE,
  PORTION_LABEL,
  PRICING_LABEL,
  SPECIES_LABEL,
  WEIGHT_BASIS_LABEL,
} from '@/features/livestock/animals-labels';
import {
  AnimalExitForm,
  BookingForm,
  CancelBookingForm,
  DeliverForm,
  RegisterAnimalForm,
  SlaughterForm,
} from './forms';

export const dynamic = 'force-dynamic';

const dateOnly = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('ar-EG');
const dateTime = (value: string) => new Date(value).toLocaleString('ar-EG');

function BookingCard({ row, mode, context }: Readonly<{
  row: BookingRow;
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
  return <li className="animals-booking">
    <div className="animals-booking-head">
      <strong>{row.customer_name}</strong>
      <StatusBadge tone={BOOKING_STATUS_TONE[row.status]}>{BOOKING_STATUS_LABEL[row.status]}</StatusBadge>
    </div>
    <p><b>{PORTION_LABEL[row.portion]}</b> · {dateOnly(row.booked_on)}</p>
    <p className="muted">
      السعر {formatMinorUnits(priceMinor, row.currency)} {PRICING_LABEL[row.pricing_basis]}
      {deposit > 0n ? ` · عربون ${formatMinorUnits(deposit, row.currency)}` : ''}
    </p>
    {row.allocated_weight_kg ? <p className="muted">
      نصيبه من الذبح {row.delivered_weight_kg ?? row.allocated_weight_kg} كجم
    </p> : null}
    {total !== null ? <p>
      {row.status === 'DELIVERED' ? 'الإجمالي' : 'الإجمالي المتوقع'} {formatMinorUnits(total, row.currency)}
      {remaining !== null ? <> · <b>المتبقي {formatMinorUnits(remaining, row.currency)}</b></> : null}
    </p> : null}
    {row.status === 'DELIVERED' && row.delivered_on ? <p className="muted">اتسلّم {dateOnly(row.delivered_on)}</p> : null}
    {row.status === 'CANCELED' ? <p className="muted">اتلغى: {row.cancel_reason}</p> : null}
    {mode === 'action' && row.status === 'ALLOCATED'
      ? <DeliverForm {...context} commandNonce={newCommandNonce()} bookingId={row.id} perKg={perKg}
          allocatedWeight={row.allocated_weight_kg} />
      : null}
    {mode === 'action' && (row.status === 'OPEN' || row.status === 'ALLOCATED')
      ? <CancelBookingForm {...context} commandNonce={newCommandNonce()} bookingId={row.id} />
      : null}
  </li>;
}

function LandingBookingCard({ row }: Readonly<{ row: LandingBookingRow }>) {
  return <li className="animals-booking">
    <div className="animals-booking-head">
      <strong>{row.name}</strong>
      <StatusBadge tone="info">من الموقع</StatusBadge>
    </div>
    <p><b>{row.portion}</b> · التسليم {dateOnly(row.delivery_date)}</p>
    <p className="muted">
      موبايل <a href={`tel:${row.phone}`} dir="ltr">{row.phone}</a>
    </p>
    {row.note ? <p className="muted">{row.note}</p> : null}
  </li>;
}

function BookingList({ title, rows, empty, mode, context }: Readonly<{
  title: string; rows: readonly BookingRow[]; empty: string; mode: 'action' | 'read';
  context: { organizationId: string; projectId: string; today: string };
}>) {
  return <section className="stack">
    <h3>{title} <span className="muted">({rows.length})</span></h3>
    {rows.length === 0 ? <p className="muted">{empty}</p>
      : <ul className="animals-booking-list">{rows.map((row) => <BookingCard key={row.id} row={row} mode={mode} context={context} />)}</ul>}
  </section>;
}

function RegisterTable({ rows }: Readonly<{ rows: readonly AnimalRegisterRow[] }>) {
  if (rows.length === 0) return <p className="muted">مفيش حيوانات مطابقة.</p>;
  return <ul className="animals-register">
    {rows.map((row) => <li key={row.animal_id} className="animals-booking">
      <div className="animals-booking-head">
        <strong>{row.owner_number}</strong>
        <StatusBadge tone={ANIMAL_STATUS_TONE[row.status]}>{ANIMAL_STATUS_LABEL[row.status]}</StatusBadge>
      </div>
      <p className="muted">
        {SPECIES_LABEL[row.species] ?? row.species} · {ANIMAL_SEX_LABEL[row.sex] ?? row.sex} · الدفعة {row.cohort_reference}
      </p>
      <p className="muted">
        دخل {row.entry_date ? dateOnly(row.entry_date) : '-'}
        {row.entry_weight_kg ? ` بوزن ${row.entry_weight_kg} كجم` : ''}
        {row.exit_on ? ` · خرج ${dateOnly(row.exit_on)}` : ''}
      </p>
    </li>)}
  </ul>;
}

export default async function LivestockAnimalsPage({ params, searchParams }: Readonly<{
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ q?: string }>;
}>) {
  const { projectId } = await params;
  const search = ((await searchParams).q ?? '').slice(0, 100);
  const project = await getProject(projectId);
  if (project?.sector !== 'LIVESTOCK') notFound();
  const [membership, cohorts, rollforward, bookings, slaughters, register, landing] = await Promise.all([
    getCurrentMembership(project.organization_id),
    getLivestockCohorts(projectId),
    getLivestockQuantityRollforward(projectId),
    getSlaughterBookings(projectId),
    getSlaughterEvents(projectId),
    getAnimalRegister(projectId, search),
    getLandingBookings(project.organization_id, projectId),
  ]);
  if (!membership) {
    return <ForbiddenCard projectId={projectId} message="لا تسمح عضويتك الحالية بقراءة الحيوانات والحجوزات." />;
  }

  const today = guidedToday();
  const openedAt = new Date().toISOString();
  const quantity = new Map(rollforward.map((row) => [row.cohort_id, row.current_quantity]));
  const options = cohorts
    .filter((cohort) => cohort.lifecycle_state === 'ACTIVE' && cohort.is_operational_as_of_now && (quantity.get(cohort.id) ?? 0) > 0)
    .map((cohort) => ({
      id: cohort.id, reference: cohort.cohort_reference, species: cohort.species, heads: quantity.get(cohort.id) ?? 0,
    }));
  const context = { organizationId: project.organization_id, projectId, today };
  const buckets = bucketBookings(bookings, today);
  const waitingShares = waitingUnits(bookings);
  const slaughterToday = slaughters.filter((event) => event.effective_at.slice(0, 10) === today || new Date(event.effective_at).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }) === today);
  const slaughterHeadsToday = slaughterToday.reduce((total, event) => total + event.heads, 0);
  const waitingHint = [
    waitingShares > 0 ? `محتاجة ${headsToCover(waitingShares)} رأس تقريبًا` : null,
    landing.length > 0 ? `منهم ${landing.length} من الموقع` : null,
  ].filter(Boolean).join(' · ') || undefined;

  return <section className="stack animals-page">
    <WorkspaceChrome projectId={projectId} active="livestock-animals" sector="LIVESTOCK"
      title="الحيوانات والذبح والحجوزات" subtitle={project.name}
      internalReference={project.internal_reference} lifecycleState={project.lifecycle_state} />
    <StatGrid label="ملخص اليوم" density="compact">
      <Stat label="ذبح النهاردة (رأس)" value={slaughterHeadsToday} href="#slaughter" />
      <Stat label="حجوزات مستنية" value={buckets.waiting.length + landing.length}
        hint={waitingHint} href="#bookings" />
      <Stat label="جاهزة للتسليم" value={buckets.waiting.filter((row) => row.status === 'ALLOCATED').length} href="#bookings" />
      <Stat label="اتسلّمت" value={buckets.delivered.length} href="#bookings" />
    </StatGrid>
    <Banner tone="info" role="note">
      الحجز بيسجّل العميل والسعر والعربون والمتبقي. تسليم الحجز مش بيعمل قيد محاسبي لوحده، والبيع بيتحسب هنا بس.
    </Banner>
    <CompactTabs
      label="أقسام الحيوانات والذبح"
      items={[
        { href: '#bookings', label: 'الحجوزات' },
        { href: '#slaughter', label: 'ذبح' },
        { href: '#register', label: 'سجل الحيوانات' },
      ]}
      panels={{
        '#bookings': <Section id="bookings" title="الحجوزات" description="الحجوزات النهاردة، اللي مستني، واللي اتسلّم.">
          <div className="stack-lg">
            <details className="animals-new" open={bookings.length === 0}>
              <summary>حجز جديد</summary>
              <BookingForm {...context} commandNonce={newCommandNonce()} />
            </details>
            {landing.length > 0 ? <section className="stack">
              <h3>طلبات من الموقع <span className="muted">({landing.length})</span></h3>
              <p className="muted">دول حجزوا من اللاندينج بادج. كلم العميل، وبعدين سجّل الحجز من «حجز جديد».</p>
              <ul className="animals-booking-list">{landing.map((row) => <LandingBookingCard key={row.id} row={row} />)}</ul>
            </section> : null}
            <BookingList title="النهاردة" rows={buckets.today} empty="مفيش حجوزات النهاردة." mode="action" context={context} />
            <BookingList title="مستني" rows={buckets.waiting} empty="مفيش حجوزات مستنية." mode="action" context={context} />
            <BookingList title="اتسلّم" rows={buckets.delivered.slice(0, 50)} empty="لسه مفيش حجز اتسلّم." mode="read" context={context} />
            {buckets.canceled.length > 0
              ? <BookingList title="ملغي" rows={buckets.canceled.slice(0, 20)} empty="" mode="read" context={context} />
              : null}
          </div>
        </Section>,
        '#slaughter': <Section id="slaughter" title="ذبح" description="سجّل الذبح: عدد الرؤوس والوزن. الحجوزات المفتوحة بتتوزّع بالترتيب.">
          <div className="stack-lg">
            <SlaughterForm {...context} commandNonce={newCommandNonce()} cohorts={options} openedAt={openedAt} />
            <h3>آخر عمليات الذبح</h3>
            {slaughters.length === 0 ? <EmptyState compact title="لسه مفيش ذبح مسجل" /> : <ul className="animals-booking-list">
              {slaughters.slice(0, 30).map((event) => <li key={event.id} className="animals-booking">
                <div className="animals-booking-head"><strong>{event.heads} رأس · {event.total_weight_kg} كجم</strong>
                  <span className="muted">{WEIGHT_BASIS_LABEL[event.weight_basis]}</span></div>
                <p className="muted">{dateTime(event.effective_at)} · الدفعة {event.cohort_reference}</p>
                <p className="muted">
                  موزّع على الحجوزات {event.allocated_units} من {event.capacity_units} أرباع
                  {event.unallocated_units > 0 ? ` · فاضل ${event.unallocated_units} بدون حجز` : ''}
                  {event.animal_count > 0 ? ` · ${event.animal_count} حيوان برقم` : ''}
                </p>
              </li>)}
            </ul>}
          </div>
        </Section>,
        '#register': <Section id="register" title="سجل الحيوانات" description="ابحث برقم الحيوان وهيظهر فورًا.">
          <div className="stack-lg">
            <form method="get" action={`/projects/${projectId}/livestock/animals#register`} className="animals-search" role="search">
              <label className="sr-only" htmlFor="animal-search">رقم الحيوان</label>
              <input id="animal-search" name="q" defaultValue={search} placeholder="رقم الحيوان" inputMode="search"
                autoComplete="off" />
              <button type="submit" className="animals-big-button">بحث</button>
              {search ? <Link className="button secondary" href={`/projects/${projectId}/livestock/animals#register`}>مسح</Link> : null}
            </form>
            <RegisterTable rows={register} />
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
