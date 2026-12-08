import Link from 'next/link';
import { loadPilotBatch } from '../_data';
import { pilotBatchState } from '../figures';

export const dynamic = 'force-dynamic';

export default async function PilotBatchPage() {
  const loaded = await loadPilotBatch();
  if (!loaded) {
    return (
      <>
        <h1 className="pilot-title">الدفعة</h1>
        <p className="pilot-note">مفيش دفعة مسجلة.</p>
        <Link className="pilot-back" href="/pilot">
          رجوع
        </Link>
      </>
    );
  }
  const { batch } = loaded;
  const state = pilotBatchState(batch);
  return (
    <>
      <h1 className="pilot-title">الدفعة</h1>
      <p className="pilot-ref">{batch.cohort_reference}</p>
      <div className="pilot-numbers">
        <div className="pilot-number">
          <b>{state.soldHeads}</b>
          <span>اتباع</span>
        </div>
        <div className="pilot-number">
          <b>{state.closed ? 'مقفولة' : 'شغالة'}</b>
          <span>الحالة</span>
        </div>
      </div>
      <p className="pilot-note">أرقام الرؤوس وعددها في شاشة «الرأس».</p>
      <Link className="pilot-back" href="/pilot">
        رجوع
      </Link>
    </>
  );
}
