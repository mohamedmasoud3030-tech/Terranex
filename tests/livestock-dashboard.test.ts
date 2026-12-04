import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fixtures } from '../scripts/ui-preview/fixtures.mjs';
import {
  ALL_TIME,
  buildLivestockDashboard,
  dayOf,
  describeRange,
  formatRate,
  formatScaledDecimal,
  parseDateRange,
  parseScaledDecimal,
  presetRange,
  rateOf,
  shiftDay,
  type DashboardInput,
} from '@/features/livestock/dashboard';
import { buildDashboardCsv, csvField, dashboardCsvFilename, plainMoney } from '@/features/livestock/dashboard-csv';

/* ----------------------------------------------------------------------- */
/* Fixtures for the builder                                                 */
/* ----------------------------------------------------------------------- */

const EGP_PROJECT = {
  id: 'p-egp',
  name: 'مشروع تسمين',
  internal_reference: 'REF-EGP',
  description: null,
  lifecycle_state: 'ACTIVE',
  reporting_currency: 'EGP',
  sector: 'LIVESTOCK' as const,
  created_at: '2026-01-01T00:00:00.000Z',
};

const OMR_PROJECT = {
  ...EGP_PROJECT,
  id: 'p-omr',
  name: 'فرع الخليج',
  internal_reference: 'REF-OMR',
  reporting_currency: 'OMR',
};

function cohort(id: string, projectId: string, reference: string, openingHeadcount: number) {
  return {
    id,
    organization_id: 'org',
    project_id: projectId,
    herd_id: 'h1',
    herd_name: 'قطيع أ',
    herd_reference: 'H-1',
    species: 'CATTLE',
    purpose: 'MEAT',
    initial_site_id: 's1',
    initial_site_name: 'موقع',
    cohort_reference: reference,
    origin_type: 'PURCHASED',
    origin_date: '2026-06-01',
    opening_headcount: openingHeadcount,
    sex_composition: null,
    breed_descriptor: null,
    opening_weight_value: null,
    opening_weight_unit: null,
    opening_weight_basis: null,
    origin_evidence_reference: null,
    notes: null,
    created_by: 'u',
    created_at: '2026-06-01T00:00:00.000Z',
    lifecycle_state: 'ACTIVE',
    operational_inception_at: '2026-06-01T00:00:00.000Z',
    is_operational_as_of_now: true,
  };
}

function rollforward(cohortId: string, projectId: string, opening: number, mortality: number, increase: number, current: number) {
  return {
    cohort_id: cohortId,
    organization_id: 'org',
    project_id: projectId,
    cohort_reference: cohortId,
    opening_headcount: opening,
    births: 0,
    mortality,
    split_in: 0,
    split_out: 0,
    merge_in: 0,
    merge_out: 0,
    quantity_increase: increase,
    quantity_decrease: mortality,
    current_quantity: current,
  };
}

function result(cohortId: string, projectId: string, currency: string, revenue: string, cost: string, resultValue: string) {
  return {
    cohort_id: cohortId,
    organization_id: 'org',
    project_id: projectId,
    cohort_reference: cohortId,
    herd_name: 'قطيع أ',
    species: 'CATTLE',
    purpose: 'MEAT',
    lifecycle_state: 'ACTIVE',
    opening_headcount: 100,
    births: 0,
    purchase_in: 0,
    split_in: 0,
    merge_in: 0,
    mortality: 0,
    sale_out: 0,
    split_out: 0,
    merge_out: 0,
    unsold_live_quantity: 100,
    sale_count: 0,
    recognized_revenue_minor_units: revenue,
    cash_collected_minor_units: revenue,
    receivable_outstanding_minor_units: '0',
    attributed_operating_cost_minor_units: cost,
    acquisition_attributed_cost_minor_units: '0',
    operating_result_to_date_minor_units: resultValue,
    currency,
    realized_average_selling_price_minor_units: null,
    unsold_live_quantity_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY',
    biological_asset_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY',
    cogs_status: 'NOT_GUESSED',
    closed_by: null,
    closed_at: null,
    close_reason: null,
  };
}

function attribution(id: string, cohortId: string, projectId: string, date: string, amount: string, currency: string, category: string) {
  return {
    id,
    organization_id: 'org',
    project_id: projectId,
    cohort_id: cohortId,
    source_journal_line_id: `jl-${id}`,
    source_journal_batch_id: `jb-${id}`,
    obligation_id: null,
    source_description: 'بند تكلفة',
    source_transaction_date: date,
    attributed_amount_minor_units: amount,
    currency,
    cost_category: category,
    policy_reference: 'POL',
    evidence_reference: 'EV',
    reversal_of_attribution_id: null,
    is_active: true,
    recorded_by: 'u',
    recorded_at: `${date}T10:00:00.000Z`,
    authoritative_source: 'journal',
  };
}

function quantityEvent(
  id: string,
  cohortId: string,
  projectId: string,
  type: string,
  quantity: number,
  effectiveAt: string,
  cause: string | null = null,
  disposal: string | null = null,
) {
  return {
    id,
    organization_id: 'org',
    project_id: projectId,
    cohort_id: cohortId,
    cohort_reference: cohortId,
    event_type: type,
    event_label: type,
    direction: type === 'MORTALITY' ? -1 : 1,
    quantity,
    signed_quantity: type === 'MORTALITY' ? -quantity : quantity,
    effective_at: effectiveAt,
    is_effective_as_of_now: true,
    operation_id: null,
    cause_category: cause,
    cause_detail: cause ? 'تفصيل مسجل' : null,
    disposal_method: disposal,
    evidence_reference: cause ? 'EV-VET' : null,
    notes: null,
    recorded_by: 'u',
    recorded_at: effectiveAt,
  };
}

function weightEvent(id: string, cohortId: string, projectId: string, effectiveAt: string, value: string) {
  return {
    id,
    organization_id: 'org',
    project_id: projectId,
    cohort_id: cohortId,
    cohort_reference: cohortId,
    effective_at: effectiveAt,
    method: 'COHORT_TOTAL',
    weight_value: value,
    weight_unit: 'KG',
    value_meaning: 'COHORT_TOTAL_MEASURED',
    is_estimate: false,
    measured_animal_count: 100,
    sample_size: null,
    confidence_level: 'HIGH',
    evidence_reference: 'EV',
    notes: null,
    recorded_by: 'u',
    recorded_at: effectiveAt,
  };
}

function feedIssue(id: string, cohortId: string, projectId: string, quantity: string, unit: string, effectiveAt: string) {
  return {
    id,
    organization_id: 'org',
    project_id: projectId,
    cohort_id: cohortId,
    cohort_reference: cohortId,
    feed_item_id: 'fi',
    item_reference: 'FI',
    feed_item_name: 'علف',
    feed_category: 'CONCENTRATE',
    quantity,
    unit,
    effective_at: effectiveAt,
    feeding_period_start: null,
    feeding_period_end: null,
    issued_by_name: 'مشرف',
    evidence_reference: null,
    notes: null,
    recorded_at: effectiveAt,
  };
}

function fcr(cohortId: string, projectId: string, previousAt: string | null, latestAt: string, gainKg: string | null, status: string) {
  return {
    cohort_id: cohortId,
    organization_id: 'org',
    project_id: projectId,
    cohort_reference: cohortId,
    previous_weight_event_id: previousAt ? 'w-prev' : null,
    previous_weight_at: previousAt,
    latest_weight_event_id: 'w-latest',
    latest_weight_at: latestAt,
    feed_quantity_kg: gainKg ? '11000.500' : null,
    weight_gain_kg: gainKg,
    fcr: gainKg ? '1.53' : null,
    metric_status: status,
  };
}

function baseInput(overrides: Partial<DashboardInput> = {}): DashboardInput {
  const input: DashboardInput = {
    projects: [EGP_PROJECT, OMR_PROJECT],
    cohorts: [
      cohort('c-egp', 'p-egp', 'EGP-COH-01', 100),
      cohort('c-omr', 'p-omr', 'OMR-COH-01', 50),
      cohort('c-sold', 'p-egp', 'EGP-COH-02', 20),
    ],
    rollforward: [
      rollforward('c-egp', 'p-egp', 100, 4, 0, 96),
      rollforward('c-omr', 'p-omr', 50, 1, 0, 49),
      rollforward('c-sold', 'p-egp', 20, 0, 0, 0),
    ],
    quantityEvents: [
      quantityEvent('q1', 'c-egp', 'p-egp', 'MORTALITY', 2, '2026-08-10T07:00:00.000Z', 'DISEASE', 'BURIAL'),
      quantityEvent('q2', 'c-omr', 'p-omr', 'MORTALITY', 1, '2026-08-11T07:00:00.000Z', 'WEATHER', 'BURIAL'),
      quantityEvent('q3', 'c-egp', 'p-egp', 'BIRTH', 3, '2026-05-01T07:00:00.000Z'),
      quantityEvent('q4', 'c-omr', 'p-omr', 'BIRTH', 1, '2026-08-20T07:00:00.000Z'),
    ],
    weightEvents: [
      weightEvent('w1', 'c-egp', 'p-egp', '2026-07-01T08:00:00.000Z', '36000'),
      weightEvent('w2', 'c-egp', 'p-egp', '2026-08-20T08:00:00.000Z', '43200'),
    ],
    movements: [],
    feedIssues: [
      feedIssue('f1', 'c-egp', 'p-egp', '4200.500', 'KG', '2026-08-02T06:00:00.000Z'),
      feedIssue('f2', 'c-egp', 'p-egp', '6800', 'KG', '2026-08-21T06:00:00.000Z'),
      feedIssue('f3', 'c-omr', 'p-omr', '320.750', 'LITER', '2026-08-15T06:00:00.000Z'),
    ],
    fcr: [
      fcr('c-egp', 'p-egp', '2026-07-01T08:00:00.000Z', '2026-08-20T08:00:00.000Z', '7200', 'AVAILABLE'),
      fcr('c-omr', 'p-omr', null, '2026-08-10T08:00:00.000Z', null, 'INSUFFICIENT_WEIGHT_EVENTS'),
    ],
    costAttributions: [
      attribution('a1', 'c-egp', 'p-egp', '2026-08-03', '4250000', 'EGP', 'FEED'),
      attribution('a2', 'c-egp', 'p-egp', '2026-08-20', '1800000', 'EGP', 'LABOR'),
      attribution('a3', 'c-omr', 'p-omr', '2026-08-19', '480000', 'OMR', 'FEED'),
      attribution('a4', 'c-omr', 'p-omr', '2026-08-18', '900000', 'OMR', 'ACQUISITION'),
    ],
    results: [
      result('c-egp', 'p-egp', 'EGP', '9600000', '6050000', '3550000'),
      result('c-omr', 'p-omr', 'OMR', '0', '480000', '-480000'),
      result('c-sold', 'p-egp', 'EGP', '2000000', '300000', '1700000'),
    ],
    sales: [],
  };
  return { ...input, ...overrides };
}

/* ----------------------------------------------------------------------- */
/* Dates, quantities, rates                                                 */
/* ----------------------------------------------------------------------- */

describe('the period filter is a farm-local calendar day', () => {
  it('rejects anything that is not a real YYYY-MM-DD', () => {
    expect(parseDateRange('2026-13-01', 'not-a-date')).toEqual(ALL_TIME);
    expect(parseDateRange('2026-02-30', undefined)).toEqual(ALL_TIME);
    expect(parseDateRange('2026-08-01', '2026-08-31')).toEqual({ from: '2026-08-01', to: '2026-08-31' });
  });

  it('converts a timestamp to the operating timezone before bucketing it', () => {
    // 22:30 UTC is 01:30 the next day in Cairo; a UTC bucket would put this
    // movement on the wrong day for the farm.
    expect(dayOf('2026-08-12T22:30:00.000Z')).toBe('2026-08-13');
    expect(dayOf('2026-08-12T09:00:00.000Z')).toBe('2026-08-12');
    expect(dayOf('2026-08-12')).toBe('2026-08-12');
    expect(dayOf(null)).toBeNull();
  });

  it('describes the applied range in words, including an open end', () => {
    expect(describeRange(ALL_TIME)).toBe('كل الفترة المسجلة');
    expect(describeRange({ from: '2026-08-01', to: null })).toBe('من 2026-08-01 حتى الآن');
    expect(describeRange({ from: null, to: '2026-08-31' })).toBe('حتى 2026-08-31');
  });

  it('builds a 30-day preset without drifting across a month end', () => {
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
    expect(presetRange(30, new Date('2026-09-30T09:00:00.000Z'))).toEqual({ from: '2026-09-01', to: '2026-09-30' });
  });
});

describe('quantities and rates stay exact', () => {
  it('parses and renders decimal quantities without floating point', () => {
    expect(parseScaledDecimal('4200.500', 3)).toBe(4200500n);
    expect(parseScaledDecimal('6800', 3)).toBe(6800000n);
    expect(parseScaledDecimal('abc', 3)).toBeNull();
    expect(formatScaledDecimal(11000500n, 3)).toBe('11000.5');
    expect(formatScaledDecimal(0n, 3)).toBe('0');
    expect(formatScaledDecimal(-1500n, 3)).toBe('-1.5');
  });

  it('refuses a rate over an empty population instead of printing zero', () => {
    expect(rateOf(3, 0)).toBeNull();
    expect(formatRate(null)).toBe('—');
    expect(formatRate(rateOf(3, 120))).toBe('2.5%');
    expect(formatRate(rateOf(1, 3))).toBe('33.3%');
  });
});

/* ----------------------------------------------------------------------- */
/* The dashboard contract                                                   */
/* ----------------------------------------------------------------------- */

describe('the farm dashboard reports each currency on its own', () => {
  it('keeps EGP and OMR in separate cost buckets and never states a combined total', () => {
    const dashboard = buildLivestockDashboard(baseInput(), ALL_TIME);
    expect(dashboard.periodCost.map((row) => row.currency)).toEqual(['EGP', 'OMR']);
    const egp = dashboard.periodCost.find((row) => row.currency === 'EGP');
    const omr = dashboard.periodCost.find((row) => row.currency === 'OMR');
    expect(egp?.minorUnits).toBe(6050000n);
    expect(omr?.minorUnits).toBe(1380000n);
    // No top-level field can hold a combined figure: every money field is a
    // list keyed by currency.
    expect(Object.keys(dashboard).filter((key) => /^total/i.test(key))).toEqual([]);
  });

  it('separates acquisition from operating cost inside the same currency', () => {
    const dashboard = buildLivestockDashboard(baseInput(), ALL_TIME);
    expect(dashboard.periodAcquisitionCost.map((row) => [row.currency, row.minorUnits])).toEqual([['OMR', 900000n]]);
    expect(dashboard.periodOperatingCost.map((row) => [row.currency, row.minorUnits])).toEqual([
      ['EGP', 6050000n],
      ['OMR', 480000n],
    ]);
  });

  it('keeps the result per cohort in the cohort own currency', () => {
    const dashboard = buildLivestockDashboard(baseInput(), ALL_TIME);
    expect(dashboard.resultByCurrency.map((row) => [row.currency, row.minorUnits])).toEqual([
      ['EGP', 5250000n],
      ['OMR', -480000n],
    ]);
    const omrCohort = dashboard.cohorts.find((row) => row.cohortId === 'c-omr');
    expect(omrCohort?.result?.currency).toBe('OMR');
  });
});

describe('open batches, heads and mortality', () => {
  it('counts only batches that are active and still hold animals', () => {
    const dashboard = buildLivestockDashboard(baseInput(), ALL_TIME);
    expect(dashboard.openCohortCount).toBe(2);
    expect(dashboard.headsNow).toBe(145);
    const sold = dashboard.cohorts.find((row) => row.cohortId === 'c-sold');
    expect(sold?.isOpen).toBe(false);
  });

  it('measures cumulative mortality against everything that entered the batch', () => {
    const dashboard = buildLivestockDashboard(baseInput(), ALL_TIME);
    // 5 deaths (4 + 1) out of 170 that ever entered (100 + 50 + 20).
    expect(dashboard.cumulativeMortality).toMatchObject({ deaths: 5, population: 170 });
    const cohortRow = dashboard.cohorts.find((row) => row.cohortId === 'c-egp');
    expect(cohortRow?.mortalityRate).toMatchObject({ deaths: 4, population: 100 });
  });

  it('separates period mortality from the cumulative figure', () => {
    const august = parseDateRange('2026-08-01', '2026-08-31');
    const dashboard = buildLivestockDashboard(baseInput(), august);
    expect(dashboard.periodMortalityHeads).toBe(3);
    expect(dashboard.periodMortalityEvents).toBe(2);
    // The cumulative figures ignore the period on purpose and are labelled so.
    expect(dashboard.cumulativeMortality?.deaths).toBe(5);
    expect(dashboard.cohorts.find((row) => row.cohortId === 'c-egp')?.mortalityHeads).toBe(4);
  });

  it('sums feed in its own unit and never turns it into money', () => {
    const august = parseDateRange('2026-08-01', '2026-08-31');
    const dashboard = buildLivestockDashboard(baseInput(), august);
    expect(dashboard.periodFeedKg).toBe('11000.5');
    expect(dashboard.periodFeedLiters).toBe('320.75');
    expect(dashboard.periodFeedIssueCount).toBe(3);
  });

  it('reports births per cohort, and keeps every birth and death as its own dated row', () => {
    const august = parseDateRange('2026-08-01', '2026-08-31');
    const dashboard = buildLivestockDashboard(baseInput(), august);
    expect(dashboard.periodBirthsHeads).toBe(1);
    expect(dashboard.periodBirthEvents).toBe(1);

    const egp = dashboard.cohorts.find((row) => row.cohortId === 'c-egp');
    // The May birth is outside the period; the cumulative figure is not.
    expect(egp?.periodBirths).toBe(0);
    expect(egp?.periodMortalityByCause).toEqual([{ cause: 'DISEASE', heads: 2 }]);

    const log = dashboard.quantityLog;
    expect(log.map((entry) => entry.eventType)).toEqual(['BIRTH', 'MORTALITY', 'MORTALITY']);
    expect(log.every((entry) => entry.at.startsWith('2026-08'))).toBe(true);
    const death = log.find((entry) => entry.eventType === 'MORTALITY');
    expect(death?.causeCategory).toBe('WEATHER');
    expect(death?.disposalMethod).toBe('BURIAL');
    expect(death?.evidenceReference).toBe('EV-VET');
  });
});

describe('weight and daily gain', () => {
  it('derives a daily gain only from the read model comparable gain', () => {
    const dashboard = buildLivestockDashboard(baseInput(), ALL_TIME);
    const fed = dashboard.cohorts.find((row) => row.cohortId === 'c-egp');
    // 7200 kg over 50 days.
    expect(fed?.gainDays).toBe(50);
    expect(fed?.dailyGainKg).toBe('144.00');
    expect(fed?.latestWeight?.value).toBe('43200');
  });

  it('leaves the daily gain absent when the gain basis is not comparable', () => {
    const dashboard = buildLivestockDashboard(baseInput(), ALL_TIME);
    const other = dashboard.cohorts.find((row) => row.cohortId === 'c-omr');
    expect(other?.gainKg).toBeNull();
    expect(other?.dailyGainKg).toBeNull();
    expect(other?.fcrStatus).toBe('INSUFFICIENT_WEIGHT_EVENTS');
  });
});

describe('activity and disclosures', () => {
  it('lists the newest movement first and stays inside the period', () => {
    const august = parseDateRange('2026-08-01', '2026-08-31');
    const dashboard = buildLivestockDashboard(baseInput(), august);
    expect(dashboard.activity.length).toBeGreaterThan(0);
    const dates = dashboard.activity.map((item) => item.at);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(dates.some((date) => date.startsWith('2026-05'))).toBe(false);
  });

  it('states what it does not report, in the words the screen shows', () => {
    const dashboard = buildLivestockDashboard(baseInput(), ALL_TIME);
    const text = dashboard.disclosures.join(' ');
    expect(text).toContain('COGS');
    expect(text).toContain('أصل حيوي');
    expect(text).toContain('قابل للتوزيع');
    expect(text).toContain('لا جمع بين العملات');
  });
});

/* ----------------------------------------------------------------------- */
/* CSV                                                                      */
/* ----------------------------------------------------------------------- */

describe('the CSV export is the screen, in a spreadsheet', () => {
  const dashboard = buildLivestockDashboard(baseInput(), ALL_TIME);
  const csv = buildDashboardCsv(dashboard);

  it('starts with a BOM and CRLF rows so Excel reads Arabic', () => {
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('\r\n');
    expect(csv.split('\r\n')[0]).toContain('القسم');
  });

  it('carries the same figures, per currency, as plain ASCII numbers', () => {
    // Per-currency totals (60,500.00 EGP of cost; 1,380.000 OMR) and the
    // per-cohort cell, which keeps its own currency next to the amount.
    expect(csv).toContain('60500.00,EGP');
    expect(csv).toContain('1380.000,OMR');
    expect(csv).toContain('60500.00 EGP');
    expect(csv).toContain('35500.00');
    // Arabic-Indic digits would make every amount text in a spreadsheet.
    expect(csv).not.toMatch(/[٠-٩]/);
  });

  it('repeats the disclosures in the file', () => {    expect(csv).toContain('ما لا يقوله هذا التقرير');
    expect(csv).toContain('لا تكلفة بضاعة مباعة');
    expect(csv).toContain('لا جمع بين العملات');
  });

  it('carries every birth and death row, not only a total', () => {
    expect(csv).toContain('الواقعة');
    expect(csv).toContain('مرض');
    expect(csv).toContain('دفن');
    expect(csv).toContain('تفصيل مسجل');
  });

  it('escapes a field that would otherwise break the row', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('he said "no"')).toBe('"he said ""no"""');
    expect(csvField('line\nbreak')).toBe('"line\nbreak"');
    expect(csvField(null)).toBe('');
  });

  it('renders money as exact decimal text, never through a float', () => {
    expect(plainMoney('1254500000', 'EGP')).toBe('12545000.00');
    expect(plainMoney(5000000000n, 'OMR')).toBe('5000000.000');
    expect(plainMoney('123', 'ZZZ')).toBe('');
  });

  it('names the file after the applied period', () => {
    expect(dashboardCsvFilename(ALL_TIME)).toBe('livestock-dashboard-all-time.csv');
    expect(dashboardCsvFilename({ from: '2026-08-01', to: '2026-08-31' })).toBe(
      'livestock-dashboard-2026-08-01-to-2026-08-31.csv',
    );
  });
});

/* ----------------------------------------------------------------------- */
/* Source guards                                                            */
/* ----------------------------------------------------------------------- */

describe('the dashboard page keeps the money contract', () => {
  const page = readFileSync('src/app/(app)/livestock/page.tsx', 'utf8');
  const route = readFileSync('src/app/api/livestock-dashboard/export/route.ts', 'utf8');

  it('renders money through the canonical formatters only', () => {
    expect(page).toContain('presentRollup');
    expect(page).toContain('formatMinorUnits');
    expect(page).not.toMatch(/Number\(|parseFloat|parseInt|toFixed/);
    expect(page).not.toMatch(/_minor_units\)\s*,\s*0n/);
    expect(page).not.toMatch(/reduce\([\s\S]{0,80}_minor_units/);
  });

  it('never stamps a figure with a project reporting currency of its own choosing', () => {
    expect(page).not.toMatch(/formatMinorUnits\([^,]+,\s*project\.reporting_currency\)/);
  });

  it('offers the print and export affordances the report needs', () => {
    expect(page).toContain('PrintButton');
    expect(page).toContain('/api/livestock-dashboard/export');
    expect(page).toContain('تصدير CSV');
  });

  it('exports through the same builder the page renders', () => {
    expect(route).toContain('buildLivestockDashboard');
    expect(route).toContain('buildDashboardCsv');
    expect(route).toContain('loadLivestockDashboardInput');
    expect(route).toContain('text/csv');
  });
});

/* ----------------------------------------------------------------------- */
/* Preview harness coverage                                                 */
/* ----------------------------------------------------------------------- */

describe('the UI preview harness can render the farm dashboard', () => {
  const populated = fixtures.populated as Record<string, unknown[]>;
  const LIVESTOCK_READ_MODELS = [
    'livestock_cohorts_read',
    'livestock_cohort_quantity_rollforward',
    'livestock_quantity_events_read',
    'livestock_weight_events_read',
    'livestock_feed_issues_read',
    'livestock_feed_conversion_metrics',
    'livestock_cohort_cost_attributions_read',
    'livestock_cohort_results_read',
  ];

  it.each(LIVESTOCK_READ_MODELS)('%s is present and non-empty', (table) => {
    expect(populated[table], `${table} missing from fixtures.populated`).toBeTruthy();
    expect((populated[table] ?? []).length).toBeGreaterThan(0);
  });

  it('holds two livestock currencies so a wrong cross-currency total would be visible', () => {
    const rows = (populated.livestock_cohort_results_read ?? []) as { currency: string }[];
    expect(new Set(rows.map((row) => row.currency)).size).toBeGreaterThan(1);
  });

  it('carries a cohort whose gain basis is not comparable, so the absent figure renders', () => {
    const rows = (populated.livestock_feed_conversion_metrics ?? []) as { metric_status: string }[];
    expect(rows.some((row) => row.metric_status !== 'AVAILABLE')).toBe(true);
  });
});
