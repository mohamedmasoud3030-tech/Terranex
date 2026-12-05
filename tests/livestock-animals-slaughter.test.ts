import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { livestockErrorMessage } from '../src/features/livestock/errors';
import {
  bookingSchema,
  parseAnimalNumbers,
  slaughterSchema,
} from '../src/features/livestock/animals-schema';
import {
  bookingRpcArguments,
  slaughterEffectiveAt,
  slaughterRpcArguments,
} from '../src/features/livestock/animals-rpc';
import {
  bookingAmountMinor,
  bucketBookings,
  neededWeightKg,
  type BookingLike,
} from '../src/features/livestock/slaughter-bookings';
import { buildLivestockDashboard, ALL_TIME, type DashboardInput } from '../src/features/livestock/dashboard';
import { buildDashboardCsv } from '../src/features/livestock/dashboard-csv';

const migration = readFileSync(
  'supabase/migrations/20261208010000_livestock_animals_slaughter_bookings.sql',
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
/* Animal numbers                                                           */
/* ----------------------------------------------------------------------- */

describe('parseAnimalNumbers', () => {
  it('splits on spaces, commas, Arabic commas and new lines', () => {
    expect(parseAnimalNumbers('1, 2\n3،4؛ 5;6')).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  it('dedupes case-insensitively and ignores dashes, keeping the first spelling', () => {
    expect(parseAnimalNumbers('A-1 a1 A1 b-2')).toEqual(['A-1', 'b-2']);
  });

  it('reads empty input as no numbers', () => {
    expect(parseAnimalNumbers('')).toEqual([]);
    expect(parseAnimalNumbers(null)).toEqual([]);
    expect(parseAnimalNumbers(undefined)).toEqual([]);
  });
});

/* ----------------------------------------------------------------------- */
/* Schemas                                                                  */
/* ----------------------------------------------------------------------- */

describe('slaughterSchema', () => {
  const valid = {
    ...CTX,
    cohortId: UUID,
    heads: '3',
    slaughterDate: '2026-12-05',
    openedAt: '2026-12-05T09:30:00.000Z',
    totalWeightKg: '150.5',
    weightBasis: 'CARCASS',
  };

  it('accepts a slaughter without animal numbers', () => {
    expect(slaughterSchema.safeParse(valid).success).toBe(true);
  });

  it('accepts animal numbers that match the head count', () => {
    expect(slaughterSchema.safeParse({ ...valid, animalNumbers: '1 2 3' }).success).toBe(true);
  });

  it('rejects a count of numbers that differs from the head count', () => {
    const parsed = slaughterSchema.safeParse({ ...valid, animalNumbers: '1 2' });
    expect(parsed.success).toBe(false);
  });

  it('rejects a zero head count and a non-date', () => {
    expect(slaughterSchema.safeParse({ ...valid, heads: '0' }).success).toBe(false);
    expect(slaughterSchema.safeParse({ ...valid, slaughterDate: '05/12/2026' }).success).toBe(false);
  });
});

describe('bookingSchema', () => {
  const valid = {
    ...CTX,
    customerName: 'أحمد محمود',
    portion: 'HALF',
    bookedOn: '2026-12-05',
    pricingBasis: 'PER_KG',
    price: '220',
  };

  it('accepts Arabic and Latin decimal separators in price and deposit', () => {
    expect(bookingSchema.safeParse({ ...valid, price: '220.50', deposit: '100.25' }).success).toBe(true);
    expect(bookingSchema.safeParse({ ...valid, price: '220٫50' }).success).toBe(true);
    expect(bookingSchema.safeParse({ ...valid, price: '220,50' }).success).toBe(true);
  });

  it('accepts a booking with no deposit', () => {
    expect(bookingSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects a non-numeric price and a missing customer', () => {
    expect(bookingSchema.safeParse({ ...valid, price: 'مجاني' }).success).toBe(false);
    expect(bookingSchema.safeParse({ ...valid, customerName: ' ' }).success).toBe(false);
  });
});

/* ----------------------------------------------------------------------- */
/* RPC argument mapping                                                     */
/* ----------------------------------------------------------------------- */

describe('slaughterEffectiveAt', () => {
  it("keeps the form's opening instant for a slaughter dated today", () => {
    expect(slaughterEffectiveAt('2026-12-05', '2026-12-05T09:30:00.000Z', '2026-12-05'))
      .toBe('2026-12-05T09:30:00.000Z');
  });

  it('stamps an earlier day at midday UTC so it is effective in the past', () => {
    expect(slaughterEffectiveAt('2026-12-01', '2026-12-05T09:30:00.000Z', '2026-12-05'))
      .toBe('2026-12-01T12:00:00Z');
  });
});

describe('slaughterRpcArguments', () => {
  it('sends heads as a number and animal numbers as a clean list', () => {
    const args = slaughterRpcArguments(
      {
        ...CTX,
        cohortId: UUID,
        heads: '2',
        slaughterDate: '2026-12-05',
        openedAt: '2026-12-05T09:30:00.000Z',
        totalWeightKg: '80',
        weightBasis: 'LIVE',
        animalNumbers: 'A-1، a-2',
        notes: null,
      },
      '2026-12-05',
    );
    expect(args.p_heads).toBe(2);
    expect(args.p_animal_numbers).toEqual(['A-1', 'a-2']);
    expect(args.p_effective_at).toBe('2026-12-05T09:30:00.000Z');
  });
});

describe('bookingRpcArguments', () => {
  const base = {
    ...CTX,
    customerName: 'أحمد محمود',
    portion: 'QUARTER' as const,
    bookedOn: '2026-12-05',
    pricingBasis: 'PER_PORTION' as const,
    notes: null,
  };

  it('converts the price and deposit to minor units in the project currency', () => {
    const args = bookingRpcArguments({ ...base, price: '1500.50', deposit: '200.25' }, 'EGP');
    expect(args.p_price_minor_units).toBe('150050');
    expect(args.p_deposit_minor_units).toBe('20025');
  });

  it('reads the Arabic decimal separator as a decimal point', () => {
    const args = bookingRpcArguments({ ...base, price: '1500٫50', deposit: null }, 'EGP');
    expect(args.p_price_minor_units).toBe('150050');
  });

  it('sends a missing deposit as zero, and respects a 3-decimal currency', () => {
    const noDeposit = bookingRpcArguments({ ...base, price: '1500', deposit: null }, 'EGP');
    expect(noDeposit.p_deposit_minor_units).toBe('0');
    const omani = bookingRpcArguments({ ...base, price: '1500.123', deposit: null }, 'OMR');
    expect(omani.p_price_minor_units).toBe('1500123');
  });
});

/* ----------------------------------------------------------------------- */
/* Booking lists and amounts                                                */
/* ----------------------------------------------------------------------- */

function booking(partial: Partial<BookingLike> & Pick<BookingLike, 'id'>): BookingLike {
  return {
    status: 'OPEN',
    portion: 'QUARTER',
    booked_on: '2026-12-05',
    created_at: '2026-12-05T08:00:00.000Z',
    delivered_on: null,
    canceled_on: null,
    allocated_at: null,
    ...partial,
  };
}

describe('neededWeightKg', () => {
  it('adds up what the partly served bookings still need', () => {
    const rows = [
      booking({ id: 'a', status: 'PARTIAL', remaining_weight_kg: '7.5' }),
      booking({ id: 'b', status: 'PARTIAL', remaining_weight_kg: '2.5' }),
      booking({ id: 'c', status: 'OPEN' }),
      booking({ id: 'd', status: 'ALLOCATED', remaining_weight_kg: '0' }),
      booking({ id: 'e', status: 'DELIVERED', remaining_weight_kg: '0' }),
    ];
    expect(neededWeightKg(rows)).toBe(10);
  });

  it('reads a booking with no share yet as zero, not as missing meat', () => {
    expect(neededWeightKg([booking({ id: 'a', status: 'OPEN' })])).toBe(0);
  });
});

describe('bucketBookings', () => {
  const today = '2026-12-05';
  const rows = [
    booking({ id: 'open-today', booked_on: today }),
    booking({ id: 'open-later', booked_on: '2026-12-07' }),
    booking({ id: 'allocated-today', status: 'ALLOCATED', allocated_at: '2026-12-05T10:00:00+02:00' }),
    booking({ id: 'delivered-today', status: 'DELIVERED', delivered_on: today }),
    booking({ id: 'delivered-before', status: 'DELIVERED', booked_on: '2026-12-01', created_at: '2026-12-01T08:00:00.000Z', delivered_on: '2026-12-01' }),
    booking({ id: 'canceled', status: 'CANCELED', canceled_on: today, booked_on: today }),
  ];
  const buckets = bucketBookings(rows, today);
  const ids = (list: readonly BookingLike[]) => list.map((row) => row.id);

  it('puts today\'s open, allocated and delivered bookings on the today list', () => {
    expect(ids(buckets.today)).toEqual(['open-today', 'allocated-today', 'delivered-today']);
  });

  it('keeps canceled bookings out of every list but their own', () => {
    expect(ids(buckets.canceled)).toEqual(['canceled']);
    expect(ids(buckets.today)).not.toContain('canceled');
    expect(ids(buckets.waiting)).not.toContain('canceled');
  });

  it('keeps only the bookings with no meat yet in the waiting list', () => {
    expect(ids(buckets.waiting)).toEqual(['open-today', 'open-later']);
  });

  it('separates the partly served bookings from the ready ones', () => {
    expect(ids(buckets.partial)).toEqual([]);
    expect(ids(buckets.ready)).toEqual(['allocated-today']);
  });

  it('lists delivered bookings newest first', () => {
    expect(ids(buckets.delivered)).toEqual(['delivered-today', 'delivered-before']);
  });
});

describe('bookingAmountMinor', () => {
  it('returns the price itself for per-portion pricing', () => {
    expect(bookingAmountMinor({ pricingBasis: 'PER_PORTION', priceMinor: 75000n, weightKg: null })).toBe(75000n);
  });

  it('multiplies price by weight for per-kg pricing', () => {
    expect(bookingAmountMinor({ pricingBasis: 'PER_KG', priceMinor: 22000n, weightKg: '12.5' })).toBe(275000n);
  });

  it('rounds half up to the minor unit', () => {
    expect(bookingAmountMinor({ pricingBasis: 'PER_KG', priceMinor: 1n, weightKg: '0.5' })).toBe(1n);
    expect(bookingAmountMinor({ pricingBasis: 'PER_KG', priceMinor: 1n, weightKg: '0.499' })).toBe(0n);
  });

  it('has no preview without a weight', () => {
    expect(bookingAmountMinor({ pricingBasis: 'PER_KG', priceMinor: 22000n, weightKg: null })).toBeNull();
    expect(bookingAmountMinor({ pricingBasis: 'PER_KG', priceMinor: 22000n, weightKg: 'abc' })).toBeNull();
  });
});

/* ----------------------------------------------------------------------- */
/* Arabic error messages                                                    */
/* ----------------------------------------------------------------------- */

describe('GF-029 error messages stay in Egyptian Arabic', () => {
  it('translates the slaughter and booking failures', () => {
    expect(livestockErrorMessage('livestock Animal identifier already exists')).not.toContain('identifier');
    expect(livestockErrorMessage('slaughter animal number not found')).toContain('مش موجود');
    expect(livestockErrorMessage('slaughter animal belongs to a different batch')).toContain('دفعة تانية');
    expect(livestockErrorMessage('slaughter animal already left the farm')).toContain('خرج من المزرعة');
    expect(livestockErrorMessage('booking deposit exceeds the booking price')).toContain('العربون');
    expect(livestockErrorMessage('only an allocated booking can be delivered')).toContain('مش جاهز للتسليم');
    expect(livestockErrorMessage('a delivered booking cannot be canceled')).toContain('مينفعش يتلغي');
  });
});

/* ----------------------------------------------------------------------- */
/* The dashboard separates slaughter from mortality                         */
/* ----------------------------------------------------------------------- */

const PROJECT = {
  id: 'p1',
  name: 'مزرعة',
  internal_reference: 'REF',
  description: null,
  lifecycle_state: 'ACTIVE',
  reporting_currency: 'EGP',
  sector: 'LIVESTOCK' as const,
  created_at: '2026-01-01T00:00:00.000Z',
};

function dashboardInput(): DashboardInput {
  return {
    projects: [PROJECT],
    cohorts: [{
      id: 'c1',
      organization_id: 'org',
      project_id: 'p1',
      herd_id: 'h1',
      herd_name: 'قطيع',
      herd_reference: 'H-1',
      species: 'SHEEP',
      purpose: 'MEAT',
      initial_site_id: 's1',
      initial_site_name: 'موقع',
      cohort_reference: 'C-1',
      origin_type: 'PURCHASED',
      origin_date: '2026-06-01',
      opening_headcount: 100,
      sex_composition: null,
      breed_descriptor: null,
      opening_weight_value: null,
      opening_weight_unit: null,
      opening_weight_basis: null,
      origin_evidence_reference: null,
      notes: null,
      created_by: 'u',
      created_at: '2026-06-01T00:00:00.000Z',
      lifecycle_state: 'ACTIVE',
      operational_inception_at: '2026-06-01T00:00:00.000Z',
      is_operational_as_of_now: true,
    }],
    rollforward: [{
      cohort_id: 'c1',
      organization_id: 'org',
      project_id: 'p1',
      cohort_reference: 'C-1',
      opening_headcount: 100,
      births: 0,
      mortality: 5,
      split_in: 0,
      split_out: 0,
      merge_in: 0,
      merge_out: 0,
      quantity_increase: 0,
      quantity_decrease: 10,
      current_quantity: 90,
    }],
    quantityEvents: [
      {
        id: 'm1',
        organization_id: 'org',
        project_id: 'p1',
        cohort_id: 'c1',
        cohort_reference: 'C-1',
        event_type: 'MORTALITY',
        event_label: 'نفوق',
        direction: -1,
        quantity: 5,
        signed_quantity: -5,
        effective_at: '2026-08-10T07:00:00.000Z',
        is_effective_as_of_now: true,
        operation_id: null,
        cause_category: 'DISEASE',
        cause_detail: null,
        disposal_method: 'BURIAL',
        evidence_reference: null,
        notes: null,
        recorded_by: 'u',
        recorded_at: '2026-08-10T07:00:00.000Z',
      },
      {
        id: 's1',
        organization_id: 'org',
        project_id: 'p1',
        cohort_id: 'c1',
        cohort_reference: 'C-1',
        event_type: 'SLAUGHTER',
        event_label: 'ذبح',
        direction: -1,
        quantity: 5,
        signed_quantity: -5,
        effective_at: '2026-08-15T07:00:00.000Z',
        is_effective_as_of_now: true,
        operation_id: null,
        cause_category: null,
        cause_detail: null,
        disposal_method: null,
        evidence_reference: null,
        notes: null,
        recorded_by: 'u',
        recorded_at: '2026-08-15T07:00:00.000Z',
      },
    ],
    weightEvents: [],
    movements: [],
    feedIssues: [],
    fcr: [],
    costAttributions: [],
    results: [],
    sales: [],
  };
}

describe('slaughter on the dashboard', () => {
  const dashboard = buildLivestockDashboard(dashboardInput(), ALL_TIME);
  const cohortRow = dashboard.cohorts[0];

  it('counts slaughtered heads on their own, cumulative and in the period', () => {
    expect(cohortRow.slaughteredHeads).toBe(5);
    expect(cohortRow.periodSlaughterHeads).toBe(5);
    expect(dashboard.periodSlaughterHeads).toBe(5);
    expect(dashboard.periodSlaughterEvents).toBe(1);
  });

  it('never lets slaughter into the mortality figures or the mortality rate', () => {
    expect(cohortRow.mortalityHeads).toBe(5);
    expect(cohortRow.periodMortalityHeads).toBe(5);
    expect(dashboard.periodMortalityHeads).toBe(5);
    // 5 deaths over the 100 that entered; the 5 slaughtered heads leave the
    // headcount without ever entering the rate's population.
    expect(cohortRow.mortalityRate).toMatchObject({ deaths: 5, population: 100 });
  });

  it('says, on the screen, that slaughter is not mortality', () => {
    expect(dashboard.disclosures.some((line) => line.includes('الذبح'))).toBe(true);
  });

  it('exports slaughter columns in the CSV', () => {
    const csv = buildDashboardCsv(dashboard);
    expect(csv).toContain('الذبح التراكمي');
    expect(csv).toContain('ذبح الفترة');
    expect(csv).toContain('منفصل عن النفوق');
  });
});

/* ----------------------------------------------------------------------- */
/* Migration contract                                                       */
/* ----------------------------------------------------------------------- */

describe('the GF-029 migration', () => {
  it('adds SLAUGHTER as a quantity class guarded to the slaughter command', () => {
    expect(migrationSql).toContain("'SLAUGHTER'");
    expect(migrationSql).toContain("'slaughter-'");
    expect(migrationSql).toContain('record_livestock_slaughter');
  });

  it('creates the register, slaughter events, exits and bookings tables with RLS', () => {
    for (const table of [
      'livestock_animal_profiles',
      'livestock_slaughter_events',
      'livestock_animal_exits',
      'livestock_slaughter_bookings',
    ]) {
      expect(migrationSql).toContain(table);
    }
    expect(migrationSql).toContain('enable row level security');
    expect(migrationSql).toContain('force row level security');
  });

  it('exposes the six commands and the read views', () => {
    for (const fn of [
      'register_livestock_animal',
      'record_livestock_slaughter',
      'mark_livestock_animals_exit',
      'create_livestock_slaughter_booking',
      'cancel_livestock_slaughter_booking',
      'deliver_livestock_slaughter_booking',
    ]) {
      expect(migrationSql).toContain(fn);
    }
    for (const view of [
      'livestock_animal_register_read',
      'livestock_slaughter_events_read',
      'livestock_slaughter_bookings_read',
      'livestock_cohort_slaughter_read',
    ]) {
      expect(migrationSql).toContain(view);
    }
  });

  it('posts no journal entry anywhere: slaughter revenue is a later decision', () => {
    expect(migrationSql).not.toMatch(/insert into public\.journal/i);
    expect(migrationSql).not.toMatch(/journal_batches|journal_lines/i);
  });

  it('leaves the mortality rate view and the sale flow untouched', () => {
    expect(migrationSql).not.toContain('livestock_cohort_mortality_rate');
    expect(migrationSql).not.toContain('sell_livestock_cohort');
    expect(migrationSql).not.toContain('SALE_OUT');
  });
});

/* ----------------------------------------------------------------------- */
/* Duplicate booking guard (GF-029 follow-up)                               */
/* ----------------------------------------------------------------------- */

describe('duplicate slaughter booking guard', () => {
  const guard = readFileSync(
    'supabase/migrations/20261208020000_livestock_slaughter_booking_duplicate_guard.sql',
    'utf8',
  );

  it('rejects a second open booking for the same customer, date and portion', () => {
    expect(guard).toContain('duplicate livestock booking');
    expect(guard).toMatch(/before insert on public\.livestock_slaughter_bookings/i);
    expect(guard).toMatch(/lower\(btrim\(customer_name\)\) = lower\(btrim\(new\.customer_name\)\)/i);
    expect(guard).toMatch(/booked_on = new\.booked_on/i);
    expect(guard).toMatch(/portion = new\.portion/i);
  });

  it('enforces the slot with a unique index that a canceled booking releases', () => {
    expect(guard).toMatch(/create unique index if not exists livestock_slaughter_bookings_unique_open_slot/i);
    expect(guard).toMatch(/where status <> 'CANCELED'/i);
  });

  it('tells the user in plain Arabic what to change', () => {
    const message = livestockErrorMessage('duplicate livestock booking');
    expect(message).toContain('نفس العميل');
    expect(message).toContain('غيّر التاريخ أو الجزء');
  });
});
