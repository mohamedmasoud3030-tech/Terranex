import Link from 'next/link';
import { formatMinorUnits } from '@/shared/money';
import { loadPilotBatch } from './_data';
import { pilotHomeNumbers } from './figures';
import { RecordSheet } from './_record-sheet';

export const dynamic = 'force-dynamic';

export default async function PilotHomePage() {
  const loaded = await loadPilotBatch();
  if (!loaded) {
    return (
      <>
        <h1 className="pilot-title">مفيش دفعة مفتوحة</h1>
        <p className="pilot-note">لسه مفيش دفعة مسجلة على المشروع.</p>
      </>
    );
  }
  const { batch } = loaded;
  const home = pilotHomeNumbers(batch);
  return (
    <>
      <h1 className="pilot-title">الدفعة الحالية</h1>
      <p className="pilot-ref">{batch.cohort_reference}</p>
      <div className="pilot-numbers">
        <div className="pilot-number">
          <b>{home.heads}</b>
          <span>رأس</span>
        </div>
        <div className="pilot-number">
          <b>{formatMinorUnits(home.expensesMinor, batch.currency)}</b>
          <span>مصروف</span>
        </div>
        <div className="pilot-number">
          <b>{formatMinorUnits(home.cashLeftMinor, batch.currency)}</b>
          <span>فاضل</span>
        </div>
      </div>
      <RecordSheet projectId={loaded.project.id} cohortId={batch.cohort_id} />
      <nav className="pilot-links" aria-label="الاختصارات">
        <Link className="pilot-link" href="/pilot/batch">
          الدفعة
        </Link>
        <Link className="pilot-link" href="/pilot/head">
          الرأس
        </Link>
        <Link className="pilot-link" href="/pilot/money">
          الفلوس
        </Link>
        <Link className="pilot-link" href="/pilot/summary">
          الملخص
        </Link>
      </nav>
    </>
  );
}
