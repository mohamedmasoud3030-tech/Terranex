'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { recordPilotWeight, type PilotRecordState } from './_record-actions';

const EMPTY: PilotRecordState = {};

/**
 * One sheet over the home screen: it closes when you tap outside it, and the
 * screen underneath never changes. Every entry uses the app's own command.
 */
export function RecordSheet({
  projectId,
  cohortId,
}: Readonly<{ projectId: string; cohortId: string }>) {
  const [open, setOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [state, formAction, pending] = useActionState(recordPilotWeight, EMPTY);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button type="button" className="pilot-record" onClick={() => setOpen(true)}>
        سجّل
      </button>
      {open ? (
        <div
          className="pilot-sheet-backdrop"
          role="presentation"
          onClick={(event) => {
            if (!sheetRef.current?.contains(event.target as Node)) setOpen(false);
          }}
        >
          <div className="pilot-sheet" ref={sheetRef} role="dialog" aria-modal="true" aria-label="تسجيل">
            <div className="pilot-sheet-head">
              <h2 className="pilot-sheet-title">تسجيل</h2>
              <button type="button" className="pilot-sheet-close" onClick={() => setOpen(false)}>
                إغلاق
              </button>
            </div>
            <form action={formAction} className="pilot-sheet-form">
              <input type="hidden" name="projectId" value={projectId} />
              <input type="hidden" name="cohortId" value={cohortId} />
              <p className="pilot-sheet-label">وزن</p>
              <input className="pilot-input" name="headNumber" placeholder="رقم الرأس" dir="ltr" inputMode="numeric" />
              <input className="pilot-input" name="weightKg" placeholder="الوزن بالكيلو" dir="ltr" inputMode="decimal" />
              <button type="submit" className="pilot-record" disabled={pending}>
                {pending ? 'بيسجل…' : 'سجّل الوزن'}
              </button>
            </form>
            {state.error ? <p className="pilot-error">{state.error}</p> : null}
            {state.ok ? <p className="pilot-ok">{state.ok}</p> : null}
            <p className="pilot-sheet-note">المصروف والعلف لسه مش متوصلين بأمر تسجيل على الدفعة.</p>
          </div>
        </div>
      ) : null}
    </>
  );
}
