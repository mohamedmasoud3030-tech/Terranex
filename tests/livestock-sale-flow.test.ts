import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  averageWeightPerHeadKg,
  computeSaleFlowAmounts,
  sellCohortRpcArguments,
} from '../src/features/livestock/sale-flow';
import { livestockSellCohortSchema } from '../src/features/livestock/schema';
import { livestockErrorMessage } from '../src/features/livestock/errors';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const base = {
  organizationId: id(1),
  projectId: id(2),
  idempotencyKey: 'ls-sell-key-0001',
  cohortId: id(3),
  buyerPartyId: id(4),
  saleReference: 'INV-1',
  saleDate: '2026-12-01',
  quantity: '10',
  unitPrice: '8000.50',
  totalWeightKg: '4500.5',
  paymentMode: 'CASH',
  cashAccountId: id(5),
  currency: 'EGP',
  evidenceReference: 'إذن تسليم 1',
};

describe('computeSaleFlowAmounts', () => {
  it('cash collects the full total', () => {
    const r = computeSaleFlowAmounts({ quantity: 10, unitPriceMinor: 800050n, mode: 'CASH' });
    expect(r).toEqual({ totalMinor: 8000500n, collectedMinor: 8000500n, outstandingMinor: 0n });
  });
  it('credit leaves the whole total as receivable', () => {
    const r = computeSaleFlowAmounts({ quantity: 5, unitPriceMinor: 900000n, mode: 'CREDIT' });
    expect(r.collectedMinor).toBe(0n);
    expect(r.outstandingMinor).toBe(4500000n);
  });
  it('partial splits and rejects zero or full amounts', () => {
    const r = computeSaleFlowAmounts({ quantity: 3, unitPriceMinor: 1000000n, mode: 'PARTIAL', collectedMinor: 1200000n });
    expect(r.outstandingMinor).toBe(1800000n);
    for (const collectedMinor of [0n, 3000000n, 4000000n]) {
      expect(() => computeSaleFlowAmounts({ quantity: 3, unitPriceMinor: 1000000n, mode: 'PARTIAL', collectedMinor })).toThrow();
    }
  });
  it('rejects non-positive quantity or price', () => {
    expect(() => computeSaleFlowAmounts({ quantity: 0, unitPriceMinor: 1n, mode: 'CASH' })).toThrow();
    expect(() => computeSaleFlowAmounts({ quantity: 1, unitPriceMinor: 0n, mode: 'CASH' })).toThrow();
  });
});

describe('averageWeightPerHeadKg', () => {
  it('computes exact decimal average', () => {
    expect(averageWeightPerHeadKg('4500.5', 10)).toBe('450.05');
    expect(averageWeightPerHeadKg('900', 3)).toBe('300');
  });
  it('returns null for bad input', () => {
    expect(averageWeightPerHeadKg('', 3)).toBeNull();
    expect(averageWeightPerHeadKg('100', 0)).toBeNull();
    expect(averageWeightPerHeadKg('abc', 2)).toBeNull();
  });
});

describe('livestockSellCohortSchema', () => {
  it('accepts a cash sale', () => {
    expect(livestockSellCohortSchema.safeParse(base).success).toBe(true);
  });
  it('requires weight', () => {
    expect(livestockSellCohortSchema.safeParse({ ...base, totalWeightKg: '' }).success).toBe(false);
    expect(livestockSellCohortSchema.safeParse({ ...base, totalWeightKg: '0' }).success).toBe(false);
  });
  it('cash and partial need a treasury account; credit does not', () => {
    expect(livestockSellCohortSchema.safeParse({ ...base, cashAccountId: '' }).success).toBe(false);
    expect(livestockSellCohortSchema.safeParse({ ...base, paymentMode: 'CREDIT', cashAccountId: '' }).success).toBe(true);
  });
  it('partial needs a collected amount', () => {
    expect(livestockSellCohortSchema.safeParse({ ...base, paymentMode: 'PARTIAL' }).success).toBe(false);
    expect(livestockSellCohortSchema.safeParse({ ...base, paymentMode: 'PARTIAL', collectedAmount: '100' }).success).toBe(true);
  });
  it('rejects bad quantity, price and missing evidence', () => {
    expect(livestockSellCohortSchema.safeParse({ ...base, quantity: '0' }).success).toBe(false);
    expect(livestockSellCohortSchema.safeParse({ ...base, unitPrice: '-1' }).success).toBe(false);
    expect(livestockSellCohortSchema.safeParse({ ...base, evidenceReference: '' }).success).toBe(false);
  });
});

describe('sellCohortRpcArguments', () => {
  it('maps to exact minor units and drops treasury for credit', () => {
    const parsed = livestockSellCohortSchema.parse(base);
    const cash = sellCohortRpcArguments(parsed, 'EGP');
    expect(cash.p_unit_price_minor_units).toBe('800050');
    expect(cash.p_quantity).toBe(10);
    expect(cash.p_cash_account_id).toBe(id(5));
    expect(cash.p_collected_minor_units).toBeNull();
    const credit = sellCohortRpcArguments(livestockSellCohortSchema.parse({ ...base, paymentMode: 'CREDIT' }), 'EGP');
    expect(credit.p_cash_account_id).toBeNull();
    const partial = sellCohortRpcArguments(livestockSellCohortSchema.parse({ ...base, paymentMode: 'PARTIAL', collectedAmount: '120.25' }), 'EGP');
    expect(partial.p_collected_minor_units).toBe('12025');
  });
});

describe('wiring and database contract', () => {
  const migration = readFileSync('supabase/migrations/20261204020000_livestock_one_step_sale.sql', 'utf8');
  const page = readFileSync('src/app/(app)/projects/[projectId]/livestock/page.tsx', 'utf8');
  const actions = readFileSync('src/features/livestock/actions.ts', 'utf8');
  it('wrapper composes the existing commands, is owner-gated and not exposed to anon', () => {
    for (const fn of ['record_livestock_weight_event', 'create_livestock_sale', 'approve_livestock_sale', 'recognize_livestock_sale', 'collect_livestock_sale_receivable']) {
      expect(migration).toContain(fn);
    }
    expect(migration).toContain('s2_require_owner');
    expect(migration).toMatch(/revoke all on function public\.sell_livestock_cohort[\s\S]*from public, anon/);
    expect(migration).not.toMatch(/create table|alter table|insert into public\.journal/i);
  });
  it('page offers the sale on the cohort card and action calls the wrapper', () => {
    expect(page).toContain('SellCohortForm');
    expect(actions).toContain("'sell_livestock_cohort'");
  });
  it('maps new database errors to Arabic messages', () => {
    expect(livestockErrorMessage('sale weight is required')).toContain('وزن');
    expect(livestockErrorMessage('collection cash account required')).toContain('الخزينة');
  });
});
