import { describe, expect, it } from 'vitest';
import {
  batchPerformance,
  daysBetween,
  fundingCoverage,
  minimumParticipationMinor,
  participationShortfall,
  partnerPosition,
} from '@/features/livestock/batch-finance';

describe('funding coverage', () => {
  it('reports a gap when spending is above what participants paid', () => {
    const coverage = fundingCoverage({ moneyInMinor: 100_000_00, expensesMinor: 130_000_00 });
    expect(coverage.status).toBe('GAP');
    expect(coverage.gapMinor).toBe(30_000_00n);
    expect(coverage.surplusMinor).toBe(0n);
    expect(coverage.coverPct).toBe(76.92);
  });

  it('reports a surplus when participants paid more than the batch spent', () => {
    const coverage = fundingCoverage({ moneyInMinor: 500_000_00, expensesMinor: 420_000_00 });
    expect(coverage.status).toBe('COVERED');
    expect(coverage.surplusMinor).toBe(80_000_00n);
    expect(coverage.gapMinor).toBe(0n);
  });

  it('refuses to judge a batch nobody has funded', () => {
    const coverage = fundingCoverage({ moneyInMinor: 0, expensesMinor: 12_000_00 });
    expect(coverage.status).toBe('NO_MONEY');
    expect(coverage.coverPct).toBe(0);
  });

  it('has no percentage before anything is spent', () => {
    expect(fundingCoverage({ moneyInMinor: 10_000_00, expensesMinor: 0 }).coverPct).toBeNull();
  });
});

describe('partner position', () => {
  it('keeps capital and profit apart and adds both to what is due', () => {
    const position = partnerPosition({
      contributionMinor: 100_000_00,
      shareMinor: 24_000_00,
      withdrawnMinor: 0,
      headCostMinor: 10_000_00,
    });
    expect(position.capitalOutstandingMinor).toBe(100_000_00n);
    expect(position.totalDueMinor).toBe(124_000_00n);
    expect(position.headsEquivalent).toBe(10);
  });

  it('subtracts withdrawals from what is due', () => {
    const position = partnerPosition({
      contributionMinor: 100_000_00,
      shareMinor: 24_000_00,
      withdrawnMinor: 50_000_00,
      headCostMinor: null,
    });
    expect(position.totalDueMinor).toBe(74_000_00n);
    expect(position.capitalOutstandingMinor).toBe(50_000_00n);
    expect(position.headsEquivalent).toBeNull();
  });

  it('never shows negative capital when a partner took out more than he put in', () => {
    const position = partnerPosition({
      contributionMinor: 10_000_00,
      shareMinor: null,
      withdrawnMinor: 15_000_00,
      headCostMinor: 10_000_00,
    });
    expect(position.capitalOutstandingMinor).toBe(0n);
    expect(position.totalDueMinor).toBeNull();
  });

  it('has no heads equivalent without a cost per head', () => {
    expect(partnerPosition({
      contributionMinor: 100_000_00, shareMinor: null, withdrawnMinor: 0, headCostMinor: 0,
    }).headsEquivalent).toBeNull();
  });
});

describe('batch performance', () => {
  it('computes daily gain, cost per kg gained and the break-even price', () => {
    const performance = batchPerformance({
      heads: [
        { entryWeightKg: 200, currentWeightKg: 260, daysOnFeed: 60 },
        { entryWeightKg: 180, currentWeightKg: 230, daysOnFeed: 60 },
      ],
      feedAndHealthCostMinor: 42_000_00,
      totalCostMinor: 140_000_00,
    });
    expect(performance.headsMeasured).toBe(2);
    expect(performance.gainKg).toBe(110);
    expect(performance.days).toBe(60);
    expect(performance.adgKgPerHead).toBe(0.917);
    expect(performance.costPerKgGainedMinor).toBe(38_182n);
    expect(performance.breakEvenPerKgMinor).toBe(28_571n);
  });

  it('skips heads without both weights or without days on feed', () => {
    const performance = batchPerformance({
      heads: [
        { entryWeightKg: 200, currentWeightKg: null, daysOnFeed: 30 },
        { entryWeightKg: null, currentWeightKg: 240, daysOnFeed: 30 },
        { entryWeightKg: 200, currentWeightKg: 250, daysOnFeed: 0 },
      ],
      feedAndHealthCostMinor: 0,
      totalCostMinor: 0,
    });
    expect(performance.headsMeasured).toBe(0);
    expect(performance.adgKgPerHead).toBeNull();
  });

  it('reports no gain-based cost when the batch lost weight', () => {
    const performance = batchPerformance({
      heads: [{ entryWeightKg: 300, currentWeightKg: 280, daysOnFeed: 40 }],
      feedAndHealthCostMinor: 10_000_00,
      totalCostMinor: 10_000_00,
    });
    expect(performance.gainKg).toBe(-20);
    expect(performance.costPerKgGainedMinor).toBeNull();
    expect(performance.breakEvenPerKgMinor).toBe(3_571n);
  });
});

describe('days between', () => {
  it('counts whole days between two dates', () => {
    expect(daysBetween('2026-10-01', '2026-12-08')).toBe(68);
  });

  it('refuses a backwards range', () => {
    expect(daysBetween('2026-12-08', '2026-10-01')).toBeNull();
  });

  it('refuses text that is not a date', () => {
    expect(daysBetween('not-a-date', '2026-12-08')).toBeNull();
  });
});

describe('minimum participation', () => {
  it('reads 100,000 in the project currency', () => {
    expect(minimumParticipationMinor(2)).toBe(10_000_000n);
    expect(minimumParticipationMinor(0)).toBe(100_000n);
  });

  it('names the shortfall while a partner is still under the minimum', () => {
    expect(participationShortfall({ partnerTotalAfterMinor: 60_000_00, minimumMinor: 100_000_00 })).toBe(40_000_00n);
  });

  it('accepts a payment that reaches the minimum', () => {
    expect(participationShortfall({ partnerTotalAfterMinor: 100_000_00, minimumMinor: 100_000_00 })).toBe(0n);
  });

  it('accepts later top-ups above the minimum', () => {
    expect(participationShortfall({ partnerTotalAfterMinor: 150_000_00, minimumMinor: 100_000_00 })).toBe(0n);
  });
});
