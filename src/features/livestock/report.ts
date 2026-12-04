/**
 * Farm report — the period arithmetic behind
 * `/projects/[projectId]/livestock/report`.
 *
 * This module holds no new business rule. Every figure it returns is either
 * (a) a number the database already publishes on `livestock_cohort_results_read`
 * and `livestock_feed_conversion_metrics`, copied through unchanged, or
 * (b) a plain arithmetic window over recorded facts (an event inside the
 * selected dates), with the formula written next to it and shown on the page.
 *
 * Two rules keep it honest:
 *
 *  - Money is exact. Amounts stay bigint minor units and are totalled per
 *    currency through `totalsByCurrency`, never added across currencies.
 *  - A metric the evidence cannot support is `null` with a reason code, never
 *    a plausible-looking number. The average-daily-gain guards mirror the
 *    database's FCR view exactly (two COHORT_TOTAL weights, both evidenced, no
 *    quantity event between them, positive gain), because a gain measured on
 *    different bases is not a gain.
 *
 * The report never states a cost of goods sold, a biological-asset value, or a
 * distributable profit: those stay `NOT_GUESSED` /
 * `UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY` in the read model and are
 * carried through as statuses.
 */

import { totalsByCurrency, type CurrencyRollup } from '@/shared/money/by-currency';

/* ------------------------------------------------------------------------- */
/* Date range                                                                */
/* ------------------------------------------------------------------------- */

export type ReportRange = {
  /** Inclusive `YYYY-MM-DD`, empty string when the range is open. */
  readonly from: string;
  /** Inclusive `YYYY-MM-DD`, empty string when the range is open. */
  readonly to: string;
};

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Reads `?from=&to=` from the URL.
 *
 * A value that is not a calendar date is dropped rather than guessed at, so a
 * malformed link shows the whole history instead of silently reporting a
 * different period than the operator asked for. When both ends are given and
 * reversed, they are swapped: the operator meant the two dates, not nothing.
 */
export function readReportRange(searchParams: { from?: string; to?: string } | undefined): ReportRange {
  let from = (searchParams?.from ?? '').trim();
  let to = (searchParams?.to ?? '').trim();
  if (!ISO_DAY.test(from)) from = '';
  if (!ISO_DAY.test(to)) to = '';
  if (from && to && from > to) [from, to] = [to, from];
  return { from, to };
}

export function isRangeEmpty(range: ReportRange): boolean {
  return range.from === '' && range.to === '';
}

/**
 * The recorded date of a fact, compared as a calendar day.
 *
 * The app stores `effective_at` timestamps in UTC. Comparing their date part
 * avoids a midnight shift moving an event into the neighbouring day, and it is
 * what an operator reading "from 1 December to 31 December" means.
 */
export function dayOf(value: string | null | undefined): string {
  if (!value) return '';
  return value.slice(0, 10);
}

export function isWithinRange(value: string | null | undefined, range: ReportRange): boolean {
  const day = dayOf(value);
  if (!day) return false;
  if (range.from && day < range.from) return false;
  if (range.to && day > range.to) return false;
  return true;
}

/* ------------------------------------------------------------------------- */
/* Input rows (structural subsets of the read models)                        */
/* ------------------------------------------------------------------------- */

export type CohortResultRow = {
  cohort_id: string;
  cohort_reference: string;
  herd_name: string;
  species: string;
  purpose: string;
  lifecycle_state: string;
  opening_headcount: number;
  births: number;
  purchase_in: number;
  split_in: number;
  merge_in: number;
  mortality: number;
  sale_out: number;
  split_out: number;
  merge_out: number;
  unsold_live_quantity: number;
  recognized_revenue_minor_units: string;
  cash_collected_minor_units: string;
  attributed_operating_cost_minor_units: string;
  operating_result_to_date_minor_units: string;
  currency: string;
  cogs_status: string;
  biological_asset_value_status: string;
  unsold_live_quantity_value_status: string;
  closed_at: string | null;
};

export type QuantityEventRow = {
  cohort_id: string;
  event_type: string;
  quantity: number;
  effective_at: string;
  is_effective_as_of_now: boolean;
};

export type WeightEventRow = {
  cohort_id: string;
  effective_at: string;
  method: string;
  weight_value: string;
  weight_unit: string;
  evidence_reference: string | null;
};

export type FeedIssueRow = {
  cohort_id: string;
  quantity: string;
  unit: string;
  effective_at: string;
};

export type CostAttributionRow = {
  cohort_id: string;
  attributed_amount_minor_units: string;
  currency: string;
  cost_category: string;
  source_transaction_date: string | null;
  recorded_at: string;
  is_active: boolean;
};

/** One sale line, already joined to the date its revenue was recognized. */
export type RecognizedSaleLineRow = {
  cohort_id: string;
  line_amount_minor_units: string;
  currency: string;
  recognized_on: string;
};

export type FcrMetricRow = {
  cohort_id: string;
  previous_weight_at: string | null;
  latest_weight_at: string | null;
  weight_gain_kg: string | null;
  metric_status: string;
};

/** A control issue the database already raised for a cohort. */
export type FeedCostMetricRow = {
  cohort_id: string;
  currency: string;
  feed_cost_minor_units: string | null;
  weight_gain_kg: string | null;
  cost_per_kg_gain_minor_units: string | null;
  cost_status: string;
};

export type CostPerKgGain = {
  /** Feed cost per kg of gain, in the project currency. Null whenever the
   * database refused a ratio; `status` then says why. */
  readonly minorUnitsPerKg: number | null;
  readonly currency: string;
  readonly status: string;
  readonly feedCostMinorUnits: number | null;
  readonly weightGainKg: number | null;
};

/** A control issue the database already raised for a cohort. */
export type IntegrityIssueRow = {
  cohort_id: string;
  code: string;
  severity: string;
};

/* ------------------------------------------------------------------------- */
/* Average daily gain                                                        */
/* ------------------------------------------------------------------------- */

export type GainStatus =
  | 'AVAILABLE'
  | 'INSUFFICIENT_WEIGHT_EVENTS'
  | 'INCOMPARABLE_WEIGHT_BASIS'
  | 'INSUFFICIENT_EVIDENCE'
  | 'POPULATION_CHANGED'
  | 'NO_POSITIVE_WEIGHT_GAIN'
  | 'INSUFFICIENT_DAYS';

export type DailyGain = {
  /** Cohort total kg per day. Never a per-head figure: head count at the time
   * of each weighing is not stored, so dividing would be a guess. */
  readonly kgPerDay: number | null;
  readonly status: GainStatus;
  readonly fromDate: string | null;
  readonly toDate: string | null;
  readonly days: number | null;
  readonly gainKg: number | null;
};

const EMPTY_GAIN: DailyGain = {
  kgPerDay: null,
  status: 'INSUFFICIENT_WEIGHT_EVENTS',
  fromDate: null,
  toDate: null,
  days: null,
  gainKg: null,
};

function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${dayOf(from)}T00:00:00Z`);
  const end = Date.parse(`${dayOf(to)}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86_400_000);
}

/**
 * Cohort-level average daily gain over the selected window.
 *
 * Same guards as the database FCR view, applied to the two weighings that fall
 * inside the window. Anything the evidence cannot support returns a reason.
 */
export function dailyGain(
  weights: readonly WeightEventRow[],
  quantityEvents: readonly QuantityEventRow[],
  range: ReportRange,
): DailyGain {
  const inWindow = weights
    .filter((row) => row.weight_unit === 'KG' && isWithinRange(row.effective_at, range))
    .sort((a, b) => a.effective_at.localeCompare(b.effective_at));
  if (inWindow.length < 2) return EMPTY_GAIN;

  const first = inWindow[0];
  const last = inWindow[inWindow.length - 1];
  const base = { fromDate: dayOf(first.effective_at), toDate: dayOf(last.effective_at) };

  if (first.method !== 'COHORT_TOTAL' || last.method !== 'COHORT_TOTAL') {
    return { ...EMPTY_GAIN, ...base, status: 'INCOMPARABLE_WEIGHT_BASIS' };
  }
  if (!first.evidence_reference || !last.evidence_reference) {
    return { ...EMPTY_GAIN, ...base, status: 'INSUFFICIENT_EVIDENCE' };
  }
  const populationMoved = quantityEvents.some(
    (event) =>
      event.effective_at > first.effective_at && event.effective_at <= last.effective_at,
  );
  if (populationMoved) return { ...EMPTY_GAIN, ...base, status: 'POPULATION_CHANGED' };

  const gain = Number(last.weight_value) - Number(first.weight_value);
  if (!Number.isFinite(gain) || gain <= 0) {
    return { ...EMPTY_GAIN, ...base, status: 'NO_POSITIVE_WEIGHT_GAIN' };
  }
  const days = daysBetween(first.effective_at, last.effective_at);
  if (days < 1) return { ...EMPTY_GAIN, ...base, status: 'INSUFFICIENT_DAYS' };

  return {
    ...base,
    status: 'AVAILABLE',
    days,
    gainKg: round(gain, 2),
    kgPerDay: round(gain / days, 3),
  };
}

/** The read model's own last-two-weighings gain, expressed per day. */
export function dailyGainToDate(metric: FcrMetricRow | undefined): DailyGain {
  if (!metric || metric.metric_status !== 'AVAILABLE') return EMPTY_GAIN;
  const gain = Number(metric.weight_gain_kg);
  const days =
    metric.previous_weight_at && metric.latest_weight_at
      ? daysBetween(metric.previous_weight_at, metric.latest_weight_at)
      : 0;
  if (!Number.isFinite(gain) || gain <= 0 || days < 1) return EMPTY_GAIN;
  return {
    status: 'AVAILABLE',
    days,
    gainKg: round(gain, 2),
    kgPerDay: round(gain / days, 3),
    fromDate: dayOf(metric.previous_weight_at),
    toDate: dayOf(metric.latest_weight_at),
  };
}

/* ------------------------------------------------------------------------- */
/* Report                                                                    */
/* ------------------------------------------------------------------------- */

export type BatchReport = {
  cohortId: string;
  reference: string;
  herdName: string;
  species: string;
  purpose: string;
  lifecycleState: string;
  currency: string;
  closedAt: string | null;
  /** Head count now, from the read model's derived quantity. */
  currentHeadcount: number;
  /** Head count at the start of the window, derived from the events inside it. */
  openingHeadcount: number | null;
  /** HARD control codes the database raised for this cohort. A rate computed
   * over an unreconciled batch would be a confident wrong number. */
  hardIssueCodes: readonly string[];
  births: number;
  deaths: number;
  purchaseIn: number;
  saleOut: number;
  /** Deaths ÷ (opening + births + purchases + split/merge in), as a percentage. */
  mortalityRatePct: number | null;
  feedKg: number | null;
  nonKgFeedIssueCount: number;
  feedCost: readonly CurrencyRollup[];
  healthCost: readonly CurrencyRollup[];
  /** Animal purchase cost attributed to the batch. Part of the batch cost and result. */
  acquisitionCost: readonly CurrencyRollup[];
  /** Labor, facilities, transport and other attributed cost (not feed, health or acquisition). */
  otherCost: readonly CurrencyRollup[];
  costInPeriod: readonly CurrencyRollup[];
  revenueInPeriod: readonly CurrencyRollup[];
  resultInPeriod: readonly CurrencyRollup[];
  revenueToDateMinorUnits: string;
  costToDateMinorUnits: string;
  resultToDateMinorUnits: string;
  cashCollectedMinorUnits: string;
  cogsStatus: string;
  biologicalAssetValueStatus: string;
  unsoldLiveValueStatus: string;
  gainInPeriod: DailyGain;
  gainToDate: DailyGain;
  /** Feed cost per kg of gain over the same window as FCR. */
  costPerKgGain: CostPerKgGain;
};

export type FarmReport = {
  range: ReportRange;
  batches: readonly BatchReport[];
  totals: {
    headcount: number;
    openingHeadcount: number;
    births: number;
    deaths: number;
    purchaseIn: number;
    saleOut: number;
    mortalityRatePct: number | null;
    feedKg: number;
    nonKgFeedIssueCount: number;
    feedCost: readonly CurrencyRollup[];
    healthCost: readonly CurrencyRollup[];
    costInPeriod: readonly CurrencyRollup[];
    revenueInPeriod: readonly CurrencyRollup[];
    resultInPeriod: readonly CurrencyRollup[];
    /** Farm-level ratio: summed cost over summed gain of the batches that have
     * a ratio. Batches the database refused are counted, never guessed. */
    costPerKgGain: CostPerKgGain;
    costPerKgGainBatchesWithValue: number;
    costPerKgGainBatchesWithoutValue: number;
  };
  /** Head count now, by species, with the purpose split inside each species. */
  bySpecies: readonly {
    species: string;
    headcount: number;
    purposes: readonly { purpose: string; headcount: number }[];
  }[];
  /** Batches whose closed-to-date result is negative; the page leads with them. */
  negativeBatches: number;
};
export type FarmReportInput = {
  range: ReportRange;
  cohorts: readonly CohortResultRow[];
  quantityEvents: readonly QuantityEventRow[];
  weightEvents: readonly WeightEventRow[];
  feedIssues: readonly FeedIssueRow[];
  costAttributions: readonly CostAttributionRow[];
  recognizedSaleLines: readonly RecognizedSaleLineRow[];
  fcrMetrics: readonly FcrMetricRow[];
  feedCostMetrics?: readonly FeedCostMetricRow[];
  integrityIssues?: readonly IntegrityIssueRow[];
};

function round(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

const AMOUNT = /^-?\d+$/;

function amountOf(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return AMOUNT.test(value) ? value : null;
}

/** A cost row's economic date: the obligation's transaction date, else the
 * date the attribution was recorded. */
function costDate(row: CostAttributionRow): string {
  return row.source_transaction_date ?? row.recorded_at;
}

function sumRollups(parts: readonly (readonly CurrencyRollup[])[]): readonly CurrencyRollup[] {
  const buckets = new Map<string, { minorUnits: bigint; rowCount: number; presentable: boolean }>();
  for (const part of parts) {
    for (const rollup of part) {
      const bucket = buckets.get(rollup.currency) ?? {
        minorUnits: 0n,
        rowCount: 0,
        presentable: rollup.presentable,
      };
      bucket.minorUnits += rollup.minorUnits;
      bucket.rowCount += rollup.rowCount;
      bucket.presentable = bucket.presentable && rollup.presentable;
      buckets.set(rollup.currency, bucket);
    }
  }
  return [...buckets.entries()]
    .map(([currency, bucket]) => ({ currency, ...bucket }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

/** Revenue − cost, per currency, only where both sides exist in that currency. */
function subtractRollups(
  revenue: readonly CurrencyRollup[],
  cost: readonly CurrencyRollup[],
): readonly CurrencyRollup[] {
  const currencies = new Set([...revenue.map((r) => r.currency), ...cost.map((r) => r.currency)]);
  return [...currencies].sort((a, b) => a.localeCompare(b)).map((currency) => {
    const rev = revenue.find((r) => r.currency === currency);
    const exp = cost.find((r) => r.currency === currency);
    return {
      currency,
      minorUnits: (rev?.minorUnits ?? 0n) - (exp?.minorUnits ?? 0n),
      rowCount: (rev?.rowCount ?? 0) + (exp?.rowCount ?? 0),
      presentable: (rev?.presentable ?? true) && (exp?.presentable ?? true),
    };
  });
}

/** A metric row becomes a ratio only when the database marked it AVAILABLE and
 * both sides are present; every other case keeps the reason code. */
function costPerKgGainOf(
  row: FeedCostMetricRow | undefined,
): CostPerKgGain {
  if (!row) {
    return { minorUnitsPerKg: null, currency: '', status: 'NO_FEED_COST', feedCostMinorUnits: null, weightGainKg: null };
  }
  const cost = row.feed_cost_minor_units === null ? null : Number(row.feed_cost_minor_units);
  const gain = row.weight_gain_kg === null ? null : Number(row.weight_gain_kg);
  const ratio = row.cost_per_kg_gain_minor_units === null ? null : Number(row.cost_per_kg_gain_minor_units);
  const usable = row.cost_status === 'AVAILABLE'
    && ratio !== null && Number.isFinite(ratio)
    && cost !== null && Number.isFinite(cost)
    && gain !== null && Number.isFinite(gain) && gain > 0;
  return {
    minorUnitsPerKg: usable ? ratio : null,
    currency: row.currency,
    status: usable ? 'AVAILABLE' : row.cost_status,
    feedCostMinorUnits: usable ? cost : null,
    weightGainKg: usable ? gain : null,
  };
}

function rate(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return null;
  return round((numerator / denominator) * 100, 2);
}

export function buildFarmReport(input: FarmReportInput): FarmReport {
  const { range } = input;

  const eventsIn = input.quantityEvents.filter(
    (event) => event.is_effective_as_of_now && isWithinRange(event.effective_at, range),
  );
  const activeCosts = input.costAttributions.filter(
    (row) => row.is_active && isWithinRange(costDate(row), range),
  );
  const revenueLines = input.recognizedSaleLines.filter((row) =>
    isWithinRange(row.recognized_on, range),
  );
  const feedIssues = input.feedIssues.filter((row) => isWithinRange(row.effective_at, range));

  const batches: BatchReport[] = input.cohorts.map((cohort) => {
    const events = eventsIn.filter((event) => event.cohort_id === cohort.cohort_id);
    const count = (type: string) =>
      events.filter((event) => event.event_type === type).reduce((total, event) => total + event.quantity, 0);

    const births = count('BIRTH');
    const deaths = count('MORTALITY');
    const purchaseIn = count('PURCHASE_IN');
    const saleOut = count('SALE_OUT');
    const splitIn = count('SPLIT_IN');
    const mergeIn = count('MERGE_IN');
    const splitOut = count('SPLIT_OUT');
    const mergeOut = count('MERGE_OUT');

    // Opening for the window: today's derived count walked back over the
    // window's own events. Null when that walk produces an impossible
    // negative, which means the events do not reconcile and a rate would lie.
    const netInWindow = births + purchaseIn + splitIn + mergeIn - deaths - saleOut - splitOut - mergeOut;
    const derivedOpening = cohort.unsold_live_quantity - netInWindow;
    const openingHeadcount = derivedOpening >= 0 ? derivedOpening : null;

    const costs = activeCosts.filter((row) => row.cohort_id === cohort.cohort_id);
    const cohortFeed = feedIssues.filter((row) => row.cohort_id === cohort.cohort_id);
    const kgIssues = cohortFeed.filter((row) => row.unit === 'KG');
    const feedKg = kgIssues.length
      ? round(kgIssues.reduce((total, row) => total + Number(row.quantity), 0), 3)
      : null;

    const costRollup = (categories: readonly string[]) =>
      totalsByCurrency(
        costs.filter((row) => categories.includes(row.cost_category)),
        (row) => row.currency,
        (row) => row.attributed_amount_minor_units,
      ).totals;

    const revenue = totalsByCurrency(
      revenueLines.filter((row) => row.cohort_id === cohort.cohort_id),
      (row) => row.currency,
      (row) => amountOf(row.line_amount_minor_units),
    ).totals;
    const costInPeriod = totalsByCurrency(
      costs,
      (row) => row.currency,
      (row) => row.attributed_amount_minor_units,
    ).totals;

    const weights = input.weightEvents.filter((row) => row.cohort_id === cohort.cohort_id);
    const cohortQuantityEvents = input.quantityEvents.filter(
      (row) => row.cohort_id === cohort.cohort_id,
    );
    const hardIssueCodes = (input.integrityIssues ?? [])
      .filter((issue) => issue.cohort_id === cohort.cohort_id && issue.severity === 'HARD')
      .map((issue) => issue.code);

    return {
      cohortId: cohort.cohort_id,
      reference: cohort.cohort_reference,
      herdName: cohort.herd_name,
      species: cohort.species,
      purpose: cohort.purpose,
      lifecycleState: cohort.lifecycle_state,
      currency: cohort.currency,
      closedAt: cohort.closed_at,
      currentHeadcount: cohort.unsold_live_quantity,
      openingHeadcount,
      hardIssueCodes,
      births,
      deaths,
      purchaseIn,
      saleOut,
      mortalityRatePct:
        openingHeadcount === null || hardIssueCodes.length > 0
          ? null
          : rate(deaths, openingHeadcount + births + purchaseIn + splitIn + mergeIn),
      feedKg,
      nonKgFeedIssueCount: cohortFeed.length - kgIssues.length,
      feedCost: costRollup(['FEED']),
      healthCost: costRollup(['HEALTH']),
      acquisitionCost: costRollup(['ACQUISITION']),
      otherCost: costRollup(['LABOR', 'FACILITIES', 'TRANSPORT', 'OTHER']),
      costInPeriod,
      revenueInPeriod: revenue,
      resultInPeriod: subtractRollups(revenue, costInPeriod),
      revenueToDateMinorUnits: cohort.recognized_revenue_minor_units,
      costToDateMinorUnits: cohort.attributed_operating_cost_minor_units,
      resultToDateMinorUnits: cohort.operating_result_to_date_minor_units,
      cashCollectedMinorUnits: cohort.cash_collected_minor_units,
      cogsStatus: cohort.cogs_status,
      biologicalAssetValueStatus: cohort.biological_asset_value_status,
      unsoldLiveValueStatus: cohort.unsold_live_quantity_value_status,
      gainInPeriod: dailyGain(weights, cohortQuantityEvents, range),
      gainToDate: dailyGainToDate(input.fcrMetrics.find((row) => row.cohort_id === cohort.cohort_id)),
      costPerKgGain: costPerKgGainOf(input.feedCostMetrics?.find((row) => row.cohort_id === cohort.cohort_id)),
    };
  });

  const sum = (pick: (batch: BatchReport) => number) => batches.reduce((total, batch) => total + pick(batch), 0);
  const openings = batches.map((batch) => batch.openingHeadcount);
  const knownOpenings = openings.filter((value): value is number => value !== null);
  const openingTotal = knownOpenings.reduce((total, value) => total + value, 0);

  const headcountOf = (rows: readonly BatchReport[]) =>
    rows.reduce((total, batch) => total + batch.currentHeadcount, 0);
  const bySpecies = [...new Set(batches.map((batch) => batch.species))].sort((a, b) => a.localeCompare(b)).map((species) => {
    const ofSpecies = batches.filter((batch) => batch.species === species);
    return {
      species,
      headcount: headcountOf(ofSpecies),
      purposes: [...new Set(ofSpecies.map((batch) => batch.purpose))].sort((a, b) => a.localeCompare(b)).map((purpose) => ({
        purpose,
        headcount: headcountOf(ofSpecies.filter((batch) => batch.purpose === purpose)),
      })),
    };
  });

  const feedCost = sumRollups(batches.map((batch) => batch.feedCost));
  const costedBatches = batches.filter((batch) => batch.costPerKgGain.minorUnitsPerKg !== null);
  const costedFeed = costedBatches.reduce((total, batch) => total + (batch.costPerKgGain.feedCostMinorUnits ?? 0), 0);
  const costedGain = costedBatches.reduce((total, batch) => total + (batch.costPerKgGain.weightGainKg ?? 0), 0);
  const farmCostPerKgGain: CostPerKgGain = costedBatches.length > 0 && costedGain > 0
    ? {
      minorUnitsPerKg: Math.round(costedFeed / costedGain),
      currency: costedBatches[0]!.costPerKgGain.currency,
      status: 'AVAILABLE',
      feedCostMinorUnits: costedFeed,
      weightGainKg: costedGain,
    }
    : {
      minorUnitsPerKg: null,
      currency: batches[0]?.costPerKgGain.currency ?? '',
      status: batches.length === 0 ? 'NO_FEED_COST' : (batches[0]?.costPerKgGain.status ?? 'NO_FEED_COST'),
      feedCostMinorUnits: null,
      weightGainKg: null,
    };
  const healthCost = sumRollups(batches.map((batch) => batch.healthCost));
  const costInPeriod = sumRollups(batches.map((batch) => batch.costInPeriod));
  const revenueInPeriod = sumRollups(batches.map((batch) => batch.revenueInPeriod));
  const births = sum((batch) => batch.births);
  const deaths = sum((batch) => batch.deaths);
  const purchaseIn = sum((batch) => batch.purchaseIn);
  const knownOpeningsComplete = knownOpenings.length === batches.length;
  const noHardIssues = batches.every((batch) => batch.hardIssueCodes.length === 0);

  return {
    range,
    batches,
    totals: {
      headcount: sum((batch) => batch.currentHeadcount),
      openingHeadcount: openingTotal,
      births,
      deaths,
      purchaseIn,
      saleOut: sum((batch) => batch.saleOut),
      // Only stated when every batch reconciled, so a partial total cannot
      // masquerade as the farm's rate.
      mortalityRatePct: knownOpeningsComplete && noHardIssues ? rate(deaths, openingTotal + births + purchaseIn) : null,
      feedKg: round(
        batches.reduce((total, batch) => total + (batch.feedKg ?? 0), 0),
        3,
      ),
      nonKgFeedIssueCount: sum((batch) => batch.nonKgFeedIssueCount),
      feedCost,
      healthCost,
      costInPeriod,
      revenueInPeriod,
      resultInPeriod: subtractRollups(revenueInPeriod, costInPeriod),
      costPerKgGain: farmCostPerKgGain,
      costPerKgGainBatchesWithValue: costedBatches.length,
      costPerKgGainBatchesWithoutValue: batches.length - costedBatches.length,
    },
    bySpecies,
    negativeBatches: batches.filter((batch) => {
      const result = Number(batch.resultToDateMinorUnits);
      return Number.isFinite(result) && result < 0;
    }).length,
  };
}
