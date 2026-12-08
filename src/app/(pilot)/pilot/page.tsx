import Link from 'next/link';
import { formatMinorUnits } from '@/shared/money';
import { getCohortHeads } from '@/features/livestock/batch-money-queries';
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
  const heads = await getCohortHeads(loaded.project.id, batch.cohort_id);
  // Day one is one job: put the owner's own head numbers in. Until they are in,
  // the screen says so and points there instead of offering a generic record.
  const needsNumbers = heads.length === 0 && batch.live_heads > 0;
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
          <span>فاضل من الشركاء</span>
        </div>
      </div>
      {needsNumbers ? (
        <Link className="pilot-start" href="/pilot/head">
          ابدأ هنا: سجّل أرقام رؤوسك ({batch.live_heads} رأس)
        </Link>
      ) : null}
      <RecordSheet projectId={loaded.project.id} cohortId={batch.cohort_id} />
      <nav className="pilot-links" aria-label="الاختصارات">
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
