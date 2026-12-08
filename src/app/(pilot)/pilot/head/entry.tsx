'use client';

import { useActionState } from 'react';
import { addHeadNumbers, type HeadNumbersState } from './actions';

const EMPTY: HeadNumbersState = {};

/**
 * The owner's numbers as he writes them: a pasted list or one at a time.
 * Nothing here numbers anything; each line becomes one head with exactly that
 * number, and a number already on the batch is skipped instead of duplicated.
 */
export function HeadNumbersEntry({
  projectId,
  cohortId,
}: Readonly<{ projectId: string; cohortId: string }>) {
  const [state, formAction, pending] = useActionState(addHeadNumbers, EMPTY);
  return (
    <div className="pilot-entry">
      <form action={formAction} className="pilot-entry-form">
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="cohortId" value={cohortId} />
        <label className="pilot-label" htmlFor="pilot-numbers">
          أرقام الرؤوس — رقم في كل سطر (أو رقم واحد بس)
        </label>
        <textarea
          id="pilot-numbers"
          name="numbers"
          className="pilot-textarea"
          rows={6}
          placeholder={'مثال:\n1234\n1235'}
          dir="ltr"
        />
        <button type="submit" className="pilot-record" disabled={pending}>
          {pending ? 'بيسجل…' : 'أضف الأرقام'}
        </button>
      </form>
      {state.error ? <p className="pilot-error">{state.error}</p> : null}
      {typeof state.created === 'number' && !state.error ? (
        <p className="pilot-ok">
          اتسجل {state.created} رأس
          {state.existing ? ` · ${state.existing} كانوا متسجلين قبل كده` : ''}
          {state.invalid ? ` · ${state.invalid} رقم مش صالح` : ''}
        </p>
      ) : null}
    </div>
  );
}
