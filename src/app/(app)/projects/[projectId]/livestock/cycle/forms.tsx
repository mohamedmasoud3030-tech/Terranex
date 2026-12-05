'use client';

import { useActionState, useState } from 'react';
import type { ActionState } from '@/features/auth/actions';
import { useCommandIdempotencyKey } from '@/features/livestock/use-command-idempotency-key';
import {
  recordHeadCost,
  recordHeadEntry,
  recordHeadSlaughter,
  recordHeadWeight,
  saveCycleSettings,
  sellSurplus,
} from '@/features/livestock/head-cycle-actions';
import {
  HEAD_COST_KINDS,
  HEAD_COST_LABEL,
  HEAD_SOURCE_KINDS,
  HEAD_SOURCE_LABEL,
} from '@/features/livestock/head-cycle-schema';
import { addHeadBreed, saveHeadContact, saveHeadDetails, saveMarketPrice } from '@/features/livestock/head-cycle-actions';
import { HEAD_PURPOSE_LABEL, HEAD_REPRO_LABEL, HEAD_SEX_LABEL } from '@/features/livestock/head-cycle-schema';
import { ANIMAL_SEX_LABEL } from '@/features/livestock/animals-labels';

const initialState: ActionState = {};
type Context = Readonly<{ organizationId: string; projectId: string; commandNonce: string; today: string }>;
export type CohortOption = Readonly<{ id: string; reference: string; species: string; heads: number }>;
export type HeadOption = Readonly<{ id: string; number: string; weightKg: string | null; readiness: string }>;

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
    {cohorts.map((c) => <option key={c.id} value={c.id}>{c.reference} · {c.heads} رأس</option>)}
  </select>;
}

function HeadSelect({ heads, name = 'animalId' }: Readonly<{ heads: readonly HeadOption[]; name?: string }>) {
  return <select name={name} required>
    {heads.map((h) => <option key={h.id} value={h.id}>
      {h.number}{h.weightKg ? ` · ${h.weightKg} كجم` : ''}
    </option>)}
  </select>;
}

export function HeadEntryForm({ cohorts, ...context }: Context & Readonly<{ cohorts: readonly CohortOption[] }>) {
  const [state, action, pending] = useActionState(recordHeadEntry, initialState);
  const key = useCommandIdempotencyKey('hc-entry', state, context.commandNonce);
  const [kind, setKind] = useState('MARKET');
  const bought = kind !== 'FARM_BIRTH';
  if (cohorts.length === 0) return <p className="muted">مفيش دفعة نشطة فيها رؤوس.</p>;
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>الدفعة</span><CohortSelect cohorts={cohorts} /></label>
    <label><span>رقم الحيوان</span><input name="ownerNumber" required maxLength={100} autoComplete="off" /></label>
    <label><span>النوع</span><select name="sex" defaultValue="UNKNOWN">
      {(['MALE', 'FEMALE', 'UNKNOWN'] as const).map((v) => <option key={v} value={v}>{ANIMAL_SEX_LABEL[v]}</option>)}
    </select></label>
    <label><span>المصدر</span><select name="sourceKind" value={kind} onChange={(e) => setKind(e.target.value)}>
      {HEAD_SOURCE_KINDS.map((v) => <option key={v} value={v}>{HEAD_SOURCE_LABEL[v]}</option>)}
    </select></label>
    <label><span>اسم السوق أو المورد <span className="muted">(اختياري)</span></span><input name="sourceName" maxLength={160} /></label>
    {bought ? <>
      <label><span>تاريخ الشراء</span><input name="purchasedOn" type="date" defaultValue={context.today} max={context.today} required /></label>
      <label><span>وزن الشراء (كجم)</span><input name="purchaseWeightKg" inputMode="decimal" required /></label>
      <label><span>سعر الكيلو <span className="muted">(أو السعر الإجمالي)</span></span><input name="pricePerKg" inputMode="decimal" /></label>
      <label><span>السعر الإجمالي للرأس <span className="muted">(أو سعر الكيلو)</span></span><input name="totalPrice" inputMode="decimal" /></label>
      <label><span>مصاريف النقل</span><input name="transportCost" inputMode="decimal" placeholder="0" /></label>
      <label><span>تاريخ الوصول</span><input name="arrivedOn" type="date" defaultValue={context.today} max={context.today} /></label>
      <label><span>وزن الوصول (كجم)</span><input name="arrivalWeightKg" inputMode="decimal" /></label>
    </> : null}
    <Submit state={state} pending={pending} label="سجّل الرأس" />
    {bought ? <p className="muted full">اكتب واحد من السعرين والتاني بيتحسب من وزن الشراء.</p> : null}
    <p className="muted full">وزن الوصول أقل من وزن الشراء في العادة، والفرق هو اللي بيتخصم من الرأس.</p>
  </form>;
}

export function HeadWeightForm({ heads, ...context }: Context & Readonly<{ heads: readonly HeadOption[] }>) {
  const [state, action, pending] = useActionState(recordHeadWeight, initialState);
  const key = useCommandIdempotencyKey('hc-weight', state, context.commandNonce);
  if (heads.length === 0) return <p className="muted">سجّل رأس الأول.</p>;
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>الحيوان</span><HeadSelect heads={heads} /></label>
    <label><span>تاريخ الوزن</span><input name="weighedOn" type="date" defaultValue={context.today} max={context.today} required /></label>
    <label><span>الوزن (كجم)</span><input name="weightKg" inputMode="decimal" required /></label>
    <label className="full"><span>ملاحظة <span className="muted">(اختياري)</span></span><input name="note" maxLength={500} /></label>
    <Submit state={state} pending={pending} label="سجّل الوزن" />
  </form>;
}

export function HeadCostForm({ heads, ...context }: Context & Readonly<{ heads: readonly HeadOption[] }>) {
  const [state, action, pending] = useActionState(recordHeadCost, initialState);
  const key = useCommandIdempotencyKey('hc-cost', state, context.commandNonce);
  if (heads.length === 0) return <p className="muted">سجّل رأس الأول.</p>;
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>الحيوان</span><HeadSelect heads={heads} /></label>
    <label><span>نوع التكلفة</span><select name="costKind" defaultValue="FEED">
      {HEAD_COST_KINDS.map((v) => <option key={v} value={v}>{HEAD_COST_LABEL[v]}</option>)}
    </select></label>
    <label><span>المبلغ</span><input name="amount" inputMode="decimal" required /></label>
    <label><span>التاريخ</span><input name="effectiveOn" type="date" defaultValue={context.today} max={context.today} required /></label>
    <Submit state={state} pending={pending} label="سجّل التكلفة" />
  </form>;
}

export function HeadSlaughterForm({ cohorts, readyHeads, openedAt, ...context }: Context & Readonly<{
  cohorts: readonly CohortOption[]; readyHeads: readonly HeadOption[]; openedAt: string;
}>) {
  const [state, action, pending] = useActionState(recordHeadSlaughter, initialState);
  const key = useCommandIdempotencyKey('hc-slaughter', state, context.commandNonce);
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (number: string) => setPicked((current) =>
    current.includes(number) ? current.filter((n) => n !== number) : [...current, number]);
  if (cohorts.length === 0) return <p className="muted">مفيش دفعة نشطة فيها رؤوس.</p>;
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <input type="hidden" name="openedAt" value={openedAt} />
    <input type="hidden" name="animalNumbers" value={picked.join(' ')} />
    <label><span>الدفعة</span><CohortSelect cohorts={cohorts} /></label>
    <label><span>تاريخ الذبح</span><input name="slaughterDate" type="date" defaultValue={context.today} max={context.today} required /></label>
    <fieldset className="full hc-heads">
      <legend>الرؤوس اللي بتتذبح ({picked.length})</legend>
      {readyHeads.length === 0 ? <p className="muted">مفيش رأس جاهز. سجّل وزن أو خلّص فترة الدواء الأول.</p>
        : <ul className="hc-head-list">
          {readyHeads.map((h) => <li key={h.id}>
            <label className="hc-head-pick">
              <input type="checkbox" checked={picked.includes(h.number)} onChange={() => toggle(h.number)} />
              <span>{h.number}{h.weightKg ? ` · ${h.weightKg} كجم` : ''}</span>
            </label>
          </li>)}
        </ul>}
    </fieldset>
    <label><span>الوزن القائم الكلي (كجم)</span><input name="liveWeightKg" inputMode="decimal" required /></label>
    <label><span>نسبة التصافي % <span className="muted">(افتراضي ٥٠)</span></span><input name="yieldPct" inputMode="decimal" placeholder="50" /></label>
    <label><span>رسوم المجزر</span><input name="slaughterhouseFee" inputMode="decimal" placeholder="0" /></label>
    <label><span>نقل الذبح</span><input name="slaughterTransport" inputMode="decimal" placeholder="0" /></label>
    <Submit state={state} pending={pending} label="سجّل الذبح ووزّع" />
    <p className="muted full">التوزيع بيمشي بالترتيب: كل حجز بياخد اللي يكفيه، واللي مش كفاه بياخد جزء ويكمل في الذبح اللي بعده.</p>
  </form>;
}

export function SurplusSaleForm({ events, ...context }: Context & Readonly<{
  events: readonly { id: string; label: string; availableKg: string }[];
}>) {
  const [state, action, pending] = useActionState(sellSurplus, initialState);
  const key = useCommandIdempotencyKey('hc-surplus', state, context.commandNonce);
  if (events.length === 0) return <p className="muted">مفيش لحم فايض للبيع.</p>;
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>ذبح</span><select name="slaughterEventId" required>
      {events.map((e) => <option key={e.id} value={e.id}>{e.label} · متاح {e.availableKg} كجم</option>)}
    </select></label>
    <label><span>الوزن (كجم)</span><input name="weightKg" inputMode="decimal" required /></label>
    <label><span>سعر الكيلو</span><input name="pricePerKg" inputMode="decimal" required /></label>
    <label><span>المشتري</span><input name="buyerName" required maxLength={160} /></label>
    <label><span>تاريخ البيع</span><input name="soldOn" type="date" defaultValue={context.today} max={context.today} required /></label>
    <Submit state={state} pending={pending} label="سجّل بيع الفايض" />
  </form>;
}

export function CycleSettingsForm({ targetWeightKg, yieldPct, ...context }: Context & Readonly<{
  targetWeightKg: string; yieldPct: string;
}>) {
  const [state, action, pending] = useActionState(saveCycleSettings, initialState);
  const key = useCommandIdempotencyKey('hc-settings', state, context.commandNonce);
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>الوزن المستهدف (كجم)</span><input name="targetWeightKg" inputMode="decimal" defaultValue={targetWeightKg} required /></label>
    <label><span>نسبة التصافي %</span><input name="yieldPct" inputMode="decimal" defaultValue={yieldPct} required /></label>
    <Submit state={state} pending={pending} label="حفظ الإعدادات" />
  </form>;
}

export function HeadDetailsForm({ animalId, breeds, current, ...context }: Context & Readonly<{
  animalId: string;
  breeds: readonly { code: string; label: string }[];
  current: { breed: string | null; sex: string | null; purpose: string | null; ageMonths: number | null;
    repro: string | null; lastBirthOn: string | null };
}>) {
  const [state, action, pending] = useActionState(saveHeadDetails, initialState);
  const key = useCommandIdempotencyKey(`hc-details-${animalId}`, state, context.commandNonce);
  const [sex, setSex] = useState(current.sex ?? '');
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <input type="hidden" name="animalId" value={animalId} />
    <label><span>السلالة</span><select name="breedCode" defaultValue={current.breed ?? ''}>
      <option value="">غير محدد</option>
      {breeds.map((b) => <option key={b.code} value={b.code}>{b.label}</option>)}
    </select></label>
    <label><span>الجنس</span><select name="sex" value={sex} onChange={(e) => setSex(e.target.value)}>
      <option value="">غير محدد</option>
      {Object.entries(HEAD_SEX_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select></label>
    <label><span>الغرض</span><select name="purpose" defaultValue={current.purpose ?? ''}>
      <option value="">غير محدد</option>
      {Object.entries(HEAD_PURPOSE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select></label>
    <label><span>العمر التقريبي (شهور)</span><input name="ageMonths" inputMode="numeric" defaultValue={current.ageMonths ?? ''} /></label>
    {sex === 'FEMALE' ? <>
      <label><span>الحالة</span><select name="reproductiveStatus" defaultValue={current.repro ?? ''}>
        <option value="">غير محدد</option>
        {Object.entries(HEAD_REPRO_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select></label>
      <label><span>آخر ولادة</span><input name="lastBirthOn" type="date" max={context.today} defaultValue={current.lastBirthOn ?? ''} /></label>
    </> : null}
    <Submit state={state} pending={pending} label="حفظ بيانات الرأس" />
    <p className="muted full">القيمة القديمة بتتسجل في سجل التغييرات ومبتتمسحش.</p>
  </form>;
}

export function AddBreedForm(context: Context) {
  const [state, action, pending] = useActionState(addHeadBreed, initialState);
  const key = useCommandIdempotencyKey('hc-breed', state, context.commandNonce);
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>سلالة جديدة</span><input name="label" required minLength={2} maxLength={60} /></label>
    <Submit state={state} pending={pending} label="أضف السلالة" />
  </form>;
}

export function MarketPriceForm({ current, ...context }: Context & Readonly<{ current: string }>) {
  const [state, action, pending] = useActionState(saveMarketPrice, initialState);
  const key = useCommandIdempotencyKey('hc-market', state, context.commandNonce);
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>سعر كيلو اللحم في السوق <span className="muted">(للتقدير بس)</span></span>
      <input name="pricePerKg" inputMode="decimal" defaultValue={current} required /></label>
    <Submit state={state} pending={pending} label="حفظ سعر السوق" />
  </form>;
}

export function HeadContactForm({ animalId, sellerName, sellerPhone, note, ...context }: Context & Readonly<{
  animalId: string; sellerName: string | null; sellerPhone: string | null; note: string | null;
}>) {
  const [state, action, pending] = useActionState(saveHeadContact, initialState);
  const key = useCommandIdempotencyKey(`hc-contact-${animalId}`, state, context.commandNonce);
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <input type="hidden" name="animalId" value={animalId} />
    <p className="muted full">البائع: {sellerName ?? 'مش مسجل'}</p>
    <label><span>تليفون البائع</span><input name="sellerPhone" inputMode="tel" dir="ltr" defaultValue={sellerPhone ?? ''} maxLength={25} /></label>
    <label className="full"><span>ملاحظة على الرأس</span><textarea name="note" rows={3} maxLength={1000} defaultValue={note ?? ''} /></label>
    <Submit state={state} pending={pending} label="حفظ التليفون والملاحظة" />
  </form>;
}
