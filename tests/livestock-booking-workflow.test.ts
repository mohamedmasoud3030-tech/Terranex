import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { livestockErrorMessage } from '../src/features/livestock/errors';
import {
  BOOKING_STATUSES,
  DEPOSIT_DISPOSITIONS,
  cancelBookingSchema,
  slaughterSchema,
  type BookingStatus,
} from '../src/features/livestock/animals-schema';
import {
  cancelBookingRpcArguments,
  slaughterRpcArguments,
} from '../src/features/livestock/animals-rpc';
import {
  BOOKING_TRANSITIONS,
  assertTransition,
  bookingActions,
  canTransition,
  formatKg,
  remainingWeightKg,
} from '../src/features/livestock/booking-workflow';

const migration = readFileSync(
  'supabase/migrations/20261209010000_livestock_booking_workflow.sql',
  'utf8',
);
/** Executable SQL only: comments document, they do not run. */
const migrationSql = migration
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n');

const UUID = '00000000-0000-4000-8000-000000000001';
const CTX = { organizationId: UUID, projectId: UUID, idempotencyKey: 'test-key-0001' };

/* ----------------------------------------------------------------------- */
/* The lifecycle, transition by transition                                  */
/* ----------------------------------------------------------------------- */

describe('booking lifecycle', () => {
  it('knows all five states the farm sees', () => {
    expect(BOOKING_STATUSES).toEqual(['OPEN', 'PARTIAL', 'ALLOCATED', 'DELIVERED', 'CANCELED']);
  });

  it('walks a booking from a new booking to a delivery', () => {
    const path: BookingStatus[] = ['OPEN', 'PARTIAL', 'ALLOCATED', 'DELIVERED'];
    for (let i = 0; i < path.length - 1; i += 1) {
      expect(canTransition(path[i], path[i + 1])).toBe(true);
      expect(() => assertTransition(path[i], path[i + 1])).not.toThrow();
    }
  });

  it('lets a booking skip the partial stop when one slaughter covers it whole', () => {
    expect(canTransition('OPEN', 'ALLOCATED')).toBe(true);
  });

  it('closes a booking from any open state, never from a delivered one', () => {
    expect(canTransition('OPEN', 'CANCELED')).toBe(true);
    expect(canTransition('PARTIAL', 'CANCELED')).toBe(true);
    expect(canTransition('ALLOCATED', 'CANCELED')).toBe(true);
    expect(canTransition('DELIVERED', 'CANCELED')).toBe(false);
    expect(canTransition('CANCELED', 'OPEN')).toBe(false);
  });

  it('refuses a delivery before a slaughter', () => {
    expect(canTransition('OPEN', 'DELIVERED')).toBe(false);
    expect(canTransition('PARTIAL', 'DELIVERED')).toBe(false);
    expect(() => assertTransition('PARTIAL', 'DELIVERED')).toThrow();
  });

  it('refuses to move a booking backwards', () => {
    expect(canTransition('ALLOCATED', 'PARTIAL')).toBe(false);
    expect(canTransition('ALLOCATED', 'OPEN')).toBe(false);
    expect(canTransition('PARTIAL', 'OPEN')).toBe(false);
    expect(canTransition('DELIVERED', 'ALLOCATED')).toBe(false);
  });

  it('keeps a closed booking closed', () => {
    expect(BOOKING_TRANSITIONS.DELIVERED).toEqual([]);
    expect(BOOKING_TRANSITIONS.CANCELED).toEqual([]);
    for (const to of BOOKING_STATUSES) {
      expect(canTransition('DELIVERED', to)).toBe(to === 'DELIVERED');
      expect(canTransition('CANCELED', to)).toBe(to === 'CANCELED');
    }
  });

  it('agrees with the database transition table on every pair of states', () => {
    for (const from of BOOKING_STATUSES) {
      for (const to of BOOKING_STATUSES) {
        const expected = from === to || BOOKING_TRANSITIONS[from].includes(to);
        expect(canTransition(from, to)).toBe(expected);
      }
    }
  });

  it('offers the delivery button only when the whole share is on hand', () => {
    expect(bookingActions('OPEN')).toEqual({ amend: true, deliver: false, cancel: true });
    expect(bookingActions('PARTIAL')).toEqual({ amend: false, deliver: false, cancel: true });
    expect(bookingActions('ALLOCATED')).toEqual({ amend: false, deliver: true, cancel: true });
    expect(bookingActions('DELIVERED')).toEqual({ amend: false, deliver: false, cancel: false });
    expect(bookingActions('CANCELED')).toEqual({ amend: false, deliver: false, cancel: false });
  });
});

/* ----------------------------------------------------------------------- */
/* Kilograms                                                                */
/* ----------------------------------------------------------------------- */

describe('share and remaining kilograms', () => {
  it('reports what a partly served booking still needs', () => {
    expect(remainingWeightKg('20', '7.5')).toBe(12.5);
    expect(remainingWeightKg('20.000', '20.000')).toBe(0);
  });

  it('never reports a negative shortfall', () => {
    expect(remainingWeightKg('20', '21.25')).toBe(0);
  });

  it('reads a booking with no share yet as zero, not as missing meat', () => {
    expect(remainingWeightKg(null, null)).toBe(0);
  });

  it('writes kilograms without noise', () => {
    expect(formatKg('12.500')).toBe('12.5');
    expect(formatKg('7.000')).toBe('7');
    expect(formatKg(null)).toBe('0');
  });
});

/* ----------------------------------------------------------------------- */
/* Schemas                                                                  */
/* ----------------------------------------------------------------------- */

describe('slaughter weight', () => {
  const base = {
    ...CTX,
    cohortId: UUID,
    heads: '2',
    slaughterDate: '2026-12-05',
    openedAt: '2026-12-05T09:30:00.000Z',
    totalWeightKg: '95.5',
  };

  it('takes the weight after slaughter as the default', () => {
    const parsed = slaughterSchema.safeParse(base);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.weightBasis).toBe('CARCASS');
    expect(parsed.success && parsed.data.liveWeightKg).toBeUndefined();
  });

  it('keeps the live weight beside the carcass weight when the farm knows it', () => {
    const parsed = slaughterSchema.safeParse({ ...base, liveWeightKg: '148.25' });
    expect(parsed.success && parsed.data.liveWeightKg).toBe('148.25');
    expect(parsed.success && parsed.data.totalWeightKg).toBe('95.5');
  });

  it('refuses a live weight of zero', () => {
    expect(slaughterSchema.safeParse({ ...base, liveWeightKg: '0' }).success).toBe(false);
  });

  it('sends the live weight to the command, and null when it is unknown', () => {
    const withLive = slaughterRpcArguments(
      { ...base, weightBasis: 'CARCASS', liveWeightKg: '148.25' } as never, '2026-12-05');
    expect(withLive.p_live_weight_kg).toBe('148.25');
    const without = slaughterRpcArguments(
      { ...base, weightBasis: 'CARCASS' } as never, '2026-12-05');
    expect(without.p_live_weight_kg).toBeNull();
  });
});

describe('canceling a booking', () => {
  const base = { ...CTX, bookingId: UUID, reason: 'العميل اعتذر' };

  it('keeps the deposit for the farm by default', () => {
    const parsed = cancelBookingSchema.safeParse(base);
    expect(parsed.success && parsed.data.depositDisposition).toBe('KEPT_BY_FARM');
  });

  it('takes one of the three deposit decisions', () => {
    expect(DEPOSIT_DISPOSITIONS).toEqual(['RETURN_TO_CUSTOMER', 'KEPT_BY_FARM', 'UNDECIDED']);
    for (const choice of DEPOSIT_DISPOSITIONS) {
      expect(cancelBookingSchema.safeParse({ ...base, depositDisposition: choice }).success).toBe(true);
    }
    expect(cancelBookingSchema.safeParse({ ...base, depositDisposition: 'REFUND_NOW' }).success).toBe(false);
  });

  it('carries the decision and its note to the command', () => {
    const args = cancelBookingRpcArguments({
      ...base, depositDisposition: 'KEPT_BY_FARM', depositNote: 'اتفقنا يتحجز لحجز جديد',
    });
    expect(args.p_deposit_disposition).toBe('KEPT_BY_FARM');
    expect(args.p_deposit_disposition_note).toBe('اتفقنا يتحجز لحجز جديد');
  });

  it('defaults the note to nothing, never to an empty string', () => {
    const args = cancelBookingRpcArguments({ ...base, depositDisposition: 'UNDECIDED' });
    expect(args.p_deposit_disposition_note).toBeNull();
  });

  it('sends the farm default when the screen sends nothing', () => {
    const args = cancelBookingRpcArguments(base as never);
    expect(args.p_deposit_disposition).toBe('KEPT_BY_FARM');
  });
});

/* ----------------------------------------------------------------------- */
/* The migration says what the code expects                                 */
/* ----------------------------------------------------------------------- */

describe('GF-030 migration contract', () => {
  it('adds the partial state without dropping any booking data', () => {
    expect(migrationSql).toContain("check (status in ('OPEN', 'PARTIAL', 'ALLOCATED', 'DELIVERED', 'CANCELED'))");
    expect(migrationSql).not.toMatch(/delete\s+from\s+public\.livestock_slaughter_bookings/i);
    expect(migrationSql).not.toMatch(/truncate/i);
  });

  it('distributes by weight in booking order instead of stopping at the first shortfall', () => {
    expect(migrationSql).toContain('v_give := round(least(v_need, v_available), 3)');
    expect(migrationSql).toContain('order by booked_on, created_at, id');
    expect(migrationSql).toContain("status in ('OPEN', 'PARTIAL')");
    // The old first-come-first-served stop is gone.
    expect(migrationSql).not.toContain('exit when v_units > v_left');
  });

  it('writes every allocation to a ledger and releases it on cancel', () => {
    expect(migrationSql).toContain('create table if not exists public.livestock_booking_allocations');
    expect(migrationSql).toContain('released_at = now(), release_reason');
    expect(migrationSql).toMatch(/update public\.livestock_booking_allocations\s+set released_at/);
  });

  it('keeps unbooked meat on the books as available stock', () => {
    expect(migrationSql).toContain('create or replace view public.livestock_meat_stock_read');
    expect(migrationSql).toContain('available_weight_kg');
  });

  it('guards the lifecycle in the database, not only on the screen', () => {
    expect(migrationSql).toContain('gf030_booking_transition_guard');
    expect(migrationSql).toContain("(old.status = 'OPEN' and new.status in ('PARTIAL', 'ALLOCATED', 'CANCELED'))");
    expect(migrationSql).toContain("(old.status = 'PARTIAL' and new.status in ('ALLOCATED', 'CANCELED'))");
    expect(migrationSql).toContain("(old.status = 'ALLOCATED' and new.status in ('DELIVERED', 'CANCELED'))");
    expect(migrationSql).toContain('a livestock booking cannot be allocated without a slaughter');
  });

  it('takes the booking share from the head that served it, not from a fixed weight', () => {
    // One share is a quarter of this slaughter's net weight, so a booking's
    // share is a fraction of the head that actually reached it.
    expect(migrationSql).toContain('v_unit := p_total_weight_kg / v_capacity');
    expect(migrationSql).toContain('v_target := coalesce(v_booking.target_weight_kg, round(v_unit * v_units, 3))');
    expect(migrationSql).toContain("case v_booking.portion when 'QUARTER' then 1 when 'HALF' then 2 else 4 end");
    expect(migrationSql).toContain('when v_total >= v_target then');
  });

  it('stores the live weight apart from the weight used for distribution', () => {
    expect(migrationSql).toContain('add column if not exists live_weight_kg numeric(12,3)');
    expect(migrationSql).toContain('p_live_weight_kg numeric default null');
  });

  it('moves no money when a booking is canceled', () => {
    expect(migrationSql).not.toMatch(/insert into public\.journal/i);
    expect(migrationSql).toContain('deposit_disposition');
    expect(migrationSql).not.toContain('journal_batches');
  });

  it('stays closed to anonymous callers', () => {
    expect(migrationSql).toMatch(/revoke all on[\s\S]*?livestock_meat_stock_read[\s\S]*?from public, anon;/);
    expect(migrationSql).toMatch(/grant select on[\s\S]*?livestock_meat_stock_read[\s\S]*?to authenticated;/);
    expect(migrationSql).toMatch(/revoke all on function[\s\S]*?record_livestock_slaughter\(uuid,uuid,uuid,integer,timestamptz,numeric,text,text\[\],text,text,numeric\)[\s\S]*?from public, anon;/);
  });
});

/* ----------------------------------------------------------------------- */
/* Arabic messages for the new failures                                     */
/* ----------------------------------------------------------------------- */

describe('GF-030 failures speak Egyptian Arabic', () => {
  it('translates every lifecycle refusal', () => {
    const messages = [
      'livestock booking cannot move from OPEN to DELIVERED',
      'a livestock booking is ready only when its whole share is allocated',
      'a livestock booking cannot be allocated without a slaughter',
      'invalid deposit disposition',
      'live slaughter weight must be positive',
      'a livestock booking allocation cannot shrink',
    ].map((raw) => livestockErrorMessage(raw));
    for (const message of messages) {
      expect(message).not.toMatch(/[a-z]{4,}/i);
    }
    expect(new Set(messages).size).toBe(messages.length);
  });
});
