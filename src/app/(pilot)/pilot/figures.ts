import {
  farmMoneySummary,
  type FarmMoneyBatch,
  type FarmMoneyPartner,
} from '@/features/livestock/farm-money-summary';
import { farmSummary, type SummaryHead } from '@/features/livestock/farm-summary';

/**
 * Every number the pilot screens show, and the one screen that shows it.
 *
 * Mohamed's rule after the simplification round: a figure appears once. The
 * home screen keeps his three numbers (heads, spent, left); the money screen
 * carries the four the home does not (what came in, the revenue, the profit,
 * the company's share); the batch screen carries what was sold and whether the
 * batch is still running; the summary carries the two the owner asks next
 * (average weight, expected sale). `tests/pilot-figures.test.ts` fails if a
 * screen prints a figure it does not own, and if any screen reads a money
 * column itself instead of going through this module.
 *
 * Nothing here computes a figure a second way: the money comes from
 * `farmMoneySummary` (the same block the farm's money screen uses) and the
 * weights from `farmSummary` (the same block the cycle screen uses).
 */
export type PilotScreen = 'home' | 'batch' | 'head' | 'money' | 'summary';

export const PILOT_FIGURE_OWNER = {
  heads: 'home',
  expenses: 'home',
  cashLeft: 'home',
  moneyIn: 'money',
  revenue: 'money',
  profit: 'money',
  companyShare: 'money',
  soldHeads: 'batch',
  cycleState: 'batch',
  avgWeight: 'summary',
  weighedHeads: 'summary',
  expectedSale: 'summary',
} as const satisfies Record<string, PilotScreen>;

export type PilotFigure = keyof typeof PILOT_FIGURE_OWNER;

export type PilotBatchNumbers = FarmMoneyBatch & Readonly<{
  live_heads: number;
  sold_heads: number;
}>;

const minor = (value: string | number | null | undefined): bigint => {
  if (value === null || value === undefined || value === '') return 0n;
  return BigInt(String(value).split('.')[0] ?? '0');
};

export type PilotHomeNumbers = Readonly<{
  heads: number;
  expensesMinor: bigint;
  cashLeftMinor: bigint;
}>;

/** The owner's three numbers: how many heads, what has been spent, what is left. */
export function pilotHomeNumbers(batch: PilotBatchNumbers): PilotHomeNumbers {
  return {
    heads: batch.live_heads,
    expensesMinor: minor(batch.expenses_minor_units),
    cashLeftMinor: minor(batch.cash_balance_minor_units),
  };
}

export type PilotBatchState = Readonly<{ soldHeads: number; closed: boolean }>;

/** What the batch screen owns: heads already sold and whether the cycle is closed. */
export function pilotBatchState(
  batch: Readonly<{ sold_heads: number; cycle_status: string }>,
): PilotBatchState {
  return { soldHeads: batch.sold_heads, closed: batch.cycle_status === 'CLOSED' };
}

export type PilotMoneyFigures = Readonly<{
  moneyInMinor: bigint;
  revenueMinor: bigint;
  profitMinor: bigint;
  companyShareMinor: bigint;
  companyShareBps: number;
  /** True while the batch is open: profit and the company share are estimates. */
  estimated: boolean;
}>;

/**
 * The four money figures the home screen does not carry. The company share
 * before a close is the same estimate the farm money block uses — the recorded
 * percentage over the profit after recorded costs — and it is flagged until the
 * batch closes and the recorded split replaces it.
 */
export function pilotMoneyFigures(
  batch: PilotBatchNumbers,
  partners: readonly FarmMoneyPartner[],
  currency: string,
): PilotMoneyFigures {
  const mine = partners.filter((partner) => partner.cohort_id === batch.cohort_id);
  const summary = farmMoneySummary([batch], mine, currency);
  return {
    moneyInMinor: summary.moneyInMinor,
    revenueMinor: summary.revenueMinor,
    profitMinor: summary.profitMinor,
    companyShareMinor: summary.companyShareMinor,
    companyShareBps: summary.companyShareBps,
    estimated: summary.companyShareEstimated,
  };
}

export type PilotSummaryFigures = Readonly<{
  avgWeightKg: number | null;
  weighedHeads: number;
  expectedSaleDate: string | null;
  expectedSaleEstimated: boolean;
  targetWeightKg: number | null;
  adgKgPerHead: number | null;
  /** True when the heads already carry the target weight, so no date is projected. */
  reachedTarget: boolean;
  /** True when the owner has not set a target weight, so no date may be projected. */
  needsTarget: boolean;
}>;

/**
 * The two numbers the summary owns: how heavy the heads are and when they leave.
 *
 * The sale date needs a target weight the owner actually set. Without one the
 * head view falls back to a built-in 45 kg — a number that belongs to no one —
 * so this refuses to project a date until a target is recorded, instead of
 * telling him a date built on a stranger's assumption.
 */
export function pilotSummaryFigures(
  heads: readonly SummaryHead[],
  today: string,
  targetRecorded: boolean,
): PilotSummaryFigures {
  const summary = farmSummary(heads, today);
  if (!targetRecorded) {
    return {
      avgWeightKg: summary.avgWeightKg,
      weighedHeads: summary.weighedCount,
      expectedSaleDate: null,
      expectedSaleEstimated: false,
      targetWeightKg: null,
      adgKgPerHead: summary.adgKgPerHead,
      reachedTarget: false,
      needsTarget: true,
    };
  }
  return {
    avgWeightKg: summary.avgWeightKg,
    weighedHeads: summary.weighedCount,
    expectedSaleDate: summary.expectedSaleDate,
    expectedSaleEstimated: summary.expectedSaleEstimated,
    targetWeightKg: summary.targetWeightKg,
    adgKgPerHead: summary.adgKgPerHead,
    reachedTarget: summary.avgWeightKg !== null
      && summary.targetWeightKg !== null
      && summary.avgWeightKg >= summary.targetWeightKg,
    needsTarget: false,
  };
}
