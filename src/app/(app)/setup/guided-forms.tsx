'use client';
import { useActionState, useState } from 'react';
import Link from 'next/link';
import {
  createGuidedBatch,
  createGuidedSale,
  startGuidedFarm,
  type GuidedState,
} from '@/features/livestock/guided-actions';
import {
  GUIDED_PAYMENT_LABEL,
  GUIDED_SPECIES,
  GUIDED_SPECIES_LABEL,
} from '@/features/livestock/guided-setup';

const initial: GuidedState = { error: undefined, successCount: 0 };

function Result({ state, pending, label }: Readonly<{ state: GuidedState; pending: boolean; label: string }>) {
  return (
    <>
      {state.error ? <p className="error" role="alert">{state.error}</p> : null}
      <button type="submit" disabled={pending}>{pending ? 'جارٍ الحفظ…' : label}</button>
    </>
  );
}

export function FarmStep({ nonce }: Readonly<{ nonce: string }>) {
  const [state, action, pending] = useActionState(startGuidedFarm, initial);
  return (
    <form action={action} className="stack">
      <input type="hidden" name="nonce" value={nonce} />
      <input type="hidden" name="organizationId" value={state.organizationId ?? ''} />
      <input type="hidden" name="projectId" value={state.projectId ?? ''} />
      <label>
        اسم مزرعتك
        <input name="farmName" required minLength={2} maxLength={120} placeholder="مثال: مزرعة الواحة" autoComplete="off" />
      </label>
      <p className="muted">بس كده. العنبر الرئيسي والخزينة بنجهزهم لك تلقائيًا.</p>
      <Result state={state} pending={pending} label="كمّل" />
    </form>
  );
}

export function BatchStep(props: Readonly<{ nonce: string; organizationId: string; projectId: string }>) {
  const [state, action, pending] = useActionState(createGuidedBatch, initial);
  return (
    <form action={action} className="stack">
      <input type="hidden" name="nonce" value={props.nonce} />
      <input type="hidden" name="organizationId" value={props.organizationId} />
      <input type="hidden" name="projectId" value={props.projectId} />
      <fieldset className="stack">
        <legend>نوع الحيوان</legend>
        <div className="form-grid">
          {GUIDED_SPECIES.map((value, index) => (
            <label key={value}>
              <input type="radio" name="species" value={value} defaultChecked={index === 0} required />
              <span className="ms-2">{GUIDED_SPECIES_LABEL[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        عدد الرؤوس
        <input name="headcount" inputMode="numeric" pattern="[1-9][0-9]*" required placeholder="مثال: 40" />
      </label>
      <label>
        تاريخ الدخول <span className="muted">(اختياري، النهاردة لو سبته فاضي)</span>
        <input name="originDate" type="date" />
      </label>
      <Result state={state} pending={pending} label="سجّل الدفعة" />
    </form>
  );
}

export function SaleStep(props: Readonly<{
  nonce: string;
  organizationId: string;
  projectId: string;
  cohortId: string;
  headcount: number | null;
}>) {
  const [state, action, pending] = useActionState(createGuidedSale, initial);
  const [mode, setMode] = useState<keyof typeof GUIDED_PAYMENT_LABEL>('CASH');
  if ((state.successCount ?? 0) > 0) {
    return (
      <div className="stack" role="status">
        <h2>تم تسجيل أول بيع ✓</h2>
        <p className="muted">الأرقام ظاهرة دلوقتي في الصفحة الرئيسية.</p>
        <Link className="button" href="/">افتح الصفحة الرئيسية</Link>
      </div>
    );
  }
  return (
    <form action={action} className="stack">
      <input type="hidden" name="nonce" value={props.nonce} />
      <input type="hidden" name="organizationId" value={props.organizationId} />
      <input type="hidden" name="projectId" value={props.projectId} />
      <input type="hidden" name="cohortId" value={props.cohortId} />
      <label>
        اسم المشتري
        <input name="buyerName" required minLength={2} maxLength={160} autoComplete="off" />
      </label>
      <label>
        عدد الرؤوس المباعة{props.headcount ? <span className="muted"> (عندك {props.headcount})</span> : null}
        <input name="quantity" inputMode="numeric" pattern="[1-9][0-9]*" required />
      </label>
      <label>
        سعر الرأس (جنيه)
        <input name="unitPrice" inputMode="decimal" required />
      </label>
      <label>
        الوزن الكلي للرؤوس المباعة (كجم)
        <input name="totalWeightKg" inputMode="decimal" required />
      </label>
      <label>
        استلمت الفلوس؟
        <select name="paymentMode" value={mode} onChange={(event) => setMode(event.target.value as keyof typeof GUIDED_PAYMENT_LABEL)}>
          {(Object.keys(GUIDED_PAYMENT_LABEL) as Array<keyof typeof GUIDED_PAYMENT_LABEL>).map((value) => (
            <option key={value} value={value}>{GUIDED_PAYMENT_LABEL[value]}</option>
          ))}
        </select>
      </label>
      {mode === 'PARTIAL' ? (
        <label>
          المبلغ اللي استلمته دلوقتي (جنيه)
          <input name="collectedAmount" inputMode="decimal" required />
        </label>
      ) : null}
      <label>
        تاريخ البيع <span className="muted">(اختياري، النهاردة لو سبته فاضي)</span>
        <input name="saleDate" type="date" />
      </label>
      <Result state={state} pending={pending} label="سجّل البيع" />
    </form>
  );
}
