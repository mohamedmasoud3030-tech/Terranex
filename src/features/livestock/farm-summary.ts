/**
 * The three things the owner asks about his heads: how many, how heavy, and
 * when they leave.
 *
 * Nothing here is measured twice. The average weight is the average of the
 * weights actually recorded on the heads; when too few heads have a weight the
 * answer is «مش كفاية بيانات» rather than an average built from two animals. The
 * sale date is projected from the recorded daily gain and the target weight the
 * cycle already carries, and it is always an estimate — it is a projection, not
 * a fact, and the screen must say so.
 */

/** Fewer weighed heads than this and an average would be a guess, not a number. */
export const MIN_WEIGHED_HEADS = 3;

export type SummaryHead = Readonly<{
  currentWeightKg: number | null;
  entryWeightKg: number | null;
  targetWeightKg: number | null;
  daysOnFeed: number | null;
  readiness: string;
}>;

export type FarmSummary = Readonly<{
  headsCount: number;
  weighedCount: number;
  /** Average of the recorded current weights, or null when the sample is too thin. */
  avgWeightKg: number | null;
  targetWeightKg: number | null;
  adgKgPerHead: number | null;
  remainingDays: number | null;
  /** ISO date (yyyy-mm-dd) the heads are projected to reach the target weight. */
  expectedSaleDate: string | null;
  /** True whenever a date is shown: a projection is never a fact. */
  expectedSaleEstimated: boolean;
}>;

const round1 = (value: number) => Math.round(value * 10) / 10;
const usable = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

export function farmSummary(heads: readonly SummaryHead[], today: string): FarmSummary {
  const live = heads.filter((head) => head.readiness !== 'EXITED');
  const weighed = live.filter((head) => usable(head.currentWeightKg));
  const avgWeightKg = weighed.length >= MIN_WEIGHED_HEADS
    ? round1(weighed.reduce((sum, head) => sum + (head.currentWeightKg as number), 0) / weighed.length)
    : null;

  const targets = live.map((head) => head.targetWeightKg).filter(usable);
  const targetWeightKg = targets.length >= MIN_WEIGHED_HEADS ? round1(targets.reduce((a, b) => a + b, 0) / targets.length) : null;

  const measured = live.filter((head) => usable(head.currentWeightKg) && usable(head.entryWeightKg) && usable(head.daysOnFeed));
  const adgKgPerHead = measured.length >= MIN_WEIGHED_HEADS
    ? round1((measured.reduce((sum, head) => sum + ((head.currentWeightKg as number) - (head.entryWeightKg as number)) / (head.daysOnFeed as number), 0) / measured.length) * 100) / 100
    : null;

  let remainingDays: number | null = null;
  let expectedSaleDate: string | null = null;
  if (avgWeightKg !== null && targetWeightKg !== null && adgKgPerHead !== null && adgKgPerHead > 0 && targetWeightKg > avgWeightKg) {
    remainingDays = Math.ceil((targetWeightKg - avgWeightKg) / adgKgPerHead);
    if (remainingDays > 0 && remainingDays <= 730) {
      const at = new Date(`${today.slice(0, 10)}T00:00:00Z`);
      at.setUTCDate(at.getUTCDate() + remainingDays);
      expectedSaleDate = at.toISOString().slice(0, 10);
    } else {
      remainingDays = null;
    }
  }

  return {
    headsCount: live.length,
    weighedCount: weighed.length,
    avgWeightKg,
    targetWeightKg,
    adgKgPerHead,
    remainingDays,
    expectedSaleDate,
    expectedSaleEstimated: expectedSaleDate !== null,
  };
}
