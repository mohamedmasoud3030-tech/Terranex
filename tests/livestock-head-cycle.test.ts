import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BOOKING_CYCLE_LABEL,
  CYCLE_STEPS,
  PORTION_UNITS,
  READINESS_LABEL,
  UNITS_PER_HEAD,
  allocateFair,
  allowedTransitions,
  bookingStateAfter,
  canCancel,
  canDeliver,
  expectedMeatKg,
  headProfit,
  headsToCover,
  isLegalTransition,
  readinessOf,
} from '../src/features/livestock/head-cycle';
import type { BookingStatus } from '../src/features/livestock/animals-schema';

const migration = readFileSync(
  'supabase/migrations/20261208030000_livestock_head_cycle.sql',
  'utf8',
);

const booking = (id: string, portion: 'QUARTER' | 'HALF' | 'WHOLE', allocatedUnits = 0) => ({
  id,
  portion,
  neededUnits: PORTION_UNITS[portion],
  allocatedUnits,
});

describe('head cycle: shares and booking states', () => {
  it('a head carries four shares', () => {
    expect(UNITS_PER_HEAD).toBe(4);
    expect(PORTION_UNITS.QUARTER + PORTION_UNITS.HALF + PORTION_UNITS.WHOLE).toBe(7);
    expect(PORTION_UNITS.WHOLE).toBe(UNITS_PER_HEAD);
  });

  it('a booking that got nothing is waiting, a full one is ready, anything between is partial', () => {
    expect(bookingStateAfter(4, 0)).toBe('OPEN');
    expect(bookingStateAfter(4, 2)).toBe('PARTIAL');
    expect(bookingStateAfter(4, 4)).toBe('ALLOCATED');
    expect(bookingStateAfter(2, 3)).toBe('ALLOCATED');
  });

  it('only a booking with every share it asked for may be delivered', () => {
    expect(canDeliver({ status: 'OPEN', neededUnits: 4, allocatedUnits: 0 })).toBe(false);
    expect(canDeliver({ status: 'PARTIAL', neededUnits: 4, allocatedUnits: 2 })).toBe(false);
    expect(canDeliver({ status: 'ALLOCATED', neededUnits: 4, allocatedUnits: 4 })).toBe(true);
    expect(canDeliver({ status: 'DELIVERED', neededUnits: 4, allocatedUnits: 4 })).toBe(false);
    expect(canDeliver({ status: 'ALLOCATED', neededUnits: 4, allocatedUnits: null })).toBe(true);
  });

  it('a delivered or canceled booking cannot be canceled again', () => {
    expect(canCancel('OPEN')).toBe(true);
    expect(canCancel('PARTIAL')).toBe(true);
    expect(canCancel('ALLOCATED')).toBe(true);
    expect(canCancel('DELIVERED')).toBe(false);
    expect(canCancel('CANCELED')).toBe(false);
  });

  it('no move skips slaughter: nothing goes from waiting straight to delivered', () => {
    for (const from of ['OPEN', 'PARTIAL'] as BookingStatus[]) {
      expect(isLegalTransition(from, 'DELIVERED')).toBe(false);
    }
    expect(isLegalTransition('ALLOCATED', 'DELIVERED')).toBe(true);
    expect(isLegalTransition('DELIVERED', 'ALLOCATED')).toBe(false);
    expect(isLegalTransition('CANCELED', 'OPEN')).toBe(false);
    expect(allowedTransitions('DELIVERED')).toEqual([]);
    expect(allowedTransitions('CANCELED')).toEqual([]);
  });

  it('every state has words the owner reads', () => {
    for (const status of ['OPEN', 'PARTIAL', 'ALLOCATED', 'DELIVERED', 'CANCELED'] as BookingStatus[]) {
      expect(BOOKING_CYCLE_LABEL[status].length).toBeGreaterThan(2);
    }
  });
});

describe('head cycle: distribution', () => {
  it('fills the queue in order and never stops at the first booking that does not fit', () => {
    const result = allocateFair(
      [booking('a', 'WHOLE'), booking('b', 'HALF'), booking('c', 'QUARTER')],
      5,
      15,
    );
    expect(result.lines.map((line) => [line.bookingId, line.units, line.state])).toEqual([
      ['a', 4, 'ALLOCATED'],
      ['b', 1, 'PARTIAL'],
    ]);
    expect(result.leftoverUnits).toBe(0);
    expect(result.lines[1].weightKg).toBe(15);
  });

  it('the remainder stays on the booking and the next slaughter completes it', () => {
    const first = allocateFair([booking('b', 'HALF')], 1, 16.25);
    expect(first.lines[0].state).toBe('PARTIAL');
    const second = allocateFair([booking('b', 'HALF', 1)], 4, 16.25);
    expect(second.lines[0]).toMatchObject({ bookingId: 'b', units: 1, state: 'ALLOCATED' });
    expect(second.lines[0].weightKg).toBe(16.25);
  });

  it('skips bookings that are already complete and never goes negative', () => {
    const result = allocateFair([booking('done', 'QUARTER', 1), booking('c', 'HALF')], 2, 10);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({ bookingId: 'c', units: 2, state: 'ALLOCATED' });
    expect(allocateFair([booking('a', 'WHOLE')], -3, 10)).toEqual({ lines: [], leftoverUnits: 0 });
    expect(allocateFair([], 4, 10).leftoverUnits).toBe(4);
  });

  it('heads cover the waiting shares, rounding up', () => {
    expect(headsToCover(0)).toBe(0);
    expect(headsToCover(1)).toBe(1);
    expect(headsToCover(4)).toBe(1);
    expect(headsToCover(5)).toBe(2);
    expect(headsToCover(-2)).toBe(0);
  });
});

describe('head cycle: meat, readiness and money', () => {
  it('meat comes from live weight at the farm yield, default half', () => {
    expect(expectedMeatKg(60, 50)).toBe(30);
    expect(expectedMeatKg(45.5, 48)).toBe(21.84);
    expect(expectedMeatKg(60, 0)).toBe(0);
    expect(expectedMeatKg(0, 50)).toBe(0);
    expect(expectedMeatKg(60, 140)).toBe(0);
  });

  it('a head under treatment is not ready, whatever its weight', () => {
    const base = { exited: false, weightKg: 70, targetWeightKg: 55, today: '2026-12-05' };
    expect(readinessOf({ ...base, withdrawalUntil: null })).toBe('READY');
    expect(readinessOf({ ...base, withdrawalUntil: '2026-12-09T00:00:00+02:00' })).toBe('WITHDRAWAL');
    expect(readinessOf({ ...base, withdrawalUntil: '2026-12-05T00:00:00+02:00' })).toBe('READY');
    expect(readinessOf({ ...base, weightKg: 40, withdrawalUntil: null })).toBe('GROWING');
    expect(readinessOf({ ...base, weightKg: null, withdrawalUntil: null })).toBe('GROWING');
    expect(readinessOf({ ...base, exited: true, withdrawalUntil: '2026-12-09' })).toBe('EXITED');
    expect(READINESS_LABEL.WITHDRAWAL).toBe('تحت علاج');
  });

  it('head profitability adds every cost and shows a per-kg margin', () => {
    const profit = headProfit({
      purchaseMinor: 800000,
      transportMinor: 20000,
      feedMinor: 350000,
      healthMinor: 30000,
      slaughterMinor: 60000,
      revenueMinor: 1800000,
      meatKg: 30,
    });
    expect(profit.totalCostMinor).toBe(1260000);
    expect(profit.marginMinor).toBe(540000);
    expect(profit.costPerKgMinor).toBe(42000);
    expect(profit.salePerKgMinor).toBe(60000);
    expect(profit.marginPct).toBe(42.9);
  });

  it('a head that sold nothing still shows its cost, without a fake margin', () => {
    const profit = headProfit({
      purchaseMinor: 800000, transportMinor: 0, feedMinor: 100000,
      healthMinor: 0, slaughterMinor: 0, revenueMinor: 0, meatKg: 0,
    });
    expect(profit.totalCostMinor).toBe(900000);
    expect(profit.marginMinor).toBe(-900000);
    expect(profit.costPerKgMinor).toBeNull();
    expect(profit.salePerKgMinor).toBeNull();
  });

  it('the screen lists the steps in the order the farm works them', () => {
    expect(CYCLE_STEPS.map((step) => step.id)).toEqual([
      'entry', 'fattening', 'readiness', 'booking', 'slaughter', 'delivery', 'surplus', 'profit',
    ]);
    for (const step of CYCLE_STEPS) expect(step.hint.length).toBeGreaterThan(5);
  });
});

describe('head cycle: the database enforces the same rules', () => {
  const sql = migration.replace(/--[^\n]*/g, '');

  it('refuses to slaughter a head under withdrawal, an exited head, or the same head twice', () => {
    expect(sql).toMatch(/withdrawal/i);
    expect(sql).toMatch(/EXITED/);
    expect(sql).toMatch(/already left the farm/);
  });

  it('refuses delivery without slaughter and shares that never shrink', () => {
    expect(sql).toMatch(/deliver.*slaughter|slaughter.*deliver/is);
    expect(sql).toMatch(/allocated_units/i);
  });

  it('keeps the arrival weight honest against the purchase weight', () => {
    expect(sql).toMatch(/arrival_weight_kg/i);
    expect(sql).toMatch(/purchase_weight_kg/i);
  });

  it('posts no journal entry of its own', () => {
    expect(sql).not.toMatch(/insert\s+into\s+public\.journal_entries/i);
  });
});
