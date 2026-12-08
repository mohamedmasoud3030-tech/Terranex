import { describe, expect, it } from 'vitest';
import { farmSummary, type SummaryHead } from '@/features/livestock/farm-summary';

/**
 * The owner's three numbers on the cycle screen.
 *
 * The rule that matters: an average built on one or two weighed heads is a
 * guess dressed as a number, so it must come back empty and the screen says
 * «مش كفاية بيانات». A sale date is always a projection and always marked.
 */

const head = (over: Partial<SummaryHead> = {}): SummaryHead => ({
  currentWeightKg: 250, entryWeightKg: 200, targetWeightKg: 300, daysOnFeed: 50, readiness: 'GROWING', ...over,
});

describe('farmSummary', () => {
  it('counts the heads in the farm and leaves out the ones that left', () => {
    const result = farmSummary([head(), head(), head(), head({ readiness: 'EXITED' })], '2026-12-08');
    expect(result.headsCount).toBe(3);
  });

  it('refuses an average weight on too few weighed heads', () => {
    const result = farmSummary([head(), head({ currentWeightKg: null })], '2026-12-08');
    expect(result.weighedCount).toBe(1);
    expect(result.avgWeightKg).toBeNull();
    expect(result.expectedSaleDate).toBeNull();
    expect(result.expectedSaleEstimated).toBe(false);
  });

  it('averages the recorded weights once there are enough of them', () => {
    const result = farmSummary([
      head({ currentWeightKg: 240 }), head({ currentWeightKg: 250 }), head({ currentWeightKg: 260 }),
    ], '2026-12-08');
    expect(result.avgWeightKg).toBe(250);
    expect(result.weighedCount).toBe(3);
  });

  it('projects the sale date from the recorded daily gain and marks it as an estimate', () => {
    const result = farmSummary([head(), head(), head()], '2026-12-08');
    expect(result.adgKgPerHead).toBe(1);
    expect(result.targetWeightKg).toBe(300);
    expect(result.remainingDays).toBe(50);
    expect(result.expectedSaleDate).toBe('2027-01-27');
    expect(result.expectedSaleEstimated).toBe(true);
  });

  it('shows no date when there is no gain or no target', () => {
    const flat = farmSummary([
      head({ currentWeightKg: 200 }), head({ currentWeightKg: 200 }), head({ currentWeightKg: 200 }),
    ], '2026-12-08');
    expect(flat.adgKgPerHead).toBe(0);
    expect(flat.expectedSaleDate).toBeNull();

    const noTarget = farmSummary([
      head({ targetWeightKg: null }), head({ targetWeightKg: null }), head({ targetWeightKg: null }),
    ], '2026-12-08');
    expect(noTarget.expectedSaleDate).toBeNull();
  });

  it('shows no date when the heads are already past the target', () => {
    const result = farmSummary([
      head({ currentWeightKg: 320 }), head({ currentWeightKg: 320 }), head({ currentWeightKg: 320 }),
    ], '2026-12-08');
    expect(result.expectedSaleDate).toBeNull();
  });
});
