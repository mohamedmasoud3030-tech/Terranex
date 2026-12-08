import Link from 'next/link';
import { loadPilotBatch } from '../_data';

export const dynamic = 'force-dynamic';

export default async function PilotSummaryPage() {
  const loaded = await loadPilotBatch();
  if (!loaded) {
    return (
      <>
        <h1 className="pilot-title">الملخص</h1>
        <p className="pilot-note">مفيش دفعة مسجلة.</p>
        <Link className="pilot-back" href="/pilot">
          رجوع
        </Link>
      </>
    );
  }
  const { project, batch } = loaded;
  return (
    <>
      <h1 className="pilot-title">الملخص</h1>
      <ul className="pilot-list">
        <li>
          <span>المشروع</span>
          <span>{project.name}</span>
        </li>
        <li>
          <span>الدفعة</span>
          <span>{batch.cohort_reference}</span>
        </li>
        <li>
          <span>الرؤوس</span>
          <span>{batch.live_heads}</span>
        </li>
        <li>
          <span>بداية الدفعة</span>
          <span>{batch.opened_on ?? '—'}</span>
        </li>
      </ul>
      <Link className="pilot-back" href="/pilot">
        رجوع
      </Link>
    </>
  );
}
