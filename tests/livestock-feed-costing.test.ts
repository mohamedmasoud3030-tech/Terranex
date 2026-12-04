import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  feedIssueRpcArguments,
} from '../src/features/livestock/operations-rpc';
import {
  feedIssueSchema,
  type FeedIssueInput,
} from '../src/features/livestock/operations-schema';
import { COST_PER_KG_STATUS_LABEL } from '../src/features/livestock/operations-labels';
import { livestockErrorMessage } from '../src/features/livestock/errors';
import {
  buildFarmReport,
  type CohortResultRow,
  type FarmReportInput,
  type FeedCostMetricRow,
} from '../src/features/livestock/report';

const read = (path: string) => readFileSync(path, 'utf8');
const formSource = read('src/app/(app)/projects/[projectId]/livestock/operations/forms.tsx');
const operationsPage = read('src/app/(app)/projects/[projectId]/livestock/operations/page.tsx');
const reportPage = read('src/app/(app)/projects/[projectId]/livestock/report/page.tsx');

const ORG = '11111111-1111-4111-8111-111111111111';
const PROJECT = '22222222-2222-4222-8222-222222222222';
const COHORT = '33333333-3333-4333-8333-333333333333';
const FEED_ITEM = '44444444-4444-4444-8444-444444444444';
const LINE = '55555555-5555-4555-8555-555555555555';

function feedIssueForm(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    organizationId: ORG,
    projectId: PROJECT,
    idempotencyKey: 'fc-test-key-0001',
    cohortId: COHORT,
    feedItemId: FEED_ITEM,
    quantity: '100',
    unit: 'KG',
    effectiveAt: '2026-12-01T08:00',
    issuedByName: 'عامل التغذية',
    unitPrice: '15.5',
    currency: 'egp',
    sourceJournalLineId: LINE,
    ...overrides,
  };
}

function parse(form: Record<string, string>): FeedIssueInput {
  const result = feedIssueSchema.safeParse(form);
  if (!result.success) throw new Error(result.error.issues[0]?.message ?? 'invalid');
  return result.data;
}

/* ------------------------------------------------------------------------- */
/* Issue schema: a valued issue needs a price, a currency and a posted source */
/* ------------------------------------------------------------------------- */

describe('feed issue costing input', () => {
  it('accepts a valued issue and normalises the currency to upper case', () => {
    const parsed = parse(feedIssueForm());
    expect(parsed.unitPrice).toBe('15.5');
    expect(parsed.currency).toBe('EGP');
    expect(parsed.sourceJournalLineId).toBe(LINE);
  });

  it('still accepts an uncosted issue (legacy operational record)', () => {
    const parsed = parse(feedIssueForm({ unitPrice: '', currency: '', sourceJournalLineId: '' }));
    expect(parsed.unitPrice ?? null).toBeNull();
    expect(parsed.sourceJournalLineId ?? null).toBeNull();
    expect(parsed.currency ?? null).toBeNull();
  });

  it('rejects a price without a posted cost source', () => {
    const result = feedIssueSchema.safeParse(feedIssueForm({ sourceJournalLineId: '' }));
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((issue) => issue.message.includes('معًا'))).toBe(true);
  });

  it('rejects a posted cost source without a price', () => {
    const result = feedIssueSchema.safeParse(feedIssueForm({ unitPrice: '' }));
    expect(result.success).toBe(false);
  });

  it('rejects a non-positive or malformed price', () => {
    expect(feedIssueSchema.safeParse(feedIssueForm({ unitPrice: '0' })).success).toBe(false);
    expect(feedIssueSchema.safeParse(feedIssueForm({ unitPrice: '-2' })).success).toBe(false);
    expect(feedIssueSchema.safeParse(feedIssueForm({ unitPrice: '12,5' })).success).toBe(false);
  });

  it('rejects a currency that is not three letters', () => {
    expect(feedIssueSchema.safeParse(feedIssueForm({ currency: 'EG' })).success).toBe(false);
  });
});

/* ------------------------------------------------------------------------- */
/* RPC arguments: money crosses the boundary in minor units                   */
/* ------------------------------------------------------------------------- */

describe('feed issue costing rpc arguments', () => {
  it('sends the price in minor units with its currency and source line', () => {
    const args = feedIssueRpcArguments(parse(feedIssueForm()));
    expect(args.p_unit_price_minor_units).toBe('1550');
    expect(args.p_currency).toBe('EGP');
    expect(args.p_source_journal_line_id).toBe(LINE);
  });

  it('sends nulls for an uncosted issue so the command stays backward compatible', () => {
    const args = feedIssueRpcArguments(
      parse(feedIssueForm({ unitPrice: '', currency: '', sourceJournalLineId: '' })),
    );
    expect(args.p_unit_price_minor_units).toBeNull();
    expect(args.p_currency).toBeNull();
    expect(args.p_source_journal_line_id).toBeNull();
  });
});

/* ------------------------------------------------------------------------- */
/* Database refusals reach the operator in Arabic                             */
/* ------------------------------------------------------------------------- */

describe('feed costing error messages', () => {
  it('explains a currency that is not the project currency', () => {
    expect(livestockErrorMessage('feed issue currency USD does not match project currency EGP'))
      .toContain('عملة المشروع');
  });

  it('explains a duplicate manual attribution', () => {
    expect(livestockErrorMessage('a manual FEED cost attribution of 40000 EGP already covers this batch on that source line'))
      .toContain('تحميل علف يدوي');
  });

  it('explains the posted source ceiling', () => {
    expect(livestockErrorMessage('livestock cohort cost attribution exceeds authoritative source amount'))
      .toContain('المتبقي');
  });

  it('explains the owner requirement', () => {
    expect(livestockErrorMessage('feed issue costing requires an organization owner'))
      .toContain('مالك المنظمة');
  });
});

/* ------------------------------------------------------------------------- */
/* Cost per kg of gain: a ratio only from a complete-evidence window          */
/* ------------------------------------------------------------------------- */

const NO_MOVEMENT = {
  births: 0, purchase_in: 0, split_in: 0, merge_in: 0,
  mortality: 0, sale_out: 0, split_out: 0, merge_out: 0,
} as const;
const ZERO_MONEY = {
  recognized_revenue_minor_units: '0',
  cash_collected_minor_units: '0',
  attributed_operating_cost_minor_units: '0',
  operating_result_to_date_minor_units: '0',
} as const;
const UNVALUED = 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY';

function cohort(overrides: Partial<CohortResultRow> = {}): CohortResultRow {
  return {
    cohort_id: 'c1',
    cohort_reference: 'دفعة-١',
    herd_name: 'قطيع التسمين',
    species: 'CATTLE',
    purpose: 'MEAT',
    lifecycle_state: 'ACTIVE',
    opening_headcount: 10,
    unsold_live_quantity: 10,
    currency: 'EGP',
    cogs_status: 'NOT_GUESSED',
    biological_asset_value_status: UNVALUED,
    unsold_live_quantity_value_status: UNVALUED,
    closed_at: null,
    ...NO_MOVEMENT,
    ...ZERO_MONEY,
    ...overrides,
  };
}

function metric(overrides: Partial<FeedCostMetricRow> = {}): FeedCostMetricRow {
  return {
    cohort_id: 'c1',
    currency: 'EGP',
    feed_cost_minor_units: '150000',
    weight_gain_kg: '50',
    cost_per_kg_gain_minor_units: '3000',
    cost_status: 'AVAILABLE',
    ...overrides,
  };
}

function report(overrides: Partial<FarmReportInput> = {}) {
  return buildFarmReport({
    range: { from: '', to: '' },
    cohorts: [cohort()],
    quantityEvents: [],
    weightEvents: [],
    feedIssues: [],
    costAttributions: [],
    recognizedSaleLines: [],
    fcrMetrics: [],
    feedCostMetrics: [metric()],
    ...overrides,
  });
}

describe('cost per kg of gain', () => {
  it('reports the ratio when the database marked the window complete', () => {
    const built = report();
    expect(built.batches[0]?.costPerKgGain.minorUnitsPerKg).toBe(3000);
    expect(built.batches[0]?.costPerKgGain.status).toBe('AVAILABLE');
    expect(built.totals.costPerKgGain.minorUnitsPerKg).toBe(3000);
    expect(built.totals.costPerKgGainBatchesWithValue).toBe(1);
    expect(built.totals.costPerKgGainBatchesWithoutValue).toBe(0);
  });

  it('never states a ratio for a status other than AVAILABLE', () => {
    const built = report({
      feedCostMetrics: [metric({ cost_status: 'INCOMPLETE_FEED_VALUATION', cost_per_kg_gain_minor_units: null })],
    });
    expect(built.batches[0]?.costPerKgGain.minorUnitsPerKg).toBeNull();
    expect(built.batches[0]?.costPerKgGain.status).toBe('INCOMPLETE_FEED_VALUATION');
    expect(COST_PER_KG_STATUS_LABEL.INCOMPLETE_FEED_VALUATION).toContain('بلا سعر كيلو');
  });

  it('keeps a refused batch out of the farm total and counts it', () => {
    const built = report({
      cohorts: [cohort(), cohort({ cohort_id: 'c2', cohort_reference: 'دفعة-٢' })],
      feedCostMetrics: [
        metric(),
        metric({ cohort_id: 'c2', cost_status: 'NO_FEED_COST', feed_cost_minor_units: null, cost_per_kg_gain_minor_units: null }),
      ],
    });
    expect(built.totals.costPerKgGain.minorUnitsPerKg).toBe(3000);
    expect(built.totals.costPerKgGainBatchesWithValue).toBe(1);
    expect(built.totals.costPerKgGainBatchesWithoutValue).toBe(1);
  });

  it('refuses a ratio when the gain is zero even if the row claims availability', () => {
    const built = report({
      feedCostMetrics: [metric({ weight_gain_kg: '0', cost_per_kg_gain_minor_units: '999' })],
    });
    expect(built.batches[0]?.costPerKgGain.minorUnitsPerKg).toBeNull();
  });

  it('reports NO_FEED_COST when the project has no cost metric row at all', () => {
    const built = report({ feedCostMetrics: [] });
    expect(built.batches[0]?.costPerKgGain.minorUnitsPerKg).toBeNull();
    expect(built.batches[0]?.costPerKgGain.status).toBe('NO_FEED_COST');
    expect(built.totals.costPerKgGain.minorUnitsPerKg).toBeNull();
  });

  it('sums cost and gain across the batches that do have a ratio', () => {
    const built = report({
      cohorts: [cohort(), cohort({ cohort_id: 'c2', cohort_reference: 'دفعة-٢' })],
      feedCostMetrics: [
        metric(),
        metric({ cohort_id: 'c2', feed_cost_minor_units: '50000', weight_gain_kg: '10', cost_per_kg_gain_minor_units: '5000' }),
      ],
    });
    // 200000 minor units over 60 kg of gain, not an average of the two ratios.
    expect(built.totals.costPerKgGain.minorUnitsPerKg).toBe(3333);
  });
});

/* ------------------------------------------------------------------------- */
/* Surfaces: the operator can see and enter the value                        */
/* ------------------------------------------------------------------------- */

describe('feed costing surfaces', () => {
  it('the issue form asks for a price, a currency and a posted cost source', () => {
    expect(formSource).toContain('name="unitPrice"');
    expect(formSource).toContain('name="currency"');
    expect(formSource).toContain('name="sourceJournalLineId"');
    expect(formSource).toContain('available_amount_minor_units');
  });

  it('the operations page shows cost per kg of gain with a status label', () => {
    expect(operationsPage).toContain('تكلفة الكيلو المكتسب');
    expect(operationsPage).toContain('getFeedCostMetrics');
    expect(operationsPage).toContain('COST_PER_KG_STATUS_LABEL');
  });

  it('the farm report shows cost per kg of gain and its excluded batches', () => {
    expect(reportPage).toContain('تكلفة الكيلو المكتسب');
    expect(reportPage).toContain('costPerKgGainBatchesWithoutValue');
    expect(reportPage).toContain('COST_PER_KG_STATUS_LABEL');
  });

  it('the old claim that a feed issue carries no cost is gone', () => {
    expect(formSource).not.toContain('لا يُفترض رصيد مخزون أو تكلفة أو مورد');
  });
});
