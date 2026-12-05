'use client';

import { useActionState } from 'react';
import type { ActionState } from '@/features/auth/actions';
import { useCommandIdempotencyKey } from '@/features/livestock/use-command-idempotency-key';
import {
  addBatchPartner,
  closeBatchMoney,
  recognizeBookingRevenue,
  recordPartnerMoney,
  setBatchCycle,
} from '@/features/livestock/batch-money-actions';
import { ANIMAL_KINDS, PARTNER_ROLES, SHARE_BASES } from '@/features/livestock/batch-money-schema';
import { ANIMAL_KIND_LABEL, PARTNER_ROLE_LABEL } from '@/features/livestock/batch-money';

const initialState: ActionState = {};
type Context = Readonly<{ organizationId: string; projectId: string; cohortId: string; commandNonce: string; today: string }>;
export type Option = Readonly<{ id: string; label: string }>;

const BASIS_TEXT = { PRO_RATA: 'حسب مساهمته', FIXED_PROFIT: 'نسبة ثابتة من الربح', FIXED_REVENUE: 'نسبة ثابتة من الإيراد' } as const;

function Hidden({ organizationId, projectId, cohortId, idempotencyKey }: Readonly<{
  organizationId: string; projectId: string; cohortId: string; idempotencyKey: string;
}>) {
  return <>
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="projectId" value={projectId} />
    <input type="hidden" name="cohortId" value={cohortId} />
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

export function PartnerMoneyForm({ commandNonce, today, partners, cashAccounts, ...context }: Context & Readonly<{
  partners: readonly Option[]; cashAccounts: readonly Option[];
}>) {
  const [state, action, pending] = useActionState(recordPartnerMoney, initialState);
  const key = useCommandIdempotencyKey('gf030-money', state, commandNonce);
  if (partners.length === 0) return <p className="muted">ضيف شريك الأول.</p>;
  if (cashAccounts.length === 0) return <p className="muted">مفيش خزنة للمشروع. افتح خزنة الأول.</p>;
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>الشريك</span><select name="partnerId" required>
      {partners.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
    <label><span>النوع</span><select name="kind" defaultValue="FUNDING">
      <option value="FUNDING">دفع للدفعة</option><option value="WITHDRAWAL">سحب</option></select></label>
    <label><span>المبلغ</span><input name="amount" inputMode="decimal" required /></label>
    <label><span>التاريخ</span><input name="occurredOn" type="date" defaultValue={today} max={today} required /></label>
    <label><span>الخزنة</span><select name="cashAccountId" required>
      {cashAccounts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
    <label className="full"><span>ملاحظة <span className="muted">(اختياري)</span></span><input name="note" maxLength={500} /></label>
    <Submit state={state} pending={pending} label="سجّل" />
  </form>;
}

export function AddPartnerForm({ commandNonce, today, parties, ...context }: Context & Readonly<{ parties: readonly Option[] }>) {
  const [state, action, pending] = useActionState(addBatchPartner, initialState);
  const key = useCommandIdempotencyKey('gf030-partner', state, commandNonce);
  if (parties.length === 0) return <p className="muted">مفيش أطراف مسجلة. سجّل الشريك في الأطراف الأول.</p>;
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>الشريك</span><select name="partyId" required>
      {parties.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
    <label><span>دوره</span><select name="partnerRole" defaultValue="FINANCIER">
      {PARTNER_ROLES.map((v) => <option key={v} value={v}>{PARTNER_ROLE_LABEL[v]}</option>)}</select></label>
    <label><span>طريقة النصيب</span><select name="shareBasis" defaultValue="PRO_RATA">
      {SHARE_BASES.map((v) => <option key={v} value={v}>{BASIS_TEXT[v]}</option>)}</select></label>
    <label><span>النسبة الثابتة % <span className="muted">(لو اخترت نسبة ثابتة)</span></span>
      <input name="fixedPercent" inputMode="decimal" /></label>
    <label><span>تاريخ الانضمام</span><input name="joinedOn" type="date" defaultValue={today} required /></label>
    <Submit state={state} pending={pending} label="ضيف الشريك" />
  </form>;
}

export function CycleForm({ commandNonce, today, current, ...context }: Context & Readonly<{
  current: Readonly<{ kind: string; openedOn: string | null; plannedCloseOn: string | null }>;
}>) {
  const [state, action, pending] = useActionState(setBatchCycle, initialState);
  const key = useCommandIdempotencyKey('gf030-cycle', state, commandNonce);
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>نوع الحيوان</span><select name="animalKind" defaultValue={current.kind}>
      {ANIMAL_KINDS.map((v) => <option key={v} value={v}>{ANIMAL_KIND_LABEL[v]}</option>)}</select></label>
    <label><span>تاريخ الفتح</span><input name="openedOn" type="date" defaultValue={current.openedOn ?? today} required /></label>
    <label><span>الإقفال المتوقع</span><input name="plannedCloseOn" type="date" defaultValue={current.plannedCloseOn ?? ''} /></label>
    <Submit state={state} pending={pending} label="احفظ بيانات الدفعة" />
  </form>;
}

export function RecognizeForm({ commandNonce, bookingId, cashAccounts, ...context }: Context & Readonly<{
  bookingId: string; cashAccounts: readonly Option[];
}>) {
  const [state, action, pending] = useActionState(recognizeBookingRevenue, initialState);
  const key = useCommandIdempotencyKey(`gf030-recognize-${bookingId.slice(0, 8)}`, state, commandNonce);
  const first = cashAccounts[0];
  if (!first) return <p className="muted">مفيش خزنة للعربون.</p>;
  return <form action={action} className="form-grid animals-form animals-inline">
    <Hidden {...context} idempotencyKey={key} />
    <input type="hidden" name="bookingId" value={bookingId} />
    <label><span>خزنة العربون</span><select name="cashAccountId" defaultValue={first.id}>
      {cashAccounts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
    <Submit state={state} pending={pending} label="سجّل إيراد الحجز" />
  </form>;
}

export function CloseForm({ commandNonce, ...context }: Context) {
  const [state, action, pending] = useActionState(closeBatchMoney, initialState);
  const key = useCommandIdempotencyKey('gf030-close', state, commandNonce);
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label className="full"><span>ملاحظة الإقفال</span><input name="closeNote" required minLength={2} maxLength={500} /></label>
    <Submit state={state} pending={pending} label="اقفل الدفعة واحسب النصيب" />
    <p className="muted full">الإقفال بيحسب نصيب كل شريك ويثبّته. مفيش فلوس بتتحرك لوحدها.</p>
  </form>;
}
