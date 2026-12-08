import Link from 'next/link';
import { daysBetween } from '@/features/livestock/batch-finance';
import { getCohortHeads } from '@/features/livestock/batch-money-queries';
import { getHeadCycleTargetWeightKg } from '@/features/livestock/head-cycle-queries';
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
  const [heads, targetWeightKg] = await Promise.all([
    getCohortHeads(project.id, batch.cohort_id),
    getHeadCycleTargetWeightKg(project.id),
  ]);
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
    targetWeightKg !== null,
  );
  const avgWeight = summary.avgWeightKg === null
    ? 'مش كفاية بيانات'
    : `${summary.avgWeightKg} كجم`;
  const avgWeightHint = summary.weighedHeads === 0
    ? 'مفيش وزن مسجل لسه'
    : `متوسط ${summary.weighedHeads} رأس متوزّن`;
  const expectedSale = summary.needsTarget
    ? 'حدد وزن الهدف'
    : summary.expectedSaleDate !== null
      ? summary.expectedSaleDate
      : summary.reachedTarget ? 'وصلت الوزن المستهدف' : 'مش كفاية بيانات';
  const expectedSaleHint = summary.needsTarget
    ? 'مفيش وزن هدف متسجل للمشروع، فمفيش تاريخ بيع بيتحسب'
    : summary.expectedSaleDate !== null
      ? `تقديري — بزيادة ${summary.adgKgPerHead} كجم في اليوم`
      : summary.reachedTarget
        ? 'الوزن الحالي وصل الوزن المستهدف'
        : 'محتاج أوزان كفاية';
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
        {summary.avgWeightKg !== null ? (
          <li>
            <span>متوسط الوزن</span>
            <span>{avgWeight}</span>
          </li>
        ) : null}
        {summary.expectedSaleDate !== null ? (
          <li>
            <span>البيع المتوقع</span>
            <span>{expectedSale}</span>
          </li>
        ) : null}
      </ul>
      {summary.avgWeightKg !== null ? <p className="pilot-note">{avgWeightHint}</p> : null}
      {summary.expectedSaleDate !== null ? <p className="pilot-note">{expectedSaleHint}</p> : null}
      <Link className="pilot-back" href="/pilot">
        رجوع
      </Link>
    </>
  );
}
