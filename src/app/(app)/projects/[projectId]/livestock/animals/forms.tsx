'use client';

import { useActionState } from 'react';
import type { ActionState } from '@/features/auth/actions';
import { useCommandIdempotencyKey } from '@/features/livestock/use-command-idempotency-key';
import { landingPortion } from '@/features/livestock/booking-workflow';
import type { LandingBookingRow } from '@/features/livestock/animals-queries';
import {
  amendBooking,
  cancelBooking,
  convertLandingBooking,
  createBooking,
  deliverBooking,
  markAnimalsExit,
  recordSlaughter,
  registerAnimal,
} from '@/features/livestock/animals-actions';
import {
  ANIMAL_DEATH_CAUSES,
  ANIMAL_EXIT_TYPES,
  BOOKING_PORTIONS,
  BOOKING_PRICING,
  DEPOSIT_DISPOSITIONS,
  type BookingPortion,
  type BookingPricing,
} from '@/features/livestock/animals-schema';
import {
  ANIMAL_SEX_LABEL,
  DEATH_CAUSE_LABEL,
  DEPOSIT_DISPOSITION_LABEL,
  PORTION_LABEL,
  PRICING_LABEL,
  SPECIES_LABEL,
} from '@/features/livestock/animals-labels';

const initialState: ActionState = {};
export type CohortOption = Readonly<{ id: string; reference: string; species: string; heads: number }>;
type Context = Readonly<{ organizationId: string; projectId: string; commandNonce: string; today: string }>;

function Hidden({ organizationId, projectId, idempotencyKey }: Readonly<{
  organizationId: string; projectId: string; idempotencyKey: string;
}>) {
  return <>
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="projectId" value={projectId} />
    <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
  </>;
}

function Submit({ state, pending, label }: Readonly<{ state: ActionState; pending: boolean; label: string }>) {
  return <div className="full stack">
    {state.error ? <p className="error" role="alert">{state.error}</p> : null}
    {!state.error && (state.successCount ?? 0) > 0 ? <output className="status">تم الحفظ.</output> : null}
    <button type="submit" className="animals-big-button" disabled={pending}>{pending ? 'جارٍ الحفظ…' : label}</button>
  </div>;
}

function CohortSelect({ cohorts }: Readonly<{ cohorts: readonly CohortOption[] }>) {
  return <select name="cohortId" required>
    {cohorts.map((c) => <option key={c.id} value={c.id}>
      {c.reference} · {SPECIES_LABEL[c.species] ?? c.species} · {c.heads} رأس
    </option>)}
  </select>;
}

export function SlaughterForm({ cohorts, commandNonce, today, openedAt, ...context }: Context & Readonly<{
  cohorts: readonly CohortOption[]; openedAt: string;
}>) {
  const [state, action, pending] = useActionState(recordSlaughter, initialState);
  const key = useCommandIdempotencyKey('ls29-slaughter', state, commandNonce);
  if (cohorts.length === 0) return <p className="muted">مفيش دفعة نشطة فيها رؤوس عشان تسجّل ذبح.</p>;
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <input type="hidden" name="openedAt" value={openedAt} />
    <input type="hidden" name="weightBasis" value="CARCASS" />
    <label><span>الدفعة</span><CohortSelect cohorts={cohorts} /></label>
    <label><span>عدد الرؤوس</span><input name="heads" inputMode="numeric" pattern="[0-9]+" required /></label>
    <label><span>الوزن بعد الذبح بالكيلو</span><input name="totalWeightKg" inputMode="decimal" required /></label>
    <label><span>الوزن الحي قبل الذبح <span className="muted">(اختياري)</span></span>
      <input name="liveWeightKg" inputMode="decimal" /></label>
    <label><span>تاريخ الذبح</span><input name="slaughterDate" type="date" defaultValue={today} max={today} required /></label>
    <label className="full"><span>أرقام الحيوانات <span className="muted">(اختياري، افصل بينهم بمسافة أو فاصلة)</span></span>
      <textarea name="animalNumbers" rows={2} inputMode="text" /></label>
    <Submit state={state} pending={pending} label="سجّل الذبح" />
    <p className="muted full">
      الوزن الافتراضي هو وزن اللحوم بعد الذبح، والوزن الحي بيتحفظ لوحده. الذبح بينقص عدد الرؤوس ومش بيتحسب نفوق.
      اللحوم بتتوزّع على الحجوزات بالترتيب، واللي ميتوزّعش يفضل متاح للبيع.
    </p>
  </form>;
}

export function BookingForm({ commandNonce, today, ...context }: Context) {
  const [state, action, pending] = useActionState(createBooking, initialState);
  const key = useCommandIdempotencyKey('ls29-booking', state, commandNonce);
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>العميل</span><input name="customerName" required minLength={2} maxLength={160} autoComplete="off" /></label>
    <fieldset className="full animals-portions">
      <legend>الحجز</legend>
      {BOOKING_PORTIONS.map((v, i) => <label key={v} className="animals-portion">
        <input type="radio" name="portion" value={v} defaultChecked={i === 1} required /><span>{PORTION_LABEL[v]}</span>
      </label>)}
    </fieldset>
    <label><span>التسعير</span><select name="pricingBasis" defaultValue="PER_PORTION">
      {BOOKING_PRICING.map((v) => <option key={v} value={v}>{PRICING_LABEL[v]}</option>)}
    </select></label>
    <label><span>السعر <span className="muted">(للجزء أو للكيلو حسب التسعير)</span></span>
      <input name="price" inputMode="decimal" required /></label>
    <label><span>العربون <span className="muted">(لو فيه)</span></span><input name="deposit" inputMode="decimal" /></label>
    <label><span>تاريخ الحجز</span><input name="bookedOn" type="date" defaultValue={today} required /></label>
    <label><span>تاريخ التسليم المطلوب <span className="muted">(اختياري)</span></span>
      <input name="wantedOn" type="date" min={today} /></label>
    <label><span>موبايل العميل <span className="muted">(اختياري)</span></span>
      <input name="customerPhone" inputMode="tel" autoComplete="off" placeholder="01012345678" dir="ltr" /></label>
    <label><span>عنوان العميل <span className="muted">(اختياري)</span></span>
      <input name="customerAddress" maxLength={300} autoComplete="off" /></label>
    <Submit state={state} pending={pending} label="سجّل الحجز" />
  </form>;
}

/**
 * One landing request, turned into a booking from the same screen.
 *
 * What the customer typed on the landing page is already here: name, mobile,
 * portion and the delivery date they asked for. The form asks for what the
 * landing does not collect — the price, how it is priced, the deposit and the
 * address — and saving books it under the farm's ordinary booking rules and
 * marks the request handled in the same press.
 */
export function LandingBookingForm({ commandNonce, today, row, ...context }: Context & Readonly<{
  row: LandingBookingRow;
}>) {
  const [state, action, pending] = useActionState(convertLandingBooking, initialState);
  const key = useCommandIdempotencyKey(`ls-landing-${row.id}`, state, commandNonce);
  const portion = landingPortion(row.portion);
  // The landing date can already have passed by the time the owner books it; a
  // booking cannot promise a delivery before it was made, so that one case
  // starts from today.
  const wanted = row.delivery_date >= today ? row.delivery_date : today;
  return <details className="animals-new">
    <summary>حوّل الطلب لحجز</summary>
    <form action={action} className="form-grid animals-form">
      <Hidden {...context} idempotencyKey={key} />
      <input type="hidden" name="landingBookingId" value={row.id} />
      <input type="hidden" name="customerName" value={row.name} />
      <input type="hidden" name="portion" value={portion ?? 'HALF'} />
      <input type="hidden" name="bookedOn" value={today} />
      <input type="hidden" name="wantedOn" value={wanted} />
      <p className="full muted">
        {row.name} · {row.portion} · التسليم {row.delivery_date}
        {portion ? null : ' — الجزء اللي طلبه غير معروف، الحجز هيتسجل نصف لحد ما تعدّله.'}
      </p>
      <label><span>التسعير</span><select name="pricingBasis" defaultValue="PER_PORTION">
        {BOOKING_PRICING.map((v) => <option key={v} value={v}>{PRICING_LABEL[v]}</option>)}
      </select></label>
      <label><span>السعر <span className="muted">(للجزء أو للكيلو حسب التسعير)</span></span>
        <input name="price" inputMode="decimal" required /></label>
      <label><span>العربون <span className="muted">(لو فيه)</span></span><input name="deposit" inputMode="decimal" /></label>
      <label><span>موبايل العميل</span>
        <input name="customerPhone" defaultValue={row.phone} inputMode="tel" dir="ltr" autoComplete="off" /></label>
      <label><span>عنوان العميل <span className="muted">(الموقع مابيسألش عنه)</span></span>
        <input name="customerAddress" maxLength={300} autoComplete="off" /></label>
      <label><span>ملاحظات</span><input name="notes" maxLength={2000} defaultValue={row.note ?? ''} /></label>
      <Submit state={state} pending={pending} label="حوّل لحجز" />
    </form>
  </details>;
}

/**
 * Correcting a booking that has not taken any meat yet. Every field is
 * pre-filled with what the booking says now, so saving the form means "the
 * booking is this", and the server records exactly what changed and why.
 */
export function AmendBookingForm({ commandNonce, bookingId, booking, ...context }: Context & Readonly<{
  bookingId: string;
  booking: Readonly<{
    portion: BookingPortion;
    pricingBasis: BookingPricing;
    price: string;
    deposit: string;
    wantedOn: string | null;
    customerPhone: string | null;
    customerAddress: string | null;
  }>;
}>) {
  const [state, action, pending] = useActionState(amendBooking, initialState);
  const key = useCommandIdempotencyKey(`ls29-amend-${bookingId.slice(0, 8)}`, state, commandNonce);
  return <details className="animals-cancel">
    <summary>تعديل الحجز</summary>
    <form action={action} className="form-grid animals-form">
      <Hidden {...context} idempotencyKey={key} />
      <input type="hidden" name="bookingId" value={bookingId} />
      <label><span>الجزء</span><select name="portion" defaultValue={booking.portion}>
        {BOOKING_PORTIONS.map((v) => <option key={v} value={v}>{PORTION_LABEL[v]}</option>)}
      </select></label>
      <label><span>التسعير</span><select name="pricingBasis" defaultValue={booking.pricingBasis}>
        {BOOKING_PRICING.map((v) => <option key={v} value={v}>{PRICING_LABEL[v]}</option>)}
      </select></label>
      <label><span>السعر</span><input name="price" inputMode="decimal" defaultValue={booking.price} required /></label>
      <label><span>العربون</span><input name="deposit" inputMode="decimal" defaultValue={booking.deposit} /></label>
      <label><span>تاريخ التسليم المطلوب</span>
        <input name="wantedOn" type="date" defaultValue={booking.wantedOn ?? ''} /></label>
      <label><span>موبايل العميل</span>
        <input name="customerPhone" inputMode="tel" autoComplete="off" dir="ltr"
          defaultValue={booking.customerPhone ?? ''} placeholder="01012345678" /></label>
      <label className="full"><span>عنوان العميل</span>
        <input name="customerAddress" maxLength={300} autoComplete="off" defaultValue={booking.customerAddress ?? ''} /></label>
      <label className="full"><span>سبب التعديل</span><input name="reason" required minLength={2} maxLength={500} /></label>
      <p className="muted full">
        التعديل مسموح لحد ما يتوزّع على الحجز لحوم. بعد التوزيع الحجز بيتقفل، والطريق الوحيد هو الإلغاء.
      </p>
      <Submit state={state} pending={pending} label="احفظ التعديل" />
    </form>
  </details>;
}

export function DeliverForm({ commandNonce, bookingId, today, perKg, allocatedWeight, ...context }: Context & Readonly<{
  bookingId: string; perKg: boolean; allocatedWeight: string | null;
}>) {
  const [state, action, pending] = useActionState(deliverBooking, initialState);
  const key = useCommandIdempotencyKey(`ls29-deliver-${bookingId.slice(0, 8)}`, state, commandNonce);
  return <form action={action} className="form-grid animals-form animals-inline">
    <Hidden {...context} idempotencyKey={key} />
    <input type="hidden" name="bookingId" value={bookingId} />
    <input type="hidden" name="deliveredOn" value={today} />
    {perKg ? <label><span>الوزن المسلّم بالكيلو <span className="muted">(المتوقع {allocatedWeight})</span></span>
      <input name="deliveredWeightKg" inputMode="decimal" defaultValue={allocatedWeight ?? ''} /></label> : null}
    <Submit state={state} pending={pending} label="اتسلّم للعميل" />
  </form>;
}

export function CancelBookingForm({ commandNonce, bookingId, hasDeposit, ...context }: Context & Readonly<{
  bookingId: string; hasDeposit: boolean;
}>) {
  const [state, action, pending] = useActionState(cancelBooking, initialState);
  const key = useCommandIdempotencyKey(`ls29-cancel-${bookingId.slice(0, 8)}`, state, commandNonce);
  return <details className="animals-cancel">
    <summary>إلغاء الحجز</summary>
    <form action={action} className="form-grid animals-form">
      <Hidden {...context} idempotencyKey={key} />
      <input type="hidden" name="bookingId" value={bookingId} />
      <label><span>السبب</span><input name="reason" required minLength={2} maxLength={500} /></label>
      {hasDeposit ? <label><span>مصير العربون</span><select name="depositDisposition" defaultValue="KEPT_BY_FARM">
        {DEPOSIT_DISPOSITIONS.map((v) => <option key={v} value={v}>{DEPOSIT_DISPOSITION_LABEL[v]}</option>)}
      </select></label> : null}
      {hasDeposit ? <label><span>ملاحظة على العربون <span className="muted">(اختياري)</span></span>
        <input name="depositNote" maxLength={500} /></label> : null}
      <p className="muted full">الإلغاء بيسجّل الحالة ومصير العربون، ومش بيعمل أي حركة فلوس. اللحوم اللي كانت على الحجز بترجع متاحة للبيع.</p>
      <Submit state={state} pending={pending} label="أكّد الإلغاء" />
    </form>
  </details>;
}

export function RegisterAnimalForm({ cohorts, commandNonce, today, ...context }: Context & Readonly<{
  cohorts: readonly CohortOption[];
}>) {
  const [state, action, pending] = useActionState(registerAnimal, initialState);
  const key = useCommandIdempotencyKey('ls29-animal', state, commandNonce);
  if (cohorts.length === 0) return <p className="muted">مفيش دفعة نشطة عشان تسجّل فيها حيوان.</p>;
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>رقم الحيوان</span><input name="ownerNumber" required maxLength={100} autoComplete="off" /></label>
    <label><span>الدفعة</span><CohortSelect cohorts={cohorts} /></label>
    <label><span>الجنس</span><select name="sex" defaultValue="UNKNOWN">
      {(['UNKNOWN', 'MALE', 'FEMALE'] as const).map((v) => <option key={v} value={v}>{ANIMAL_SEX_LABEL[v]}</option>)}
    </select></label>
    <label><span>تاريخ الدخول</span><input name="entryDate" type="date" defaultValue={today} max={today} required /></label>
    <label><span>الوزن عند الدخول بالكيلو <span className="muted">(اختياري)</span></span>
      <input name="entryWeightKg" inputMode="decimal" /></label>
    <label><span>اللون <span className="muted">(اختياري)</span></span>
      <input name="color" maxLength={40} autoComplete="off" placeholder="مثال: أبيض في أسود" /></label>
    <Submit state={state} pending={pending} label="سجّل الحيوان" />
  </form>;
}

export function AnimalExitForm({ cohorts, commandNonce, today, ...context }: Context & Readonly<{
  cohorts: readonly CohortOption[];
}>) {
  const [state, action, pending] = useActionState(markAnimalsExit, initialState);
  const key = useCommandIdempotencyKey('ls29-exit', state, commandNonce);
  if (cohorts.length === 0) return null;
  return <details className="animals-cancel">
    <summary>تسجيل حيوانات نافقة أو مباعة</summary>
    <form action={action} className="form-grid animals-form">
      <Hidden {...context} idempotencyKey={key} />
      <label><span>الدفعة</span><CohortSelect cohorts={cohorts} /></label>
      <label><span>الحالة</span><select name="exitType" defaultValue="DEAD">
        <option value={ANIMAL_EXIT_TYPES[1]}>نافق (بينقص العدد ويتحسب نفوق)</option>
        <option value={ANIMAL_EXIT_TYPES[0]}>مباع (علامة بس، البيع نفسه من تبويب المبيعات)</option>
      </select></label>
      <label><span>السبب <span className="muted">(للنافق)</span></span><select name="cause" defaultValue="UNKNOWN">
        {ANIMAL_DEATH_CAUSES.map((v) => <option key={v} value={v}>{DEATH_CAUSE_LABEL[v]}</option>)}
      </select></label>
      <label><span>التاريخ</span><input name="exitOn" type="date" defaultValue={today} max={today} required /></label>
      <label className="full"><span>أرقام الحيوانات</span><textarea name="animalNumbers" rows={2} required /></label>
      <Submit state={state} pending={pending} label="سجّل" />
    </form>
  </details>;
}
