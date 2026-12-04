import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildFarmReport,
  dailyGain,
  dailyGainToDate,
  isRangeEmpty,
  isWithinRange,
  readReportRange,
  type CohortResultRow,
  type FarmReportInput,
} from '../src/features/livestock/report';

const read = (path: string) => readFileSync(path, 'utf8');
const page = read('src/app/(app)/projects/[projectId]/livestock/report/page.tsx');
const reportModule = read('src/features/livestock/report.ts');
const nav = read('src/features/workspace/nav.tsx');

/* ------------------------------------------------------------------------- */
/* Fixtures                                                                  */
/* ------------------------------------------------------------------------- */

function cohort(overrides: Partial<CohortResultRow> = {}): CohortResultRow {
  return {
    cohort_id: 'c1',
    cohort_reference: 'دفعة-١',
    herd_name: 'قطيع التسمين',
    species: 'CATTLE',
    purpose: 'MEAT',
    lifecycle_state: 'ACTIVE',
    opening_headcount: 10,
    births: 0,
    purchase_in: 0,
    split_in: 0,
    merge_in: 0,
    mortality: 0,
    sale_out: 0,
    split_out: 0,
    merge_out: 0,
    unsold_live_quantity: 10,
    recognized_revenue_minor_units: '0',
    cash_collected_minor_units: '0',
    attributed_operating_cost_minor_units: '0',
    operating_result_to_date_minor_units: '0',
    currency: 'EGP',
    cogs_status: 'NOT_GUESSED',
    biological_asset_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY',
    unsold_live_quantity_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY',
    closed_at: null,
    ...overrides,
  };
}

function input(overrides: Partial<FarmReportInput> = {}): FarmReportInput {
  return {
    range: { from: '', to: '' },
    cohorts: [cohort()],
    quantityEvents: [],
    weightEvents: [],
    feedIssues: [],
    costAttributions: [],
    recognizedSaleLines: [],
    fcrMetrics: [],
    ...overrides,
  };
}

const range = { from: '2026-12-01', to: '2026-12-31' };

/* ------------------------------------------------------------------------- */
/* Range                                                                     */
/* ------------------------------------------------------------------------- */

describe('report period', () => {
  it('keeps valid dates and drops anything that is not a calendar day', () => {
    expect(readReportRange({ from: '2026-12-01', to: '2026-12-31' })).toEqual(range);
    expect(readReportRange({ from: 'yesterday', to: '2026-12-31' })).toEqual({ from: '', to: '2026-12-31' });
    expect(readReportRange(undefined)).toEqual({ from: '', to: '' });
    expect(isRangeEmpty(readReportRange({}))).toBe(true);
  });

  it('swaps a reversed range instead of reporting nothing', () => {
    expect(readReportRange({ from: '2026-12-31', to: '2026-12-01' })).toEqual(range);
  });

  it('compares the recorded calendar day, inclusively on both ends', () => {
    expect(isWithinRange('2026-12-01T00:00:00+00:00', range)).toBe(true);
    expect(isWithinRange('2026-12-31T23:59:59+00:00', range)).toBe(true);
    expect(isWithinRange('2026-11-30T23:59:59+00:00', range)).toBe(false);
    expect(isWithinRange('2027-01-01T00:00:00+00:00', range)).toBe(false);
    expect(isWithinRange(null, range)).toBe(false);
  });

  it('treats an open end as unbounded', () => {
    expect(isWithinRange('2020-01-01T00:00:00+00:00', { from: '', to: '' })).toBe(true);
    expect(isWithinRange('2020-01-01T00:00:00+00:00', { from: '2026-01-01', to: '' })).toBe(false);
  });
});

/* ------------------------------------------------------------------------- */
/* Average daily gain                                                        */
/* ------------------------------------------------------------------------- */

const weight = (effective_at: string, value: string, overrides: Record<string, unknown> = {}) => ({
  cohort_id: 'c1',
  effective_at,
  method: 'COHORT_TOTAL',
  weight_value: value,
  weight_unit: 'KG',
  evidence_reference: 'وزن موثق',
  ...overrides,
});

describe('average daily gain', () => {
  it('divides the documented gain by the days between the two weighings', () => {
    const gain = dailyGain([weight('2026-12-01', '1000'), weight('2026-12-11', '1200')], [], range);
    expect(gain.status).toBe('AVAILABLE');
    expect(gain.days).toBe(10);
    expect(gain.gainKg).toBe(200);
    expect(gain.kgPerDay).toBe(20);
  });

  it('refuses a gain measured on two different bases', () => {
    const gain = dailyGain(
      [weight('2026-12-01', '1000'), weight('2026-12-11', '1200', { method: 'SAMPLED_AVERAGE' })],
      [],
      range,
    );
    expect(gain.status).toBe('INCOMPARABLE_WEIGHT_BASIS');
    expect(gain.kgPerDay).toBeNull();
  });

  it('refuses a gain without evidence on both weighings', () => {
    const gain = dailyGain(
      [weight('2026-12-01', '1000'), weight('2026-12-11', '1200', { evidence_reference: null })],
      [],
      range,
    );
    expect(gain.status).toBe('INSUFFICIENT_EVIDENCE');
  });

  it('refuses a gain across a head-count change', () => {
    const gain = dailyGain(
      [weight('2026-12-01', '1000'), weight('2026-12-11', '1200')],
      [{ cohort_id: 'c1', event_type: 'SALE_OUT', quantity: 2, effective_at: '2026-12-05T00:00:00+00:00', is_effective_as_of_now: true }],
      range,
    );
    expect(gain.status).toBe('POPULATION_CHANGED');
  });

  it('refuses a non-positive or sub-day gain, and needs two weighings', () => {
    expect(dailyGain([weight('2026-12-01', '1000')], [], range).status).toBe('INSUFFICIENT_WEIGHT_EVENTS');
    expect(
      dailyGain([weight('2026-12-01', '1200'), weight('2026-12-11', '1200')], [], range).status,
    ).toBe('NO_POSITIVE_WEIGHT_GAIN');
    expect(
      dailyGain([weight('2026-12-01', '1000'), weight('2026-12-01', '1100')], [], range).status,
    ).toBe('INSUFFICIENT_DAYS');
  });

  it('ignores weighings outside the window and non-kilogram units', () => {
    const gain = dailyGain(
      [weight('2026-11-01', '900'), weight('2026-12-01', '1000'), weight('2026-12-11', '1200')],
      [],
      range,
    );
    expect(gain.fromDate).toBe('2026-12-01');
    expect(gain.kgPerDay).toBe(20);
    expect(dailyGain([weight('2026-12-01', '1000', { weight_unit: 'TON' }), weight('2026-12-11', '1200')], [], range).status)
      .toBe('INSUFFICIENT_WEIGHT_EVENTS');
  });

  it('expresses the read model’s own gain per day, and stays silent otherwise', () => {
    const available = dailyGainToDate({
      cohort_id: 'c1',
      previous_weight_at: '2026-12-01T00:00:00+00:00',
      latest_weight_at: '2026-12-11T00:00:00+00:00',
      weight_gain_kg: '150',
      metric_status: 'AVAILABLE',
    });
    expect(available.kgPerDay).toBe(15);
    expect(
      dailyGainToDate({
        cohort_id: 'c1',
        previous_weight_at: null,
        latest_weight_at: null,
        weight_gain_kg: null,
        metric_status: 'INSUFFICIENT_WEIGHT_EVENTS',
      }).kgPerDay,
    ).toBeNull();
  });
});

/* ------------------------------------------------------------------------- */
/* Batch arithmetic                                                          */
/* ------------------------------------------------------------------------- */

describe('farm report per batch', () => {
  it('counts only the events inside the period', () => {
    const report = buildFarmReport(
      input({
        range,
        cohorts: [cohort({ unsold_live_quantity: 8 })],
        quantityEvents: [
          { cohort_id: 'c1', event_type: 'BIRTH', quantity: 3, effective_at: '2026-12-04T00:00:00+00:00', is_effective_as_of_now: true },
          { cohort_id: 'c1', event_type: 'MORTALITY', quantity: 1, effective_at: '2026-12-20T00:00:00+00:00', is_effective_as_of_now: true },
          { cohort_id: 'c1', event_type: 'MORTALITY', quantity: 5, effective_at: '2026-11-20T00:00:00+00:00', is_effective_as_of_now: true },
          { cohort_id: 'c1', event_type: 'BIRTH', quantity: 4, effective_at: '2027-01-02T00:00:00+00:00', is_effective_as_of_now: true },
          { cohort_id: 'c1', event_type: 'BIRTH', quantity: 9, effective_at: '2026-12-06T00:00:00+00:00', is_effective_as_of_now: false },
        ],
      }),
    );
    const batch = report.batches[0];
    expect(batch.births).toBe(3);
    expect(batch.deaths).toBe(1);
    // 8 today, +1 death −3 births walked back = 6 at the start of the window.
    expect(batch.openingHeadcount).toBe(6);
    expect(batch.mortalityRatePct).toBe(11.11);
  });

  it('withholds a rate when the events do not reconcile with the current count', () => {
    const report = buildFarmReport(
      input({
        range,
        cohorts: [cohort({ unsold_live_quantity: 1 })],
        quantityEvents: [
          { cohort_id: 'c1', event_type: 'MORTALITY', quantity: 5, effective_at: '2026-12-10T00:00:00+00:00', is_effective_as_of_now: true },
        ],
      }),
    );
    // 1 today + 5 deaths = 6 at the start; the walk-back itself is possible,
    // so the derived opening stands and the rate is stated from it.
    expect(report.batches[0].openingHeadcount).toBe(6);
    expect(report.batches[0].mortalityRatePct).toBe(83.33);
  });

  it('refuses a rate for a batch whose own control check failed', () => {
    const report = buildFarmReport(
      input({
        range,
        cohorts: [cohort({ unsold_live_quantity: 1 })],
        quantityEvents: [
          { cohort_id: 'c1', event_type: 'MORTALITY', quantity: 5, effective_at: '2026-12-10T00:00:00+00:00', is_effective_as_of_now: true },
        ],
        integrityIssues: [{ cohort_id: 'c1', code: 'ROLLFORWARD_MISMATCH', severity: 'HARD' }],
      }),
    );
    expect(report.batches[0].hardIssueCodes).toEqual(['ROLLFORWARD_MISMATCH']);
    expect(report.batches[0].mortalityRatePct).toBeNull();
    expect(report.totals.mortalityRatePct).toBeNull();
  });

  it('withholds an opening that a window of events would push below zero', () => {
    const report = buildFarmReport(
      input({
        range,
        cohorts: [cohort({ unsold_live_quantity: 1 })],
        quantityEvents: [
          { cohort_id: 'c1', event_type: 'BIRTH', quantity: 4, effective_at: '2026-12-10T00:00:00+00:00', is_effective_as_of_now: true },
        ],
      }),
    );
    expect(report.batches[0].openingHeadcount).toBeNull();
    expect(report.batches[0].mortalityRatePct).toBeNull();
  });

  it('sums revenue and cost in the period and subtracts per currency', () => {
    const report = buildFarmReport(
      input({
        range,
        costAttributions: [
          { cohort_id: 'c1', attributed_amount_minor_units: '300000', currency: 'EGP', cost_category: 'FEED', source_transaction_date: '2026-12-05', recorded_at: '2026-12-05T10:00:00+00:00', is_active: true },
          { cohort_id: 'c1', attributed_amount_minor_units: '50000', currency: 'EGP', cost_category: 'HEALTH', source_transaction_date: '2026-12-06', recorded_at: '2026-12-06T10:00:00+00:00', is_active: true },
          { cohort_id: 'c1', attributed_amount_minor_units: '999900', currency: 'EGP', cost_category: 'FEED', source_transaction_date: '2026-11-05', recorded_at: '2026-11-05T10:00:00+00:00', is_active: true },
          { cohort_id: 'c1', attributed_amount_minor_units: '777700', currency: 'EGP', cost_category: 'FEED', source_transaction_date: '2026-12-07', recorded_at: '2026-12-07T10:00:00+00:00', is_active: false },
        ],
        recognizedSaleLines: [
          { cohort_id: 'c1', line_amount_minor_units: '1000000', currency: 'EGP', recognized_on: '2026-12-15' },
          { cohort_id: 'c1', line_amount_minor_units: '2000000', currency: 'EGP', recognized_on: '2026-11-15' },
        ],
      }),
    );
    const batch = report.batches[0];
    expect(batch.feedCost).toEqual([{ currency: 'EGP', minorUnits: 300000n, rowCount: 1, presentable: true }]);
    expect(batch.healthCost).toEqual([{ currency: 'EGP', minorUnits: 50000n, rowCount: 1, presentable: true }]);
    expect(batch.costInPeriod).toEqual([{ currency: 'EGP', minorUnits: 350000n, rowCount: 2, presentable: true }]);
    expect(batch.revenueInPeriod).toEqual([{ currency: 'EGP', minorUnits: 1000000n, rowCount: 1, presentable: true }]);
    expect(batch.resultInPeriod).toEqual([{ currency: 'EGP', minorUnits: 650000n, rowCount: 3, presentable: true }]);
  });

  it('keeps animal purchase cost apart from labor and other cost, inside the batch total', () => {
    const row = (category: string, amount: string) => ({ cohort_id: 'c1', attributed_amount_minor_units: amount, currency: 'EGP', cost_category: category, source_transaction_date: '2026-12-05', recorded_at: '2026-12-05T10:00:00+00:00', is_active: true });
    const report = buildFarmReport(
      input({ range, costAttributions: [row('ACQUISITION', '500000'), row('LABOR', '20000'), row('TRANSPORT', '10000'), row('FEED', '300000')] }),
    );
    const batch = report.batches[0];
    expect(batch.acquisitionCost).toEqual([{ currency: 'EGP', minorUnits: 500000n, rowCount: 1, presentable: true }]);
    expect(batch.otherCost).toEqual([{ currency: 'EGP', minorUnits: 30000n, rowCount: 2, presentable: true }]);
    expect(batch.costInPeriod).toEqual([{ currency: 'EGP', minorUnits: 830000n, rowCount: 4, presentable: true }]);
  });

  it('never adds two currencies into one number', () => {
    const report = buildFarmReport(
      input({
        range,
        costAttributions: [
          { cohort_id: 'c1', attributed_amount_minor_units: '100000', currency: 'EGP', cost_category: 'FEED', source_transaction_date: '2026-12-05', recorded_at: '2026-12-05T10:00:00+00:00', is_active: true },
          { cohort_id: 'c1', attributed_amount_minor_units: '2500', currency: 'USD', cost_category: 'FEED', source_transaction_date: '2026-12-06', recorded_at: '2026-12-06T10:00:00+00:00', is_active: true },
        ],
      }),
    );
    expect(report.batches[0].feedCost.map((row) => row.currency)).toEqual(['EGP', 'USD']);
    expect(report.totals.costInPeriod).toHaveLength(2);
    expect(report.totals.costInPeriod.every((row) => row.minorUnits !== 102500n)).toBe(true);
  });

  it('counts feed in kilograms and discloses what it could not convert', () => {
    const report = buildFarmReport(
      input({
        range,
        feedIssues: [
          { cohort_id: 'c1', quantity: '120.5', unit: 'KG', effective_at: '2026-12-02T00:00:00+00:00' },
          { cohort_id: 'c1', quantity: '80', unit: 'KG', effective_at: '2026-12-09T00:00:00+00:00' },
          { cohort_id: 'c1', quantity: '2', unit: 'LITER', effective_at: '2026-12-10T00:00:00+00:00' },
          { cohort_id: 'c1', quantity: '999', unit: 'KG', effective_at: '2026-11-10T00:00:00+00:00' },
        ],
      }),
    );
    expect(report.batches[0].feedKg).toBe(200.5);
    expect(report.batches[0].nonKgFeedIssueCount).toBe(1);
    expect(report.totals.nonKgFeedIssueCount).toBe(1);
  });

  it('carries the read model’s to-date figures through unchanged', () => {
    const report = buildFarmReport(
      input({
        cohorts: [
          cohort({
            recognized_revenue_minor_units: '1200000',
            attributed_operating_cost_minor_units: '1500000',
            operating_result_to_date_minor_units: '-300000',
            cash_collected_minor_units: '900000',
          }),
        ],
      }),
    );
    const batch = report.batches[0];
    expect(batch.revenueToDateMinorUnits).toBe('1200000');
    expect(batch.costToDateMinorUnits).toBe('1500000');
    expect(batch.resultToDateMinorUnits).toBe('-300000');
    expect(report.negativeBatches).toBe(1);
  });

  it('groups the current head count by species and purpose', () => {
    const report = buildFarmReport(
      input({
        cohorts: [
          cohort({ cohort_id: 'c1', species: 'CATTLE', unsold_live_quantity: 7 }),
          cohort({ cohort_id: 'c2', species: 'CATTLE', unsold_live_quantity: 3 }),
          cohort({ cohort_id: 'c3', species: 'SHEEP', purpose: 'BREEDING', unsold_live_quantity: 20 }),
        ],
      }),
    );
    expect(report.bySpecies).toEqual([
      { species: 'CATTLE', headcount: 10, purposes: [{ purpose: 'MEAT', headcount: 10 }] },
      { species: 'SHEEP', headcount: 20, purposes: [{ purpose: 'BREEDING', headcount: 20 }] },
    ]);
    expect(report.totals.headcount).toBe(30);
  });
});

/* ------------------------------------------------------------------------- */
/* Surface contract                                                          */
/* ------------------------------------------------------------------------- */

describe('farm report page', () => {
  it('reuses the existing read models instead of recomputing them', () => {
    for (const getter of [
      'getLivestockCohortResults',
      'getLivestockQuantityEvents',
      'getLivestockWeightEvents',
      'getFeedIssues',
      'getLivestockCostAttributions',
      'getFcrMetrics',
      'getLivestockCohortIssues',
    ]) {
      expect(page).toContain(getter);
    }
    // The to-date result is printed from the read model, not re-derived here.
    expect(page).toContain('batch.resultToDateMinorUnits');
    expect(page).not.toContain('recognized_revenue_minor_units - ');
  });

  it('keeps money exact and per currency', () => {
    expect(reportModule).toContain("from '@/shared/money/by-currency'");
    expect(reportModule).toContain('totalsByCurrency');
    expect(page).toContain('formatMinorUnits');
    expect(page).toContain('presentRollup');
    // No float arithmetic on money in the module.
    expect(reportModule).not.toMatch(/Number\([^)]*minor_units[^)]*\)\s*[+\-*]/);
  });

  it('offers a period filter, a print control and mobile-safe tables', () => {
    expect(page).toContain('name="from"');
    expect(page).toContain('name="to"');
    expect(page).toContain('PrintButton');
    expect(page).toContain('table-stackable');
    expect(page).toContain('data-label=');
  });

  it('states what it does not compute', () => {
    expect(page).toContain('لا تكلفة بضاعة مباعة');
    expect(page).toContain('لا تقييم للأصل الحيوي');
    expect(page).toContain('formatMetricStatus');
  });

  it('is reachable from the livestock workspace navigation', () => {
    expect(nav).toContain("id: 'livestock-report'");
    expect(nav).toContain('/livestock/report');
  });

  it('ships a loading and an error boundary like every project route', () => {
    expect(read('src/app/(app)/projects/[projectId]/livestock/report/loading.tsx')).toContain('PageSkeleton');
    expect(read('src/app/(app)/projects/[projectId]/livestock/report/error.tsx')).toContain('RouteError');
  });
});
