import { describe, expect, it } from 'vitest';
import { formatMortalityRate, mortalityFractionText, mortalityRate, rollupMortalityStatus, type MortalityRateRead } from '../src/features/livestock/mortality';

const row = (over: Partial<MortalityRateRead> = {}): MortalityRateRead => ({
  cohort_id: 'c1',
  organization_id: 'o1',
  project_id: 'p1',
  cohort_reference: 'دفعة-1',
  opening_headcount: 20,
  births: 0,
  split_in: 0,
  merge_in: 0,
  mortality_quantity: 2,
  quantity_basis: 20,
  rate_status: 'OK',
  ...over,
});

describe('mortalityRate', () => {
  it('divides the deaths by the cohort quantity basis', () => {
    expect(mortalityRate(row())).toEqual({ ratePct: 10, blockedReason: null });
  });

  it('includes births and arrivals in the basis the database reports', () => {
    const withBirths = row({ births: 30, quantity_basis: 50 });
    expect(mortalityRate(withBirths).ratePct).toBe(4);
  });

  it('rounds to one decimal place', () => {
    expect(mortalityRate(row({ mortality_quantity: 1, quantity_basis: 3 })).ratePct).toBe(33.3);
  });

  it('refuses a number when the cohort has no quantity basis', () => {
    const result = mortalityRate(row({ mortality_quantity: 0, quantity_basis: 0, rate_status: 'NO_BASIS' }));
    expect(result.ratePct).toBeNull();
    expect(result.blockedReason).toContain('قاعدة كمية');
  });

  it('refuses a number when deaths have no basis behind them', () => {
    const result = mortalityRate(row({ quantity_basis: 0, rate_status: 'BASIS_MISSING' }));
    expect(result.ratePct).toBeNull();
    expect(result.blockedReason).toContain('بدون أي رأس');
  });

  it('refuses a number when the basis is below the recorded deaths', () => {
    const result = mortalityRate(row({ mortality_quantity: 9, quantity_basis: 5, rate_status: 'BASIS_BELOW_MORTALITY' }));
    expect(result.ratePct).toBeNull();
    expect(result.blockedReason).toContain('أكبر من أساس الكمية');
  });

  it('never divides by a zero basis even if the status claims OK', () => {
    expect(mortalityRate(row({ quantity_basis: 0, mortality_quantity: 0 })).ratePct).toBeNull();
  });
});

describe('formatting', () => {
  it('prints the percentage and the fraction behind it', () => {
    expect(formatMortalityRate(row())).toBe('10%');
    expect(mortalityFractionText(row())).toBe('2 من 20');
  });

  it('prints a dash, never a fake zero, when the rate is blocked', () => {
    expect(formatMortalityRate(row({ quantity_basis: 0, mortality_quantity: 0, rate_status: 'NO_BASIS' }))).toBe('—');
  });
});

describe('rollupMortalityStatus', () => {
  it('is a rate when the summed deaths fit the summed basis', () => {
    expect(rollupMortalityStatus(13, 28)).toBe('OK');
    expect(rollupMortalityStatus(0, 0)).toBe('NO_BASIS');
  });

  it('blocks the roll-up when deaths have no basis behind them', () => {
    expect(rollupMortalityStatus(4, 0)).toBe('BASIS_MISSING');
    expect(rollupMortalityStatus(25, 20)).toBe('BASIS_BELOW_MORTALITY');
  });
});
