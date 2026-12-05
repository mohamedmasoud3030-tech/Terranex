// Livestock farm dashboard — a presentation layer over the existing read models.
//
// This module derives NOTHING that a read model already states. Every figure
// below is either (a) copied from a read model column, (b) an exact integer
// count of rows, or (c) an arithmetic identity the read model's own contract
// already defines (a rate over the same population, a gain over a day count).
// It deliberately does not compute cost of goods sold, a biological-asset
// value, an allocatable/distributable profit, or any cross-currency total.
//
// Money stays exact: amounts arrive as bigint-as-text and are totalled through
// `totalsByCurrency`, which cannot produce a scalar across currencies. Feed is
// a physical quantity, not money, and is summed in its own unit (KG / LITER)
// as an exact scaled integer — never converted to a currency.
//
// The farm is summarised across every LIVESTOCK project in one organization,
// because one operating farm can legitimately be split into several projects
// (for example a fattening cycle and a breeding herd). Each row keeps its own
// project and its own currency.

import { totalsByCurrency, type CurrencyRollup } from '@/shared/money/by-currency';
import type { ProjectListItem } from '@/features/projects/queries';
import type {
  CohortRead,
  LivestockCohortResultRead,
  LivestockCostAttributionRead,
  LivestockSaleRead,
  MovementRead,
  QuantityEventRead,
  QuantityRollforwardRead,
  WeightEventRead,
} from './queries';
import type { FcrMetricRead, FeedIssueRead } from './operations-queries';

/* ----------------------------------------------------------------------- */
/* Dates                                                                    */
/* ----------------------------------------------------------------------- */

/** The operating timezone. A movement recorded at 22:30 UTC is the next day's
 * movement for the farm, so the filter must agree with the operator's day. */
const FARM_TIME_ZONE = 'Africa/Cairo';
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: FARM_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export type DateRange = {
  /** Inclusive first day, `YYYY-MM-DD`, or null for "from the beginning". */
  readonly from: string | null;
  /** Inclusive last day, `YYYY-MM-DD`, or null for "up to now". */
  readonly to: string | null;
};

export const ALL_TIME: DateRange = { from: null, to: null };

/** Accepts only a real `YYYY-MM-DD`; anything else is treated as "no bound"
 * rather than silently becoming a different period. */
export function parseDay(value: string | undefined | null): string | null {
  if (!value || !DATE_ONLY.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10) === value ? value : null;
}

export function parseDateRange(from?: string | null, to?: string | null): DateRange {
  return { from: parseDay(from), to: parseDay(to) };
}

export function describeRange(range: DateRange): string {
  if (!range.from && !range.to) return 'كل الفترة المسجلة';
  if (range.from && range.to) return `من ${range.from} إلى ${range.to}`;
  if (range.from) return `من ${range.from} حتى الآن`;
  return `حتى ${range.to}`;
}

/** The farm-local calendar day of a stored value.
 *
 * A date column (`2026-08-10`) is already a day and is returned unchanged; a
 * timestamp is converted to the operating timezone first. */
export function dayOf(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (DATE_ONLY.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return dayFormatter.format(parsed);
}

export function inRange(value: string | null | undefined, range: DateRange): boolean {
  const day = dayOf(value);
  if (!day) return false;
  if (range.from && day < range.from) return false;
  if (range.to && day > range.to) return false;
  return true;
}

/** Move a calendar day by a whole number of days. Exact UTC day arithmetic,
 * so a preset like "last 30 days" cannot drift across a DST boundary. */
export function shiftDay(day: string, deltaDays: number): string {
  const parsed = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(parsed)) return day;
  return new Date(parsed + deltaDays * 86_400_000).toISOString().slice(0, 10);
}

/** The last `days` calendar days ending today, in the farm's timezone. */
export function presetRange(days: number, now: Date = new Date()): DateRange {
  const today = dayOf(now.toISOString());
  if (!today) return ALL_TIME;
  return { from: shiftDay(today, -(days - 1)), to: today };
}

/** Whole days between two stored values, or null when either is unusable. */
export function wholeDaysBetween(from: string | null | undefined, to: string | null | undefined): number | null {
  const a = dayOf(from);
  const b = dayOf(to);
  if (!a || !b) return null;
  const start = Date.parse(`${a}T00:00:00Z`);
  const end = Date.parse(`${b}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  const days = Math.round((end - start) / 86_400_000);
  return days > 0 ? days : null;
}

/* ----------------------------------------------------------------------- */
/* Exact decimal quantities                                                 */
/* ----------------------------------------------------------------------- */

// Feed quantities are PostgreSQL `numeric` and arrive as text ("1200.000").
// They are physical quantities, not money, so they are summed here as exact
// scaled integers instead of going through the money module. No float touches
// them: `Number(...)` on a quantity is the same defect as on an amount.
const DECIMAL = /^-?\d+(?:\.\d+)?$/;

/** Quantity scale used for sums: thousandths of a unit. */
export const QUANTITY_SCALE = 3;

export function parseScaledDecimal(value: string | null | undefined, scale: number): bigint | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (!DECIMAL.test(trimmed)) return null;
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [whole, fraction = ''] = unsigned.split('.');
  // Truncate (never round) beyond the working scale so a sum can never gain
  // precision the source row did not carry.
  const padded = (fraction + '0'.repeat(scale)).slice(0, scale);
  const magnitude = BigInt(`${whole}${padded}`);
  return negative ? -magnitude : magnitude;
}

function trimTrailingZeros(text: string): string {
  if (!text.includes('.')) return text;
  const trimmed = text.replace(/0+$/, '').replace(/\.$/, '');
  return trimmed === '' || trimmed === '-' ? '0' : trimmed;
}

export function formatScaledDecimal(value: bigint, scale: number): string {
  return trimTrailingZeros(formatFixedDecimal(value, scale));
}

/** Same value, but keeping exactly `scale` decimals (`12500.00`, `480.000`).
 * Money in the CSV keeps a fixed scale so a spreadsheet reads a number, and
 * reads the same number of decimals in every row. */
export function formatFixedDecimal(value: bigint, scale: number): string {
  const negative = value < 0n;
  const magnitude = negative ? -value : value;
  const digits = magnitude.toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale);
  const text = scale === 0 ? whole : `${whole}.${fraction}`;
  return `${negative ? '-' : ''}${text}`;
}

/** Round-half-up of `numerator / denominator` at `outScale` decimals. */
function divideToScale(numerator: bigint, denominator: bigint, outScale: number): bigint | null {
  if (denominator === 0n) return null;
  const factor = 10n ** BigInt(outScale);
  return (2n * numerator * factor + denominator) / (2n * denominator);
}

/**
 * `value / divisor`, where `value` is already scaled by `inScale` and the
 * answer must come back at `outScale`. Written out because dividing a scaled
 * integer by a plain day count silently changes the unit otherwise.
 */
export function scaledRatio(value: bigint, inScale: number, divisor: number, outScale: number): bigint | null {
  if (divisor <= 0) return null;
  // `divideToScale` already multiplies by 10^outScale, so the denominator only
  // has to undo the value's own scale: value/10^inScale/divisor*10^outScale.
  return divideToScale(value, BigInt(divisor) * 10n ** BigInt(inScale), outScale);
}

/* ----------------------------------------------------------------------- */
/* Rates                                                                    */
/* ----------------------------------------------------------------------- */

/**
 * A mortality rate, expressed in tenths of a percent so the value stays an
 * integer all the way to the screen. `null` means the denominator is empty —
 * a rate over zero animals is not zero, it is unknown.
 */
export type Rate = { readonly tenthsOfPercent: bigint; readonly deaths: number; readonly population: number };

export function rateOf(deaths: number, population: number): Rate | null {
  if (population <= 0) return null;
  return {
    tenthsOfPercent: (2000n * BigInt(deaths) + BigInt(population)) / (2n * BigInt(population)),
    deaths,
    population,
  };
}

export function formatRate(rate: Rate | null): string {
  if (!rate) return '—';
  const tenths = rate.tenthsOfPercent;
  const whole = tenths / 10n;
  const fraction = tenths % 10n;
  return `${whole}.${fraction}%`;
}

/* ----------------------------------------------------------------------- */
/* Dashboard model                                                          */
/* ----------------------------------------------------------------------- */

export type DashboardInput = {
  readonly projects: readonly ProjectListItem[];
  readonly cohorts: readonly CohortRead[];
  readonly rollforward: readonly QuantityRollforwardRead[];
  readonly quantityEvents: readonly QuantityEventRead[];
  readonly weightEvents: readonly WeightEventRead[];
  readonly movements: readonly MovementRead[];
  readonly feedIssues: readonly FeedIssueRead[];
  readonly fcr: readonly FcrMetricRead[];
  readonly costAttributions: readonly LivestockCostAttributionRead[];
  readonly results: readonly LivestockCohortResultRead[];
  readonly sales: readonly LivestockSaleRead[];
};

export type CohortCost = { readonly currency: string; readonly minorUnits: bigint };

export type CohortSummary = {
  readonly cohortId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly projectReference: string;
  readonly cohortReference: string;
  readonly herdName: string;
  readonly species: string;
  readonly purpose: string;
  readonly lifecycleState: string;
  readonly isOpen: boolean;
  readonly openingHeadcount: number;
  readonly inflow: number;
  readonly outflow: number;
  readonly currentQuantity: number;
  readonly mortalityHeads: number;
  readonly mortalityRate: Rate | null;
  readonly periodMortalityHeads: number;
  readonly periodMortalityByCause: ReadonlyArray<{ readonly cause: string; readonly heads: number }>;
  /** Births recorded against the cohort, cumulative and inside the period. */
  readonly births: number;
  readonly periodBirths: number;
  /** Slaughter is its own class: it leaves the headcount but is never counted as mortality. */
  readonly slaughteredHeads: number;
  readonly periodSlaughterHeads: number;
  readonly latestWeight: {
    readonly value: string;
    readonly unit: string;
    readonly method: string;
    readonly meaning: string;
    readonly isEstimate: boolean;
    readonly effectiveAt: string;
  } | null;
  /** Total cohort weight gain between the two latest comparable weight events,
   * as stated by `livestock_feed_conversion_metrics`. */
  readonly gainKg: string | null;
  readonly gainDays: number | null;
  readonly dailyGainKg: string | null;
  readonly fcr: string | null;
  readonly fcrStatus: string;
  readonly periodFeedKg: string;
  readonly periodFeedLiters: string;
  readonly periodFeedIssueCount: number;
  readonly periodCost: readonly CohortCost[];
  readonly result: {
    readonly currency: string;
    readonly recognizedRevenueMinorUnits: string;
    readonly cashCollectedMinorUnits: string;
    readonly receivableOutstandingMinorUnits: string;
    readonly operatingCostMinorUnits: string;
    readonly acquisitionCostMinorUnits: string;
    readonly operatingResultMinorUnits: string;
    readonly unsoldLiveQuantity: number;
    readonly cogsStatus: string;
    readonly biologicalAssetValueStatus: string;
    readonly unsoldLiveQuantityValueStatus: string;
    readonly closedAt: string | null;
  } | null;
};

export type ActivityKind = 'QUANTITY' | 'WEIGHT' | 'FEED' | 'MOVEMENT' | 'SALE' | 'PURCHASE';

export type ActivityItem = {
  readonly kind: ActivityKind;
  readonly at: string;
  readonly projectName: string;
  readonly cohortReference: string;
  readonly label: string;
  readonly detail: string;
};

export type QuantityLogEntry = {
  readonly id: string;
  readonly at: string;
  readonly projectName: string;
  readonly cohortReference: string;
  readonly eventType: string;
  readonly eventLabel: string;
  readonly quantity: number;
  readonly causeCategory: string | null;
  readonly causeDetail: string | null;
  readonly disposalMethod: string | null;
  readonly evidenceReference: string | null;
};

export type LivestockDashboard = {
  readonly range: DateRange;
  readonly projectCount: number;
  readonly cohortCount: number;
  readonly openCohortCount: number;
  readonly headsNow: number;
  readonly cumulativeMortality: Rate | null;
  readonly periodMortalityHeads: number;
  readonly periodMortalityEvents: number;
  /** Births inside the period. A birth is a head that entered the cohort. */
  readonly periodBirthsHeads: number;
  readonly periodBirthEvents: number;
  readonly periodSlaughterHeads: number;
  readonly periodSlaughterEvents: number;
  readonly periodFeedKg: string;
  readonly periodFeedLiters: string;
  readonly periodFeedIssueCount: number;
  readonly periodWeightEventCount: number;
  readonly periodCost: readonly CurrencyRollup[];
  readonly periodAcquisitionCost: readonly CurrencyRollup[];
  readonly periodOperatingCost: readonly CurrencyRollup[];
  readonly resultByCurrency: readonly CurrencyRollup[];
  readonly revenueByCurrency: readonly CurrencyRollup[];
  readonly collectedByCurrency: readonly CurrencyRollup[];
  readonly receivableByCurrency: readonly CurrencyRollup[];
  readonly unparseableAmountRows: number;
  readonly cohorts: readonly CohortSummary[];
  readonly activity: readonly ActivityItem[];
  /** Every birth and mortality row of the period, unabbreviated: date, cohort,
   * quantity, cause and disposal. These two are the daily work, so the report
   * keeps them as individual facts rather than folding them into one number. */
  readonly quantityLog: readonly QuantityLogEntry[];
  /** Figures this dashboard cannot state, in the words the screen shows. */
  readonly disclosures: readonly string[];
};

const MORTALITY = 'MORTALITY';
const SLAUGHTER = 'SLAUGHTER';

function sumQuantity(rows: readonly { quantity: string | null }[]): { scaled: bigint; count: number } {
  let scaled = 0n;
  let count = 0;
  for (const row of rows) {
    const parsed = parseScaledDecimal(row.quantity, QUANTITY_SCALE);
    if (parsed === null) continue;
    scaled += parsed;
    count += 1;
  }
  return { scaled, count };
}

/**
 * Builds the dashboard from read-model rows that were already loaded.
 *
 * Pure: same rows and same range always produce the same numbers, which is
 * what lets the CSV export and the screen share one implementation.
 */
export function buildLivestockDashboard(input: DashboardInput, range: DateRange): LivestockDashboard {
  const projectById = new Map(input.projects.map((project) => [project.id, project]));
  const rollforwardByCohort = new Map(input.rollforward.map((row) => [row.cohort_id, row]));
  const resultByCohort = new Map(input.results.map((row) => [row.cohort_id, row]));
  const fcrByCohort = new Map(input.fcr.map((row) => [row.cohort_id, row]));

  const cohortByReference = new Map<string, CohortRead>();
  for (const cohort of input.cohorts) cohortByReference.set(cohort.id, cohort);

  const weightByCohort = new Map<string, WeightEventRead>();
  for (const event of input.weightEvents) {
    const current = weightByCohort.get(event.cohort_id);
    if (!current) {
      weightByCohort.set(event.cohort_id, event);
      continue;
    }
    const candidate = `${event.effective_at}|${event.recorded_at}`;
    const incumbent = `${current.effective_at}|${current.recorded_at}`;
    if (candidate > incumbent) weightByCohort.set(event.cohort_id, event);
  }

  const periodQuantityEvents = input.quantityEvents.filter((event) => inRange(event.effective_at, range));
  const periodWeightEvents = input.weightEvents.filter((event) => inRange(event.effective_at, range));
  const periodFeedIssues = input.feedIssues.filter((event) => inRange(event.effective_at, range));
  const periodMovements = input.movements.filter((event) => inRange(event.effective_at, range));
  const periodSales = input.sales.filter((sale) => inRange(sale.sale_date, range));

  // Cost attributions are the only operating-cost facts here. A reversed
  // attribution keeps its reversal row and `is_active = false`; only active
  // rows count, which is the read model's own contract.
  const activeAttributions = input.costAttributions.filter((row) => row.is_active);
  const periodAttributions = activeAttributions.filter((row) => inRange(row.source_transaction_date, range));
  const acquisitionAttributions = periodAttributions.filter((row) => row.cost_category === 'ACQUISITION');
  const operatingAttributions = periodAttributions.filter((row) => row.cost_category !== 'ACQUISITION');

  const costTotals = totalsByCurrency(periodAttributions, (row) => row.currency, (row) => row.attributed_amount_minor_units);
  const acquisitionTotals = totalsByCurrency(
    acquisitionAttributions,
    (row) => row.currency,
    (row) => row.attributed_amount_minor_units,
  );
  const operatingTotals = totalsByCurrency(
    operatingAttributions,
    (row) => row.currency,
    (row) => row.attributed_amount_minor_units,
  );

  const resultTotals = totalsByCurrency(input.results, (row) => row.currency, (row) => row.operating_result_to_date_minor_units);
  const revenueTotals = totalsByCurrency(input.results, (row) => row.currency, (row) => row.recognized_revenue_minor_units);
  const collectedTotals = totalsByCurrency(input.results, (row) => row.currency, (row) => row.cash_collected_minor_units);
  const receivableTotals = totalsByCurrency(input.results, (row) => row.currency, (row) => row.receivable_outstanding_minor_units);

  const periodFeed = sumQuantity(periodFeedIssues.filter((issue) => issue.unit === 'KG'));
  const periodFeedLiters = sumQuantity(periodFeedIssues.filter((issue) => issue.unit === 'LITER'));

  let headsNow = 0;
  let mortalityHeadsTotal = 0;
  let mortalityBaseTotal = 0;

  const cohorts: CohortSummary[] = input.cohorts.map((cohort) => {
    const project = projectById.get(cohort.project_id);
    const roll = rollforwardByCohort.get(cohort.id);
    const result = resultByCohort.get(cohort.id) ?? null;
    const fcr = fcrByCohort.get(cohort.id) ?? null;
    const weight = weightByCohort.get(cohort.id) ?? null;

    const openingHeadcount = roll?.opening_headcount ?? cohort.opening_headcount;
    const inflow = roll?.quantity_increase ?? 0;
    const outflow = roll?.quantity_decrease ?? 0;
    const currentQuantity = roll?.current_quantity ?? 0;
    const mortalityHeads = roll?.mortality ?? 0;
    // Population the mortality is measured against: everything that ever
    // entered the cohort (opening + births + purchases + splits/merges in).
    const population = openingHeadcount + inflow;
    const mortalityRate = rateOf(mortalityHeads, population);

    const isOpen = cohort.lifecycle_state === 'ACTIVE' && cohort.is_operational_as_of_now && currentQuantity > 0;
    if (isOpen) headsNow += currentQuantity;
    mortalityHeadsTotal += mortalityHeads;
    mortalityBaseTotal += population;

    const cohortFeed = periodFeedIssues.filter((issue) => issue.cohort_id === cohort.id);
    const cohortCostRows = periodAttributions.filter((row) => row.cohort_id === cohort.id);
    const cohortCost = totalsByCurrency(cohortCostRows, (row) => row.currency, (row) => row.attributed_amount_minor_units);

    const gainKgText = fcr?.weight_gain_kg ?? null;
    const gainDays = wholeDaysBetween(fcr?.previous_weight_at, fcr?.latest_weight_at);
    const gainScaled = parseScaledDecimal(gainKgText, QUANTITY_SCALE);
    const dailyGainValue =
      gainScaled !== null && gainDays !== null
        ? scaledRatio(gainScaled, QUANTITY_SCALE, gainDays, 2)
        : null;
    const dailyGain = dailyGainValue === null ? null : formatFixedDecimal(dailyGainValue, 2);

    const cohortPeriodEvents = periodQuantityEvents.filter((event) => event.cohort_id === cohort.id);
    const cohortMortalityEvents = cohortPeriodEvents.filter((event) => event.event_type === MORTALITY);
    const mortalityByCause = new Map<string, number>();
    for (const event of cohortMortalityEvents) {
      // A death with no recorded cause stays visible as "unknown" rather than
      // disappearing from the breakdown.
      const cause = event.cause_category ?? 'UNKNOWN';
      mortalityByCause.set(cause, (mortalityByCause.get(cause) ?? 0) + event.quantity);
    }

    return {
      cohortId: cohort.id,
      projectId: cohort.project_id,
      projectName: project?.name ?? cohort.project_id,
      projectReference: project?.internal_reference ?? '',
      cohortReference: cohort.cohort_reference,
      herdName: cohort.herd_name,
      species: cohort.species,
      purpose: cohort.purpose,
      lifecycleState: cohort.lifecycle_state,
      isOpen,
      openingHeadcount,
      inflow,
      outflow,
      currentQuantity,
      mortalityHeads,
      mortalityRate,
      periodMortalityHeads: cohortMortalityEvents.reduce((total, event) => total + event.quantity, 0),
      periodMortalityByCause: [...mortalityByCause.entries()]
        .map(([cause, heads]) => ({ cause, heads }))
        .sort((a, b) => b.heads - a.heads),
      births: roll?.births ?? 0,
      periodBirths: cohortPeriodEvents
        .filter((event) => event.event_type === 'BIRTH')
        .reduce((total, event) => total + event.quantity, 0),
      slaughteredHeads: input.quantityEvents
        .filter((event) => event.cohort_id === cohort.id && event.event_type === SLAUGHTER && event.is_effective_as_of_now)
        .reduce((total, event) => total + event.quantity, 0),
      periodSlaughterHeads: cohortPeriodEvents
        .filter((event) => event.event_type === SLAUGHTER)
        .reduce((total, event) => total + event.quantity, 0),
      latestWeight: weight
        ? {
            value: weight.weight_value,
            unit: weight.weight_unit,
            method: weight.method,
            meaning: weight.value_meaning,
            isEstimate: weight.is_estimate,
            effectiveAt: weight.effective_at,
          }
        : null,
      gainKg: gainKgText,
      gainDays,
      dailyGainKg: dailyGain,
      fcr: fcr?.fcr ?? null,
      fcrStatus: fcr?.metric_status ?? 'INSUFFICIENT_WEIGHT_EVENTS',
      periodFeedKg: formatScaledDecimal(
        sumQuantity(cohortFeed.filter((issue) => issue.unit === 'KG')).scaled,
        QUANTITY_SCALE,
      ),
      periodFeedLiters: formatScaledDecimal(
        sumQuantity(cohortFeed.filter((issue) => issue.unit === 'LITER')).scaled,
        QUANTITY_SCALE,
      ),
      periodFeedIssueCount: cohortFeed.length,
      periodCost: cohortCost.totals.map((total) => ({ currency: total.currency, minorUnits: total.minorUnits })),
      result: result
        ? {
            currency: result.currency,
            recognizedRevenueMinorUnits: result.recognized_revenue_minor_units,
            cashCollectedMinorUnits: result.cash_collected_minor_units,
            receivableOutstandingMinorUnits: result.receivable_outstanding_minor_units,
            operatingCostMinorUnits: result.attributed_operating_cost_minor_units,
            acquisitionCostMinorUnits: result.acquisition_attributed_cost_minor_units,
            operatingResultMinorUnits: result.operating_result_to_date_minor_units,
            unsoldLiveQuantity: result.unsold_live_quantity,
            cogsStatus: result.cogs_status,
            biologicalAssetValueStatus: result.biological_asset_value_status,
            unsoldLiveQuantityValueStatus: result.unsold_live_quantity_value_status,
            closedAt: result.closed_at,
          }
        : null,
    };
  });

  // Open cohorts first, then by project and reference, so the screen and the
  // CSV always list the same batches in the same order.
  cohorts.sort((a, b) => {
    if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
    const byProject = a.projectName.localeCompare(b.projectName, 'ar');
    return byProject !== 0 ? byProject : a.cohortReference.localeCompare(b.cohortReference, 'ar');
  });

  const activity: ActivityItem[] = [];
  for (const event of periodQuantityEvents) {
    const cohort = cohortByReference.get(event.cohort_id);
    activity.push({
      kind: 'QUANTITY',
      at: event.effective_at,
      projectName: projectById.get(event.project_id)?.name ?? '',
      cohortReference: event.cohort_reference,
      label: event.event_label,
      detail: `${event.quantity} رأس${cohort ? ` · ${cohort.herd_name}` : ''}`,
    });
  }
  for (const event of periodWeightEvents) {
    activity.push({
      kind: 'WEIGHT',
      at: event.effective_at,
      projectName: projectById.get(event.project_id)?.name ?? '',
      cohortReference: event.cohort_reference,
      label: 'تسجيل وزن',
      detail: `${event.weight_value} ${event.weight_unit}${event.is_estimate ? ' (تقديري)' : ''}`,
    });
  }
  for (const issue of periodFeedIssues) {
    activity.push({
      kind: 'FEED',
      at: issue.effective_at,
      projectName: projectById.get(issue.project_id)?.name ?? '',
      cohortReference: issue.cohort_reference,
      label: `علف — ${issue.feed_item_name}`,
      detail: `${issue.quantity} ${issue.unit === 'KG' ? 'كجم' : 'لتر'}`,
    });
  }
  for (const movement of periodMovements) {
    activity.push({
      kind: 'MOVEMENT',
      at: movement.effective_at,
      projectName: projectById.get(movement.project_id)?.name ?? '',
      cohortReference: movement.cohort_reference,
      label: 'نقل موقع/قطيع',
      detail: `${movement.source_site_name} → ${movement.destination_site_name}`,
    });
  }
  for (const sale of periodSales) {
    activity.push({
      kind: 'SALE',
      at: sale.sale_date,
      projectName: projectById.get(sale.project_id)?.name ?? '',
      cohortReference: `${sale.line_count} بند`,
      label: `بيع ${sale.sale_reference}`,
      detail: `${sale.total_quantity} رأس · ${sale.currency}`,
    });
  }
  activity.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

  const quantityLog: QuantityLogEntry[] = periodQuantityEvents
    .map((event) => ({
      id: event.id,
      at: event.effective_at,
      projectName: projectById.get(event.project_id)?.name ?? '',
      cohortReference: event.cohort_reference,
      eventType: event.event_type,
      eventLabel: event.event_label,
      quantity: event.quantity,
      causeCategory: event.cause_category,
      causeDetail: event.cause_detail,
      disposalMethod: event.disposal_method,
      evidenceReference: event.evidence_reference,
    }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

  return {
    range,
    projectCount: input.projects.length,
    cohortCount: cohorts.length,
    openCohortCount: cohorts.filter((cohort) => cohort.isOpen).length,
    headsNow,
    cumulativeMortality: rateOf(mortalityHeadsTotal, mortalityBaseTotal),
    periodMortalityHeads: periodQuantityEvents
      .filter((event) => event.event_type === MORTALITY)
      .reduce((total, event) => total + event.quantity, 0),
    periodMortalityEvents: periodQuantityEvents.filter((event) => event.event_type === MORTALITY).length,
    periodBirthsHeads: periodQuantityEvents
      .filter((event) => event.event_type === 'BIRTH')
      .reduce((total, event) => total + event.quantity, 0),
    periodBirthEvents: periodQuantityEvents.filter((event) => event.event_type === 'BIRTH').length,
    periodSlaughterHeads: periodQuantityEvents
      .filter((event) => event.event_type === SLAUGHTER)
      .reduce((total, event) => total + event.quantity, 0),
    periodSlaughterEvents: periodQuantityEvents.filter((event) => event.event_type === SLAUGHTER).length,
    periodFeedKg: formatScaledDecimal(periodFeed.scaled, QUANTITY_SCALE),
    periodFeedLiters: formatScaledDecimal(periodFeedLiters.scaled, QUANTITY_SCALE),
    periodFeedIssueCount: periodFeedIssues.length,
    periodWeightEventCount: periodWeightEvents.length,
    periodCost: costTotals.totals,
    periodAcquisitionCost: acquisitionTotals.totals,
    periodOperatingCost: operatingTotals.totals,
    resultByCurrency: resultTotals.totals,
    revenueByCurrency: revenueTotals.totals,
    collectedByCurrency: collectedTotals.totals,
    receivableByCurrency: receivableTotals.totals,
    unparseableAmountRows:
      costTotals.unparseableRowCount +
      acquisitionTotals.unparseableRowCount +
      operatingTotals.unparseableRowCount +
      resultTotals.unparseableRowCount +
      revenueTotals.unparseableRowCount +
      collectedTotals.unparseableRowCount +
      receivableTotals.unparseableRowCount,
    cohorts,
    activity: activity.slice(0, 40),
    quantityLog,
    disclosures: DASHBOARD_DISCLOSURES,
  };
}

/**
 * What this report deliberately does not state. Each line names a figure the
 * product has no approved basis for, so an owner reading the numbers cannot
 * mistake an operating figure for a profit.
 */
export const DASHBOARD_DISCLOSURES: ReadonlyArray<string> = [
  'لا تكلفة بضاعة مباعة (COGS): قراءة الدفعات تُرجع حالة «غير مُخمَّن»، ولا يحسب هذا التقرير بديلًا لها.',
  'لا تقييم لأصل حيوي: الرؤوس الحية غير المباعة تُعرض عددًا فقط، دون قيمة مالية.',
  'لا ربح قابل للتوزيع ولا استحقاق مستثمر: «النتيجة التشغيلية حتى الآن» إيراد مسجّل ناقص تكلفة منسوبة، وليست توزيعًا.',
  'لا جمع بين العملات: كل رقم معروض بعملته، ولا يُحوَّل ولا يُجمع عبر العملات (سياسة سعر الصرف غير محسومة).',
  'العلف كمية لا مبلغ: يُعرض بالكجم واللتر؛ وتكلفته تظهر فقط إن وُجدت منسوبة في التكاليف، فلا تُحتسب مرتين.',
  '«حتى الآن» ليست داخل الفترة: الأعداد والنتيجة التشغيلية حالة حالية، بينما التكلفة والعلف والنفوق والحركات تتبع الفترة المختارة.',
  'الذبح عملية مستقلة عن النفوق: بينقص عدد الرؤوس ويظهر في خانته، ولا يدخل في عدد النفوق ولا في معدل النفوق.',
  'معدل النفوق محسوب من مجموع ما دخل الدفعة (افتتاحي + ولادات + شراء + تقسيم/دمج داخل)، لا من العدد الحالي.',
  'الولادة تُسجَّل واقعة عدد على الدفعة، والدفعة المولودة تُفتح أو تُربط من شاشة المواقع والقطعان؛ هذه اللوحة تعرض الوقائع ولا تنشئ دفعات.',
];
