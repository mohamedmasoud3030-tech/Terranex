'use client';

import { useActionState, useEffect, useId, useRef, useState } from 'react';
import { recordPilotExpense, recordPilotWeight, type PilotRecordState } from './_record-actions';

const EMPTY: PilotRecordState = {};

const CATEGORIES = [
  { value: 'FEED', label: 'أكل' },
  { value: 'HEALTH', label: 'دوا' },
  { value: 'LABOR', label: 'عمالة' },
  { value: 'TRANSPORT', label: 'نقل' },
  { value: 'OTHER', label: 'تاني' },
] as const;

type Mode = 'expense' | 'feed' | 'weight';

/**
 * One sheet over the home screen with three entries: an expense, feed, and a
 * head weight. Feed is the expense command with the feed category fixed, so
 * both land in the same money figures. It closes by tapping outside it.
 */
export function RecordSheet({
  projectId,
  cohortId,
}: Readonly<{ projectId: string; cohortId: string }>) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('expense');
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const keyBase = useId();
  const [expenseKey, setExpenseKey] = useState(() => `${keyBase}-${Date.now()}`);
  const [expenseState, expenseAction, expensePending] = useActionState(recordPilotExpense, EMPTY);
  const [weightState, weightAction, weightPending] = useActionState(recordPilotWeight, EMPTY);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (expenseState.ok) setExpenseKey(`${keyBase}-${Date.now()}`);
  }, [expenseState.ok, keyBase]);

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

            <div className="pilot-sheet-tabs">
              <button
                type="button"
                className={mode === 'expense' ? 'pilot-sheet-tab on' : 'pilot-sheet-tab'}
                onClick={() => setMode('expense')}
              >
                مصروف
              </button>
              <button
                type="button"
                className={mode === 'feed' ? 'pilot-sheet-tab on' : 'pilot-sheet-tab'}
                onClick={() => setMode('feed')}
              >
                أكل
              </button>
              <button
                type="button"
                className={mode === 'weight' ? 'pilot-sheet-tab on' : 'pilot-sheet-tab'}
                onClick={() => setMode('weight')}
              >
                وزن
              </button>
            </div>

            {mode === 'weight' ? (
              <form action={weightAction} className="pilot-sheet-form">
                <input type="hidden" name="projectId" value={projectId} />
                <input type="hidden" name="cohortId" value={cohortId} />
                <input className="pilot-input" name="headNumber" placeholder="رقم الرأس" dir="ltr" inputMode="numeric" />
                <input className="pilot-input" name="weightKg" placeholder="الوزن بالكيلو" dir="ltr" inputMode="decimal" />
                <button type="submit" className="pilot-record" disabled={weightPending}>
                  {weightPending ? 'بيسجل…' : 'سجّل الوزن'}
                </button>
                {weightState.error ? <p className="pilot-error">{weightState.error}</p> : null}
                {weightState.ok ? <p className="pilot-ok">{weightState.ok}</p> : null}
              </form>
            ) : (
              <form action={expenseAction} className="pilot-sheet-form">
                <input type="hidden" name="projectId" value={projectId} />
                <input type="hidden" name="cohortId" value={cohortId} />
                <input type="hidden" name="idempotencyKey" value={expenseKey} />
                <input
                  className="pilot-input"
                  name="amount"
                  placeholder="المبلغ بالجنيه"
                  dir="ltr"
                  inputMode="decimal"
                />
                <input className="pilot-input" name="memo" placeholder="البيان — مثال: علف شهر ديسمبر" />
                {mode === 'feed' ? (
                  <input type="hidden" name="category" value="FEED" />
                ) : (
                  <div className="pilot-sheet-chips">
                    {CATEGORIES.map((item, index) => (
                      <label key={item.value} className="pilot-chip">
                        <input
                          type="radio"
                          name="category"
                          value={item.value}
                          defaultChecked={index === 0}
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>
                )}
                <button type="submit" className="pilot-record" disabled={expensePending}>
                  {expensePending ? 'بيسجل…' : mode === 'feed' ? 'سجّل الأكل' : 'سجّل المصروف'}
                </button>
                {expenseState.error ? <p className="pilot-error">{expenseState.error}</p> : null}
                {expenseState.ok ? <p className="pilot-ok">{expenseState.ok}</p> : null}
              </form>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
