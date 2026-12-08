import Link from 'next/link';
import { formatMinorUnits } from '@/shared/money';
import { loadPilotBatch } from '../_data';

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
  return (
    <>
      <h1 className="pilot-title">الدفعة</h1>
      <p className="pilot-ref">{batch.cohort_reference}</p>
      <div className="pilot-numbers">
        <div className="pilot-number">
          <b>{batch.live_heads}</b>
          <span>رأس</span>
        </div>
        <div className="pilot-number">
          <b>{batch.sold_heads}</b>
          <span>اتباع</span>
        </div>
        <div className="pilot-number">
          <b>{formatMinorUnits(batch.expenses_minor_units, batch.currency)}</b>
          <span>مصروف</span>
        </div>
      </div>
      <p className="pilot-note">
        الرؤوس مسجلة كرقم واحد للدفعة. أرقام الرؤوس هتتسجل بأرقامك انت، كل رقم زي ما هو مكتوب عندك.
      </p>
      <Link className="pilot-back" href="/pilot">
        رجوع
      </Link>
    </>
  );
}
