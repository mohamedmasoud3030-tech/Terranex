import Link from 'next/link';
import { daysBetween } from '@/features/livestock/batch-finance';
import { getCohortHeads } from '@/features/livestock/batch-money-queries';
import { guidedToday } from '@/features/livestock/guided-setup';
import { loadPilotBatch } from '../_data';
import { pilotSummaryFigures } from '../figures';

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
  const heads = await getCohortHeads(project.id, batch.cohort_id);
  const summary = pilotSummaryFigures(
    heads.map((head) => ({
      currentWeightKg: head.current_weight_kg === null ? null : Number(head.current_weight_kg),
      entryWeightKg: head.purchase_weight_kg !== null
        ? Number(head.purchase_weight_kg)
        : head.arrival_weight_kg !== null ? Number(head.arrival_weight_kg) : null,
      targetWeightKg: head.target_weight_kg === null ? null : Number(head.target_weight_kg),
      daysOnFeed: head.purchased_on && head.last_weighed_on
        ? daysBetween(head.purchased_on, head.last_weighed_on)
        : null,
      readiness: head.readiness ?? 'GROWING',
    })),
    guidedToday(),
  );
  const avgWeight = summary.avgWeightKg === null
    ? 'مش كفاية بيانات'
    : `${summary.avgWeightKg} كجم`;
  const avgWeightHint = summary.weighedHeads === 0
    ? 'مفيش وزن مسجل لسه'
    : `متوسط ${summary.weighedHeads} رأس متوزّن`;
  const expectedSale = summary.expectedSaleDate !== null
    ? summary.expectedSaleDate
    : summary.reachedTarget ? 'وصلت الوزن المستهدف' : 'مش كفاية بيانات';
  const expectedSaleHint = summary.expectedSaleDate !== null
    ? `تقديري — بزيادة ${summary.adgKgPerHead} كجم في اليوم`
    : summary.reachedTarget
      ? 'الوزن الحالي وصل الوزن المستهدف'
      : 'محتاج أوزان كفاية ووزن مستهدف';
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
          <span>بداية الدفعة</span>
          <span>{batch.opened_on ?? '—'}</span>
        </li>
        <li>
          <span>متوسط الوزن</span>
          <span>{avgWeight}</span>
        </li>
        <li>
          <span>البيع المتوقع</span>
          <span>{expectedSale}</span>
        </li>
      </ul>
      <p className="pilot-note">{avgWeightHint}</p>
      <p className="pilot-note">{expectedSaleHint}</p>
      <Link className="pilot-back" href="/pilot">
        رجوع
      </Link>
    </>
  );
}
