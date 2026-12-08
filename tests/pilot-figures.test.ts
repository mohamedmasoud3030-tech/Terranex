import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PILOT_FIGURE_OWNER,
  pilotBatchState,
  pilotHomeNumbers,
  pilotMoneyFigures,
  pilotSummaryFigures,
  type PilotBatchNumbers,
  type PilotFigure,
  type PilotScreen,
} from '@/app/(pilot)/pilot/figures';

/**
 * The pilot screens' numbers.
 *
 * Two promises are pinned here. First, the arithmetic: the money comes from the
 * same block the farm money screen uses, so profit is revenue minus recorded
 * costs (never negative), the company takes its recorded percentage of that
 * profit, and a closed batch keeps the share the close recorded. Second, the
 * placement: every figure has exactly one screen, and no pilot screen reads a
 * money column itself — otherwise the same number grows a second home.
 */

const batch = (over: Partial<PilotBatchNumbers> = {}): PilotBatchNumbers => ({
  cohort_id: 'cohort-1',
  currency: 'EGP',
  cycle_status: 'OPEN',
  live_heads: 97,
  sold_heads: 0,
  money_in_minor_units: '0',
  expenses_minor_units: '0',
  revenue_recognized_minor_units: '0',
  cash_balance_minor_units: '0',
  ...over,
});

describe('pilotHomeNumbers', () => {
  it('reads the owner three numbers off the batch he is looking at', () => {
    const home = pilotHomeNumbers(batch({
      live_heads: 97,
      expenses_minor_units: '1500000',
      cash_balance_minor_units: '2500000',
    }));
    expect(home.heads).toBe(97);
    expect(home.expensesMinor).toBe(1_500_000n);
    expect(home.cashLeftMinor).toBe(2_500_000n);
  });

  it('shows zero for a batch with nothing recorded instead of inventing a figure', () => {
    const home = pilotHomeNumbers(batch());
    expect(home.expensesMinor).toBe(0n);
    expect(home.cashLeftMinor).toBe(0n);
  });
});

describe('pilotBatchState', () => {
  it('carries what was sold and whether the cycle is still running', () => {
    expect(pilotBatchState({ sold_heads: 12, cycle_status: 'RUNNING' }))
      .toEqual({ soldHeads: 12, closed: false });
    expect(pilotBatchState({ sold_heads: 12, cycle_status: 'CLOSED' }))
      .toEqual({ soldHeads: 12, closed: true });
  });
});

describe('pilotMoneyFigures', () => {
  it('takes the company share from the profit after recorded costs', () => {
    const money = pilotMoneyFigures(
      batch({
        money_in_minor_units: '9000000',
        expenses_minor_units: '3000000',
        revenue_recognized_minor_units: '5000000',
        cash_balance_minor_units: '6000000',
      }),
      [],
      'EGP',
    );
    expect(money.moneyInMinor).toBe(9_000_000n);
    expect(money.revenueMinor).toBe(5_000_000n);
    expect(money.profitMinor).toBe(2_000_000n);
    // No company partner recorded yet, so the agreed 20% is the estimate.
    expect(money.companyShareBps).toBe(2000);
    expect(money.companyShareMinor).toBe(400_000n);
    expect(money.estimated).toBe(true);
  });

  it('never turns a loss into a share, and never pays the company out of capital', () => {
    const money = pilotMoneyFigures(
      batch({ expenses_minor_units: '7000000', revenue_recognized_minor_units: '2000000' }),
      [],
      'EGP',
    );
    expect(money.profitMinor).toBe(0n);
    expect(money.companyShareMinor).toBe(0n);
  });

  it('keeps the share the close recorded once the batch is closed', () => {
    const money = pilotMoneyFigures(
      batch({ cycle_status: 'CLOSED', expenses_minor_units: '3000000', revenue_recognized_minor_units: '5000000' }),
      [{
        cohort_id: 'cohort-1', currency: 'EGP', share_basis: 'FIXED_PROFIT', share_bps: 2000,
        share_minor_units: '350000', closed_at: '2026-12-08T00:00:00Z',
      }],
      'EGP',
    );
    expect(money.companyShareMinor).toBe(350_000n);
    expect(money.estimated).toBe(false);
  });

  it('ignores partners and money of another batch or currency', () => {
    const money = pilotMoneyFigures(
      batch({ expenses_minor_units: '1000000', revenue_recognized_minor_units: '3000000' }),
      [{
        cohort_id: 'cohort-2', currency: 'EGP', share_basis: 'FIXED_PROFIT', share_bps: 5000,
        share_minor_units: '900000', closed_at: null,
      }],
      'EGP',
    );
    expect(money.profitMinor).toBe(2_000_000n);
    expect(money.companyShareMinor).toBe(400_000n);
  });
});

describe('pilotSummaryFigures', () => {
  const head = (over: Partial<{ currentWeightKg: number | null; entryWeightKg: number | null; targetWeightKg: number | null; daysOnFeed: number | null; readiness: string }> = {}) => ({
    currentWeightKg: 50, entryWeightKg: 40, targetWeightKg: 60, daysOnFeed: 20, readiness: 'GROWING', ...over,
  });

  it('answers «مش كفاية بيانات» rather than averaging one or two heads', () => {
    const summary = pilotSummaryFigures([head(), head()], '2026-12-08', true);
    expect(summary.avgWeightKg).toBeNull();
    expect(summary.expectedSaleDate).toBeNull();
    expect(summary.weighedHeads).toBe(2);
  });

  it('averages the weights actually recorded and projects the sale date as an estimate', () => {
    const summary = pilotSummaryFigures(
      [head(), head({ currentWeightKg: 52 }), head({ currentWeightKg: 54 })],
      '2026-12-08',
      true,
    );
    expect(summary.avgWeightKg).toBe(52);
    expect(summary.weighedHeads).toBe(3);
    // The gains are 10, 12 and 14 kg over 20 days, so 0.6 kg a head a day.
    expect(summary.adgKgPerHead).toBe(0.6);
    // 8 kg left at 0.6 kg a day: fourteen days from the reported day.
    expect(summary.expectedSaleDate).toBe('2026-12-22');
    expect(summary.expectedSaleEstimated).toBe(true);
  });

  it('says the heads reached the target instead of projecting a past date', () => {
    const summary = pilotSummaryFigures(
      [head({ currentWeightKg: 62 }), head({ currentWeightKg: 63 }), head({ currentWeightKg: 64 })],
      '2026-12-08',
      true,
    );
    expect(summary.avgWeightKg).toBe(63);
    expect(summary.expectedSaleDate).toBeNull();
    expect(summary.reachedTarget).toBe(true);
  });

  it('projects no date at all when the owner never set a target weight', () => {
    // The head view answers a built-in 45 kg when the setting is missing. That
    // number is not his, so the summary refuses to build a date on it.
    const summary = pilotSummaryFigures(
      [head(), head({ currentWeightKg: 42 }), head({ currentWeightKg: 44 })],
      '2026-12-08',
      false,
    );
    expect(summary.needsTarget).toBe(true);
    expect(summary.expectedSaleDate).toBeNull();
    expect(summary.expectedSaleEstimated).toBe(false);
    expect(summary.reachedTarget).toBe(false);
    // The weight itself is still reported: that number is measured, not assumed.
    expect(summary.avgWeightKg).toBe(45.3);
    expect(summary.weighedHeads).toBe(3);
  });
});

/**
 * One figure, one screen. A screen that prints a figure it does not own fails
 * here, and so does a screen that reads a money column itself: the money may
 * only enter the pilot through `figures.ts`.
 */
const PILOT_PAGES: Record<PilotScreen, string> = {
  home: 'src/app/(pilot)/pilot/page.tsx',
  batch: 'src/app/(pilot)/pilot/batch/page.tsx',
  head: 'src/app/(pilot)/pilot/head/page.tsx',
  money: 'src/app/(pilot)/pilot/money/page.tsx',
  summary: 'src/app/(pilot)/pilot/summary/page.tsx',
};

const FIGURE_TOKEN: Record<PilotFigure, string> = {
  heads: 'home.heads',
  expenses: 'home.expensesMinor',
  cashLeft: 'home.cashLeftMinor',
  moneyIn: 'money.moneyInMinor',
  revenue: 'money.revenueMinor',
  profit: 'money.profitMinor',
  companyShare: 'money.companyShareMinor',
  soldHeads: 'state.soldHeads',
  cycleState: 'state.closed',
  avgWeight: 'summary.avgWeightKg',
  weighedHeads: 'summary.weighedHeads',
  expectedSale: 'summary.expectedSaleDate',
};

const pageSource = (screen: PilotScreen) => readFileSync(PILOT_PAGES[screen], 'utf8');

describe('each figure appears on exactly one pilot screen', () => {
  const figures = Object.keys(PILOT_FIGURE_OWNER) as PilotFigure[];

  it('declares every figure exactly once', () => {
    expect(figures).toHaveLength(12);
    expect(new Set(figures).size).toBe(12);
    expect(Object.keys(FIGURE_TOKEN).sort()).toEqual([...figures].sort());
  });

  it.each(figures)('%s is printed only on its own screen', (figure) => {
    const token = FIGURE_TOKEN[figure];
    const printing = (Object.keys(PILOT_PAGES) as PilotScreen[])
      .filter((screen) => pageSource(screen).includes(token));
    expect(printing).toEqual([PILOT_FIGURE_OWNER[figure]]);
  });

  it.each(Object.keys(PILOT_PAGES) as PilotScreen[])('%s reads no money column itself', (screen) => {
    const source = pageSource(screen);
    expect(source).not.toMatch(/_minor_units/);
    expect(source).not.toMatch(/\blive_heads\b/);
    expect(source).not.toMatch(/\bsold_heads\b/);
  });

  it('asks for the owner target weight instead of the view default', () => {
    const source = pageSource('summary');
    expect(source).toContain('getHeadCycleTargetWeightKg');
    expect(source).toContain('needsTarget');
  });

  it('sends every pilot money figure through the farm money block', () => {
    const source = readFileSync('src/app/(pilot)/pilot/figures.ts', 'utf8');
    expect(source).toContain("from '@/features/livestock/farm-money-summary'");
    expect(source).toContain('farmMoneySummary(');
    expect(source).toContain("from '@/features/livestock/farm-summary'");
    expect(source).toContain('farmSummary(');
  });
});
