import Link from 'next/link';
import { formatMinorUnits } from '@/shared/money';
import { loadPilotBatch } from '../_data';

export const dynamic = 'force-dynamic';

export default async function PilotMoneyPage() {
  const loaded = await loadPilotBatch();
  if (!loaded) {
    return (
      <>
        <h1 className="pilot-title">الفلوس</h1>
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
      <h1 className="pilot-title">الفلوس</h1>
      <div className="pilot-numbers">
        <div className="pilot-number">
          <b>{formatMinorUnits(batch.money_in_minor_units, batch.currency)}</b>
          <span>دخل من الشركاء</span>
        </div>
        <div className="pilot-number">
          <b>{formatMinorUnits(batch.revenue_collected_minor_units, batch.currency)}</b>
          <span>إيراد اتحصل</span>
        </div>
        <div className="pilot-number">
          <b>{formatMinorUnits(batch.result_minor_units, batch.currency)}</b>
          <span>النتيجة</span>
        </div>
      </div>
      <p className="pilot-note">نصيب الشركة ٢٠٪ بيتحدد بعد إقفال الدفعة. الأرقام فوق من اللي اتسجل فعلاً.</p>
      <Link className="pilot-back" href="/pilot">
        رجوع
      </Link>
    </>
  );
}
