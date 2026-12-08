/**
 * The whole farm's money in one short block.
 *
 * Every figure here is read from the batch views that already exist — nothing
 * is computed a second way. The one exception is the company's share before a
 * batch closes: the close function takes it from the profit after recorded
 * costs, so the estimate uses the same profit and the percentage recorded on
 * the batch, and the caller must show it as an estimate. After a close the
 * recorded share wins and never changes.
 */

export const DEFAULT_COMPANY_SHARE_BPS = 2000;

export type FarmMoneyBatch = Readonly<{
  cohort_id: string;
  currency: string;
  cycle_status: string;
  money_in_minor_units: string | number | null;
  expenses_minor_units: string | number | null;
  revenue_recognized_minor_units: string | number | null;
  cash_balance_minor_units: string | number | null;
}>;

export type FarmMoneyPartner = Readonly<{
  cohort_id: string;
  currency: string;
  share_basis: string;
  share_bps: number | string | null;
  share_minor_units: string | number | null;
  closed_at: string | null;
}>;

export type FarmMoneySummary = Readonly<{
  batchCount: number;
  openBatchCount: number;
  moneyInMinor: bigint;
  expensesMinor: bigint;
  revenueMinor: bigint;
  balanceMinor: bigint;
  profitMinor: bigint;
  companyShareMinor: bigint;
  companyShareBps: number;
  /** True while any batch is open: the company figure is an estimate. */
  companyShareEstimated: boolean;
}>;

const minor = (value: string | number | null | undefined): bigint => {
  if (value === null || value === undefined || value === '') return 0n;
  return BigInt(String(value).split('.')[0] ?? '0');
};

const bpsOf = (value: number | string | null | undefined): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 10000 ? parsed : DEFAULT_COMPANY_SHARE_BPS;
};

const isCompanyRow = (row: FarmMoneyPartner) => row.share_basis === 'FIXED_PROFIT';

export function farmMoneySummary(
  batches: readonly FarmMoneyBatch[],
  partners: readonly FarmMoneyPartner[],
  currency: string,
): FarmMoneySummary {
  const mine = batches.filter((row) => row.currency === currency);
  const partnerRows = partners.filter((row) => row.currency === currency);
  let moneyInMinor = 0n;
  let expensesMinor = 0n;
  let revenueMinor = 0n;
  let balanceMinor = 0n;
  let profitMinor = 0n;
  let companyShareMinor = 0n;
  let companyShareEstimated = false;
  let companyShareBps = DEFAULT_COMPANY_SHARE_BPS;

  for (const batch of mine) {
    const expenses = minor(batch.expenses_minor_units);
    const revenue = minor(batch.revenue_recognized_minor_units);
    const profit = revenue > expenses ? revenue - expenses : 0n;
    moneyInMinor += minor(batch.money_in_minor_units);
    expensesMinor += expenses;
    revenueMinor += revenue;
    balanceMinor += minor(batch.cash_balance_minor_units);
    profitMinor += profit;

    const company = partnerRows.filter((row) => row.cohort_id === batch.cohort_id && isCompanyRow(row));
    const closed = batch.cycle_status === 'CLOSED';
    if (closed) {
      // The recorded split is the final word; it never gets recomputed here.
      for (const row of company) companyShareMinor += minor(row.share_minor_units);
      continue;
    }
    companyShareEstimated = true;
    const bps = company.length > 0 ? bpsOf(company[0].share_bps) : DEFAULT_COMPANY_SHARE_BPS;
    companyShareBps = bps;
    companyShareMinor += (profit * BigInt(bps)) / 10000n;
  }

  return {
    batchCount: mine.length,
    openBatchCount: mine.filter((row) => row.cycle_status !== 'CLOSED').length,
    moneyInMinor, expensesMinor, revenueMinor, balanceMinor, profitMinor,
    companyShareMinor, companyShareBps, companyShareEstimated,
  };
}
