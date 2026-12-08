'use client';

import { useActionState } from 'react';
import type { ActionState } from '@/features/auth/actions';
import { assignPen, createPen } from '@/features/livestock/pens-actions';
import type { PenHeadOption, PenRow } from '@/features/livestock/pens-queries';

const initialState: ActionState = {};

function Submit({ state, pending, label }: Readonly<{ state: ActionState; pending: boolean; label: string }>) {
  return <div className="full stack">
    {state.error ? <p className="error" role="alert">{state.error}</p> : null}
    {!state.error && (state.successCount ?? 0) > 0 ? <output className="status">تم الحفظ.</output> : null}
    <button type="submit" className="animals-big-button" disabled={pending}>
      {pending ? 'جارٍ الحفظ…' : label}
    </button>
  </div>;
}

export function PenForm({ organizationId, projectId }: Readonly<{
  organizationId: string; projectId: string;
}>) {
  const [state, action, pending] = useActionState(createPen, initialState);
  return <form action={action} className="card form-grid">
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="projectId" value={projectId} />
    <label>اسم الحظيرة
      <input name="name" required maxLength={60} placeholder="حظيرة ١" />
    </label>
    <label>تكفي كام رأس
      <input name="capacityHeads" inputMode="numeric" placeholder="اختياري" />
    </label>
    <label>ملاحظة
      <input name="note" maxLength={500} placeholder="اختياري" />
    </label>
    <Submit state={state} pending={pending} label="أضف الحظيرة" />
  </form>;
}

export function PenAssignForm({ organizationId, projectId, pens, heads, today }: Readonly<{
  organizationId: string; projectId: string; pens: readonly PenRow[]; heads: readonly PenHeadOption[]; today: string;
}>) {
  const [state, action, pending] = useActionState(assignPen, initialState);
  return <form action={action} className="card form-grid">
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="projectId" value={projectId} />
    <label>الرأس
      <select name="animalId" required>
        {heads.map((head) => <option key={head.animal_id} value={head.animal_id}>
          {head.owner_number} · {head.cohort_reference}
        </option>)}
      </select>
    </label>
    <label>الحظيرة
      <select name="penId">
        <option value="">من غير حظيرة</option>
        {pens.map((pen) => <option key={pen.pen_id} value={pen.pen_id}>{pen.name}</option>)}
      </select>
    </label>
    <label>من تاريخ
      <input name="since" type="date" defaultValue={today} />
    </label>
    <Submit state={state} pending={pending} label="انقل الرأس" />
  </form>;
}
