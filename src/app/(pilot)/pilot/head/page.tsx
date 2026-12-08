import Link from 'next/link';
import { getCohortHeads } from '@/features/livestock/batch-money-queries';
import { loadPilotBatch } from '../_data';

export const dynamic = 'force-dynamic';

export default async function PilotHeadPage() {
  const loaded = await loadPilotBatch();
  if (!loaded) {
    return (
      <>
        <h1 className="pilot-title">الرأس</h1>
        <p className="pilot-note">مفيش دفعة مسجلة.</p>
        <Link className="pilot-back" href="/pilot">
          رجوع
        </Link>
      </>
    );
  }
  const { project, batch } = loaded;
  const heads = await getCohortHeads(project.id, batch.cohort_id);
  return (
    <>
      <h1 className="pilot-title">الرأس</h1>
      {heads.length === 0 ? (
        <p className="pilot-note">
          الدفعة فيها {batch.live_heads} رأس كرقم واحد، ومفيش رأس له رقم لوحده لسه. أول ما تتسجل أرقام الرؤوس، كل رأس
          هيبقى له ملف هنا.
        </p>
      ) : (
        <ul className="pilot-list">
          {heads.slice(0, 100).map((head) => (
            <li key={head.animal_id}>
              <span>رقم {head.owner_number ?? '—'}</span>
              <span>{head.current_weight_kg ? `${head.current_weight_kg} كجم` : 'من غير وزن'}</span>
            </li>
          ))}
        </ul>
      )}
      <Link className="pilot-back" href="/pilot">
        رجوع
      </Link>
    </>
  );
}
