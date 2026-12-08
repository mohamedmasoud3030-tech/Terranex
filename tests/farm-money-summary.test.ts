import { describe, expect, it } from 'vitest';
import { farmMoneySummary, type FarmMoneyBatch, type FarmMoneyPartner } from '@/features/livestock/farm-money-summary';

/**
 * The farm's short money block.
 *
 * Two things must never drift: the estimate uses the same profit the close
 * function uses (revenue minus recorded costs, never below zero), and a closed
 * batch keeps the share the close actually recorded instead of a recomputed one.
 */

const batch = (over: Partial<FarmMoneyBatch> = {}): FarmMoneyBatch => ({
  cohort_id: 'c1', currency: 'EGP', cycle_status: 'OPEN',
  money_in_minor_units: '20000000', expenses_minor_units: '5000000',
  revenue_recognized_minor_units: '0', cash_balance_minor_units: '15000000',
  ...over,
});

const partner = (over: Partial<FarmMoneyPartner> = {}): FarmMoneyPartner => ({
  cohort_id: 'c1', currency: 'EGP', share_basis: 'FIXED_PROFIT', share_bps: 2000,
  share_minor_units: null, closed_at: null, ...over,
});

describe('farmMoneySummary', () => {
  it('adds the batches up and takes the company share from the same profit', () => {
    const result = farmMoneySummary([
      batch(),
      batch({ cohort_id: 'c2', money_in_minor_units: '10000000', expenses_minor_units: '2000000',
        revenue_recognized_minor_units: '9000000', cash_balance_minor_units: '7000000' }),
    ], [partner(), partner({ cohort_id: 'c2' })], 'EGP');

    expect(result.batchCount).toBe(2);
    expect(result.openBatchCount).toBe(2);
    expect(result.moneyInMinor).toBe(30_000_000n);
    expect(result.expensesMinor).toBe(7_000_000n);
    expect(result.revenueMinor).toBe(9_000_000n);
    expect(result.balanceMinor).toBe(22_000_000n);
    // Batch one has no revenue yet, so its profit is zero, not negative.
    expect(result.profitMinor).toBe(7_000_000n);
    expect(result.companyShareMinor).toBe(1_400_000n);
    expect(result.companyShareEstimated).toBe(true);
  });

  it('keeps the recorded split once the batch is closed, even if revenue moved', () => {
    const result = farmMoneySummary([
      batch({ cycle_status: 'CLOSED', revenue_recognized_minor_units: '12000000', expenses_minor_units: '5000000' }),
    ], [partner({ share_minor_units: '1111111', closed_at: '2026-12-01' })], 'EGP');

    expect(result.companyShareEstimated).toBe(false);
    expect(result.companyShareMinor).toBe(1_111_111n);
    expect(result.openBatchCount).toBe(0);
  });

  it('estimates only the open batch and records the closed one', () => {
    const result = farmMoneySummary([
      batch({ cycle_status: 'CLOSED', revenue_recognized_minor_units: '10000000', expenses_minor_units: '0' }),
      batch({ cohort_id: 'c2', revenue_recognized_minor_units: '5000000', expenses_minor_units: '1000000' }),
    ], [
      partner({ share_minor_units: '2000000' }),
      partner({ cohort_id: 'c2' }),
    ], 'EGP');

    expect(result.companyShareMinor).toBe(2_000_000n + 800_000n);
    expect(result.companyShareEstimated).toBe(true);
  });

  it('ignores another currency and falls back to 20% when the batch records no share', () => {
    const result = farmMoneySummary([
      batch({ revenue_recognized_minor_units: '10000000', expenses_minor_units: '0' }),
      batch({ cohort_id: 'usd', currency: 'USD', revenue_recognized_minor_units: '99999999', expenses_minor_units: '0' }),
    ], [], 'EGP');

    expect(result.batchCount).toBe(1);
    expect(result.revenueMinor).toBe(10_000_000n);
    expect(result.companyShareMinor).toBe(2_000_000n);
  });
});
