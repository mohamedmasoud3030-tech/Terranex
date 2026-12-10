'use client';

import { useActionState, useState } from 'react';
import type { ActionState } from '@/features/auth/actions';
import { assignPen, createPen, movePens } from '@/features/livestock/pens-actions';
import {
  PEN_REASON_LABEL,
  penReasonsForTarget,
  type PenMoveReason,
} from '@/features/livestock/pens';
import { useCommandIdempotencyKey } from '@/features/livestock/use-command-idempotency-key';
import { Submit } from './form-bits';
import type { PenHeadOption, PenRow } from '@/features/livestock/pens-queries';

const initialState: ActionState = {};

export function PenForm({ organizationId, projectId }: Readonly<{
  organizationId: string; projectId: string;
}>) {
  const [state, action, pending] = useActionState(createPen, initialState);
  return <form action={action} className="card form-grid">
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="projectId" value={projectId} />
    <label>اسم الحظيرة{' '}<input name="name" required maxLength={60} placeholder="حظيرة ١" /></label>
    <label>تكفي كام رأس{' '}<input name="capacityHeads" inputMode="numeric" placeholder="اختياري" /></label>
    <label>ملاحظة{' '}<input name="note" maxLength={500} placeholder="اختياري" /></label>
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
    <label>الرأس{' '}<select name="animalId" required>
        {heads.map((head) => <option key={head.animal_id} value={head.animal_id}>
          {head.owner_number} · {head.cohort_reference}
        </option>)}
      </select>
    </label>
    <label>الحظيرة{' '}<select name="penId">
        <option value="">من غير حظيرة</option>
        {pens.map((pen) => <option key={pen.pen_id} value={pen.pen_id}>{pen.name}</option>)}
      </select>
    </label>
    <label>من تاريخ{' '}<input name="since" type="date" defaultValue={today} /></label>
    <Submit state={state} pending={pending} label="انقل الرأس" />
  </form>;
}

/**
 * One barn, one move, a list of numbers: the way a farm actually records it.
 * 97 heads enter الخلفان in one step, and each one gets its own line in that
 * barn's archive. Choosing no barn means the heads leave the barn they stand
 * in, which is why the reason list changes with the choice.
 */
export function PenMoveForm({ organizationId, projectId, pens, today, commandNonce }: Readonly<{
  organizationId: string; projectId: string; pens: readonly PenRow[];
  today: string; commandNonce: string;
}>) {
  const [state, action, pending] = useActionState(movePens, initialState);
  const key = useCommandIdempotencyKey('pen-move', state, commandNonce);
  const [hasTarget, setHasTarget] = useState(true);
  const reasons = penReasonsForTarget(hasTarget);
  const [reason, setReason] = useState<PenMoveReason>(reasons[0]);
  const chosenReason = reasons.includes(reason) ? reason : reasons[0];
  return <form action={action} className="card form-grid">
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="projectId" value={projectId} />
    <input type="hidden" name="idempotencyKey" value={key} />
    <label className="full">أرقام الرؤوس{' '}
      <textarea name="animalNumbers" rows={3} required
        placeholder="رقم في كل سطر، أو مفصولين بفاصلة. الأرقام زي ما هي مكتوبة على الرأس." />
    </label>
    <label>العنبر{' '}<select name="penId" defaultValue={pens[0]?.pen_id ?? ''}
        onChange={(event) => setHasTarget(event.target.value !== '')}>
        {pens.map((pen) => <option key={pen.pen_id} value={pen.pen_id}>{pen.name}</option>)}
        <option value="">بره العنابر (خروج)</option>
      </select>
    </label>
    <label>السبب{' '}<select name="reason" value={chosenReason}
        onChange={(event) => setReason(event.target.value as PenMoveReason)}>
        {reasons.map((value) => <option key={value} value={value}>{PEN_REASON_LABEL[value]}</option>)}
      </select>
    </label>
    <label>التاريخ{' '}<input name="occurredOn" type="date" defaultValue={today} max={today} /></label>
    <label>ملاحظة{' '}<input name="note" maxLength={500} placeholder="اختياري" /></label>
    <Submit state={state} pending={pending} label="سجّل الحركة" />
  </form>;
}
