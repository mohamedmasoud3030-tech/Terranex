'use client';

import { useActionState, useState } from 'react';
import type { ActionState } from '@/features/auth/actions';
import { useCommandIdempotencyKey } from '@/features/livestock/use-command-idempotency-key';
import {
  createInventoryItem,
  recordAdjustment,
  recordIssue,
  recordPurchase,
  setReorderLevel,
} from '@/features/livestock/inventory-actions';
import { INVENTORY_KINDS, unitsForKind, type InventoryKind } from '@/features/livestock/inventory-schema';
import { INVENTORY_KIND_LABEL, INVENTORY_UNIT_LABEL } from '@/features/livestock/inventory-labels';
import { SPECIES_LABEL } from '@/features/livestock/animals-labels';
import { formatQuantity } from '@/features/livestock/inventory';

const initialState: ActionState = {};
type Context = Readonly<{ organizationId: string; projectId: string; commandNonce: string; openedAt: string }>;

function Hidden({ organizationId, projectId, idempotencyKey, openedAt }: Readonly<{
  organizationId: string; projectId: string; idempotencyKey: string; openedAt?: string;
}>) {
  return <>
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="projectId" value={projectId} />
    <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
    {openedAt ? <input type="hidden" name="openedAt" value={openedAt} /> : null}
  </>;
}

function Submit({ state, pending, label }: Readonly<{ state: ActionState; pending: boolean; label: string }>) {
  return <div className="full stack">
    {state.error ? <p className="error" role="alert">{state.error}</p> : null}
    {!state.error && (state.successCount ?? 0) > 0 ? <output className="status">تم الحفظ.</output> : null}
    <button type="submit" className="animals-big-button" disabled={pending}>{pending ? 'جارٍ الحفظ…' : label}</button>
  </div>;
}

export type ItemOption = Readonly<{ id: string; name: string; unit: keyof typeof INVENTORY_UNIT_LABEL; balance: string }>;
export type CohortOption = Readonly<{ id: string; reference: string; species: string; heads: number }>;
export type AnimalOption = Readonly<{ id: string; cohortId: string; number: string }>;

export function CreateItemForm({ commandNonce, openedAt: _openedAt, ...context }: Context) {
  const [state, action, pending] = useActionState(createInventoryItem, initialState);
  const key = useCommandIdempotencyKey('ls31-item', state, commandNonce);
  const [kind, setKind] = useState<InventoryKind>('CONCENTRATE');
  const units = unitsForKind(kind);
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label><span>اسم الصنف</span><input name="name" required minLength={2} maxLength={160} autoComplete="off" /></label>
    <label><span>النوع</span>
      <select name="kind" value={kind} onChange={(event) => setKind(event.target.value as InventoryKind)}>
        {INVENTORY_KINDS.map((value) => <option key={value} value={value}>{INVENTORY_KIND_LABEL[value]}</option>)}
      </select></label>
    <label><span>الوحدة</span>
      <select name="unit" key={kind} defaultValue={units[0]}>
        {units.map((value) => <option key={value} value={value}>{INVENTORY_UNIT_LABEL[value]}</option>)}
      </select></label>
    <label><span>سعر الشراء للوحدة</span><input name="price" inputMode="decimal" required /></label>
    <label><span>المورد <span className="muted">(اختياري)</span></span><input name="supplierName" maxLength={160} autoComplete="off" /></label>
    <label><span>حد إعادة الطلب <span className="muted">(لو الرصيد نزل عنه يظهر تنبيه)</span></span>
      <input name="reorderLevel" inputMode="decimal" /></label>
    <Submit state={state} pending={pending} label="أضف الصنف" />
  </form>;
}

export function PurchaseForm({ commandNonce, itemId, unitLabel, supplier, ...context }: Context & Readonly<{
  itemId: string; unitLabel: string; supplier: string | null;
}>) {
  const [state, action, pending] = useActionState(recordPurchase, initialState);
  const key = useCommandIdempotencyKey(`ls31-buy-${itemId.slice(0, 8)}`, state, commandNonce);
  return <form action={action} className="form-grid animals-form animals-inline">
    <Hidden {...context} idempotencyKey={key} />
    <input type="hidden" name="itemId" value={itemId} />
    <label><span>الكمية الواردة ({unitLabel})</span><input name="quantity" inputMode="decimal" required /></label>
    <label><span>سعر الوحدة <span className="muted">(سيبه فاضي لو نفس آخر سعر)</span></span><input name="price" inputMode="decimal" /></label>
    <label><span>المورد</span><input name="supplierName" defaultValue={supplier ?? ''} maxLength={160} autoComplete="off" /></label>
    <label><span>ملاحظة <span className="muted">(اختياري)</span></span><input name="note" maxLength={500} autoComplete="off" /></label>
    <Submit state={state} pending={pending} label="سجّل وارد" />
  </form>;
}

export function ReorderForm({ itemId, current, organizationId, projectId, commandNonce: _nonce, openedAt: _at }: Context & Readonly<{
  itemId: string; current: string;
}>) {
  const [state, action, pending] = useActionState(setReorderLevel, initialState);
  return <form action={action} className="form-grid animals-form animals-inline">
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="projectId" value={projectId} />
    <input type="hidden" name="itemId" value={itemId} />
    <label><span>حد إعادة الطلب</span><input name="reorderLevel" inputMode="decimal" defaultValue={formatQuantity(current)} /></label>
    <Submit state={state} pending={pending} label="احفظ الحد" />
  </form>;
}

export function AdjustForm({ commandNonce, itemId, unitLabel, ...context }: Context & Readonly<{
  itemId: string; unitLabel: string;
}>) {
  const [state, action, pending] = useActionState(recordAdjustment, initialState);
  const key = useCommandIdempotencyKey(`ls31-adjust-${itemId.slice(0, 8)}`, state, commandNonce);
  return <form action={action} className="form-grid animals-form animals-inline">
    <Hidden {...context} idempotencyKey={key} />
    <input type="hidden" name="itemId" value={itemId} />
    <label><span>الكمية اللي تنقص من الرصيد ({unitLabel})</span><input name="quantity" inputMode="decimal" required /></label>
    <label><span>السبب <span className="muted">(تالف، منتهي، عجز جرد)</span></span><input name="note" required minLength={2} maxLength={500} autoComplete="off" /></label>
    <Submit state={state} pending={pending} label="سجّل التسوية" />
    <p className="muted full">التسوية بتنقص الرصيد من غير ما تتحمّل على أي رأس. للتصحيح مفيش تعديل، بنسجّل حركة جديدة.</p>
  </form>;
}

/** The quick issue screen: pick what, pick where, type the amount, one big button. */
export function QuickIssueForm({ commandNonce, items, cohorts, animals, defaultItemId, ...context }: Context & Readonly<{
  items: readonly ItemOption[]; cohorts: readonly CohortOption[]; animals: readonly AnimalOption[]; defaultItemId?: string;
}>) {
  const [state, action, pending] = useActionState(recordIssue, initialState);
  const key = useCommandIdempotencyKey('ls31-issue', state, commandNonce);
  const [cohortId, setCohortId] = useState(cohorts[0]?.id ?? '');
  if (items.length === 0) return <p className="muted">مفيش أصناف في المخزون. ضيف صنف الأول من شاشة المخزون.</p>;
  if (cohorts.length === 0) return <p className="muted">مفيش دفعة نشطة فيها رؤوس عشان تصرف عليها.</p>;
  const cohortAnimals = animals.filter((animal) => animal.cohortId === cohortId);
  return <form action={action} className="form-grid animals-form">
    <Hidden {...context} idempotencyKey={key} />
    <label className="full"><span>الصنف</span>
      <select name="itemId" required defaultValue={defaultItemId ?? items[0]?.id}>
        {items.map((item) => <option key={item.id} value={item.id}>
          {item.name} · باقي {formatQuantity(item.balance)} {INVENTORY_UNIT_LABEL[item.unit]}
        </option>)}
      </select></label>
    <label><span>الدفعة</span>
      <select name="cohortId" required value={cohortId} onChange={(event) => setCohortId(event.target.value)}>
        {cohorts.map((c) => <option key={c.id} value={c.id}>
          {c.reference} · {SPECIES_LABEL[c.species] ?? c.species} · {c.heads} رأس
        </option>)}
      </select></label>
    <label><span>رأس بعينه <span className="muted">(اختياري، وإلا يتحمّل على الدفعة)</span></span>
      <select name="animalId" key={cohortId} defaultValue="">
        <option value="">كل الدفعة</option>
        {cohortAnimals.map((animal) => <option key={animal.id} value={animal.id}>{animal.number}</option>)}
      </select></label>
    <label className="full"><span>الكمية المصروفة</span><input name="quantity" inputMode="decimal" required autoFocus /></label>
    <label className="full"><span>ملاحظة <span className="muted">(اختياري)</span></span><input name="note" maxLength={500} autoComplete="off" /></label>
    <Submit state={state} pending={pending} label="اصرف" />
    <p className="muted full">مينفعش تصرف أكتر من الرصيد. السعر بيتحسب من متوسط سعر الشراء وقت الصرف، وبيظهر في تكلفة الرأس.</p>
  </form>;
}
