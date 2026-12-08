/**
 * Batch financing and performance arithmetic, kept pure so the numbers on the
 * batch screen are testable without a database.
 *
 * The owner's model (WhatsApp/Facebook answers to investors, December 2026):
 * a participant pays a contribution, the batch is bought and fed out of that
 * money, and at the end of the cycle the profit is split — 20% to the company
 * for managing, 80% to the participants in proportion to what each paid.
 *
 * Two questions the screen has to answer from posted facts only:
 *   - is this batch's spending covered by what the participants actually paid?
 *   - how much of a partner's money is still capital, and how much is profit?
 */

const ZERO = 0n;

const toBig = (value: bigint | string | number): bigint =>
  typeof value === 'bigint' ? value : BigInt(value);

const round = (value: number, digits: number): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

export type FundingCoverageInput = Readonly<{
  moneyInMinor: bigint | string | number;
  expensesMinor: bigint | string | number;
}>;

export type FundingCoverage = Readonly<{
  moneyInMinor: bigint;
  expensesMinor: bigint;
  /** `NO_MONEY` means nobody has paid in yet, so there is nothing to judge. */
  status: 'NO_MONEY' | 'COVERED' | 'GAP';
  gapMinor: bigint;
  surplusMinor: bigint;
  /** Money in as a percentage of spending; null when nothing has been spent. */
  coverPct: number | null;
}>;

export function fundingCoverage(input: FundingCoverageInput): FundingCoverage {
  const moneyIn = toBig(input.moneyInMinor);
  const expenses = toBig(input.expensesMinor);
  const surplus = moneyIn - expenses;
  return {
    moneyInMinor: moneyIn,
    expensesMinor: expenses,
    status: moneyIn === ZERO ? 'NO_MONEY' : surplus >= ZERO ? 'COVERED' : 'GAP',
    gapMinor: surplus < ZERO ? -surplus : ZERO,
    surplusMinor: surplus > ZERO ? surplus : ZERO,
    coverPct: expenses === ZERO ? null : round(Number((moneyIn * 10000n) / expenses) / 100, 2),
  };
}

export type PartnerPositionInput = Readonly<{
  contributionMinor: bigint | string | number;
  /** Null until the batch is closed and shares are allocated. */
  shareMinor: bigint | string | number | null | undefined;
  withdrawnMinor: bigint | string | number;
  /** The batch's cost per head; null when no heads are registered yet. */
  headCostMinor: bigint | string | number | null | undefined;
}>;

export type PartnerPosition = Readonly<{
  contributionMinor: bigint;
  shareMinor: bigint | null;
  withdrawnMinor: bigint;
  /** Contribution still inside the batch (paid in minus withdrawn, never below zero). */
  capitalOutstandingMinor: bigint;
  /** What the partner is owed once closed: his contribution plus his profit share, minus what he took out. */
  totalDueMinor: bigint | null;
  /** How many heads his money bought, at the batch's cost per head. */
  headsEquivalent: number | null;
}>;

export function partnerPosition(input: PartnerPositionInput): PartnerPosition {
  const contribution = toBig(input.contributionMinor);
  const withdrawn = toBig(input.withdrawnMinor);
  const share =
    input.shareMinor === null || input.shareMinor === undefined ? null : toBig(input.shareMinor);
  const headCost =
    input.headCostMinor === null || input.headCostMinor === undefined
      ? null
      : toBig(input.headCostMinor);
  const outstanding = contribution - withdrawn;
  return {
    contributionMinor: contribution,
    shareMinor: share,
    withdrawnMinor: withdrawn,
    capitalOutstandingMinor: outstanding > ZERO ? outstanding : ZERO,
    totalDueMinor: share === null ? null : contribution + share - withdrawn,
    headsEquivalent:
      headCost !== null && headCost > ZERO
        ? round(Number((contribution * 1000n) / headCost) / 1000, 3)
        : null,
  };
}

export type PerformanceHeadInput = Readonly<{
  entryWeightKg: number | null;
  currentWeightKg: number | null;
  daysOnFeed: number | null;
}>;

export type BatchPerformanceInput = Readonly<{
  heads: ReadonlyArray<PerformanceHeadInput>;
  /** Feed and health spending on this batch — the cost of the weight gained. */
  feedAndHealthCostMinor: bigint | string | number;
  /** Everything the batch has cost so far, used for the break-even price. */
  totalCostMinor: bigint | string | number;
}>;

export type BatchPerformance = Readonly<{
  headsMeasured: number;
  gainKg: number | null;
  /** Average days on feed across the heads that have both weights. */
  days: number | null;
  /** Average daily gain per head, in kg. */
  adgKgPerHead: number | null;
  costPerKgGainedMinor: bigint | null;
  /** Cost so far over the live weight it bought: the price per kg that breaks even. */
  breakEvenPerKgMinor: bigint | null;
  liveWeightKg: number | null;
}>;

export function batchPerformance(input: BatchPerformanceInput): BatchPerformance {
  let gain = 0;
  let liveWeight = 0;
  let daysTotal = 0;
  let measured = 0;
  for (const head of input.heads) {
    if (head.entryWeightKg === null || head.currentWeightKg === null) continue;
    if (head.daysOnFeed === null || head.daysOnFeed <= 0) continue;
    gain += head.currentWeightKg - head.entryWeightKg;
    liveWeight += head.currentWeightKg;
    daysTotal += head.daysOnFeed;
    measured += 1;
  }
  if (measured === 0) {
    return {
      headsMeasured: 0,
      gainKg: null,
      days: null,
      adgKgPerHead: null,
      costPerKgGainedMinor: null,
      breakEvenPerKgMinor: null,
      liveWeightKg: null,
    };
  }
  const averageDays = daysTotal / measured;
  const feedAndHealth = toBig(input.feedAndHealthCostMinor);
  const totalCost = toBig(input.totalCostMinor);
  return {
    headsMeasured: measured,
    gainKg: round(gain, 3),
    days: round(averageDays, 1),
    adgKgPerHead: averageDays > 0 ? round(gain / averageDays / measured, 3) : null,
    costPerKgGainedMinor: gain > 0 ? BigInt(Math.round(Number(feedAndHealth) / gain)) : null,
    breakEvenPerKgMinor:
      liveWeight > 0 ? BigInt(Math.round(Number(totalCost) / liveWeight)) : null,
    liveWeightKg: round(liveWeight, 3),
  };
}

/** Days between two ISO dates (`YYYY-MM-DD`), never negative. */
export function daysBetween(fromIsoDate: string, toIsoDate: string): number | null {
  const from = Date.parse(`${fromIsoDate.slice(0, 10)}T00:00:00Z`);
  const to = Date.parse(`${toIsoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) return null;
  const days = Math.round((to - from) / 86_400_000);
  return days < 0 ? null : days;
}

/** What the owner tells investors: a participation starts at 100,000. */
export const MINIMUM_PARTICIPATION_MAJOR = 100_000n;

export function minimumParticipationMinor(decimals: number): bigint {
  return MINIMUM_PARTICIPATION_MAJOR * 10n ** BigInt(decimals);
}

/**
 * How much is still missing before a partner's total reaches the minimum. Zero
 * means the payment is fine; anything above zero is the shortfall to report.
 */
export function participationShortfall(input: Readonly<{
  partnerTotalAfterMinor: bigint | string | number;
  minimumMinor: bigint | string | number;
}>): bigint {
  const short = toBig(input.minimumMinor) - toBig(input.partnerTotalAfterMinor);
  return short > ZERO ? short : ZERO;
}
