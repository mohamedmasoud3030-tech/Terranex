'use client';

import type { ActionState } from '@/features/auth/actions';

/**
 * The two pieces every livestock command form shares: the hidden context fields
 * and the submit row that reports the outcome. Kept in one place so a new form
 * does not copy them again.
 */
export function Hidden({ organizationId, projectId, idempotencyKey }: Readonly<{
  organizationId: string; projectId: string; idempotencyKey?: string;
}>) {
  return <>
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="projectId" value={projectId} />
    {idempotencyKey ? <input type="hidden" name="idempotencyKey" value={idempotencyKey} /> : null}
  </>;
}

export function Submit({ state, pending, label }: Readonly<{
  state: ActionState; pending: boolean; label: string;
}>) {
  return <div className="full stack">
    {state.error ? <p className="error" role="alert">{state.error}</p> : null}
    {!state.error && (state.successCount ?? 0) > 0 ? <output className="status">تم الحفظ.</output> : null}
    <button type="submit" className="animals-big-button" disabled={pending}>
      {pending ? 'جارٍ الحفظ…' : label}
    </button>
  </div>;
}
