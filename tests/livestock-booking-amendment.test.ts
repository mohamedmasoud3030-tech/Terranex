import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { livestockErrorMessage } from '../src/features/livestock/errors';
import {
  BOOKING_PORTIONS,
  amendBookingSchema,
  bookingSchema,
  normalizeCustomerPhone,
} from '../src/features/livestock/animals-schema';
import {
  amendBookingRpcArguments,
  bookingRpcArguments,
} from '../src/features/livestock/animals-rpc';
import {
  bookingActions,
  majorUnitsText,
} from '../src/features/livestock/booking-workflow';

const migration = readFileSync(
  'supabase/migrations/20261209040000_livestock_booking_amend_and_contact.sql',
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
/* The customer's mobile                                                    */
/* ----------------------------------------------------------------------- */

describe('customer phone', () => {
  it('reads an Egyptian mobile however it was typed', () => {
    for (const typed of [
      '01012345678',
      '0101 234 5678',
      '0101-234-5678',
      '+201012345678',
      '00201012345678',
      '201012345678',
      ' 01012345678 ',
    ]) {
      expect(normalizeCustomerPhone(typed)).toBe('01012345678');
    }
  });

  it('accepts every Egyptian mobile prefix the networks use', () => {
    expect(normalizeCustomerPhone('01112345678')).toBe('01112345678');
    expect(normalizeCustomerPhone('01212345678')).toBe('01212345678');
    expect(normalizeCustomerPhone('01512345678')).toBe('01512345678');
  });

  it('accepts an Egyptian landline', () => {
    expect(normalizeCustomerPhone('034567890')).toBe('034567890');
  });

  it('keeps a number from abroad with its country code', () => {
    expect(normalizeCustomerPhone('+447911123456')).toBe('+447911123456');
  });

  it('refuses what is not a number', () => {
    expect(normalizeCustomerPhone('')).toBeNull();
    expect(normalizeCustomerPhone('   ')).toBeNull();
    expect(normalizeCustomerPhone(null)).toBeNull();
    expect(normalizeCustomerPhone('0101234')).toBeNull();
    expect(normalizeCustomerPhone('0101234567890123456')).toBeNull();
    expect(normalizeCustomerPhone('0101234567a')).toBeNull();
    expect(normalizeCustomerPhone('not a phone')).toBeNull();
  });
});

/* ----------------------------------------------------------------------- */
/* Creating a booking with the contact details                              */
/* ----------------------------------------------------------------------- */

describe('booking form', () => {
  const base = {
    ...CTX,
    customerName: 'أحمد محمود',
    portion: 'HALF' as const,
    bookedOn: '2026-12-10',
    pricingBasis: 'PER_PORTION' as const,
    price: '45000',
    deposit: '10000',
  };

  it('takes the phone, the address and the wanted date as optional', () => {
    const parsed = bookingSchema.parse({ ...base, customerPhone: '', customerAddress: '', wantedOn: '' });
    expect(parsed.customerPhone ?? null).toBeNull();
    expect(parsed.customerAddress ?? null).toBeNull();
    expect(parsed.wantedOn ?? null).toBeNull();
  });

  it('takes a valid Egyptian mobile and the wanted date', () => {
    const parsed = bookingSchema.parse({
      ...base, customerPhone: '0101 234 5678', customerAddress: 'شارع الجيش، المنصورة', wantedOn: '2026-12-20',
    });
    expect(parsed.customerPhone).toBe('0101 234 5678');
    expect(parsed.wantedOn).toBe('2026-12-20');
  });

  it('refuses a phone that is not a number', () => {
    const parsed = bookingSchema.safeParse({ ...base, customerPhone: '0101234' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.message).toContain('01012345678');
    }
  });

  it('refuses a wanted date before the booking date', () => {
    const parsed = bookingSchema.safeParse({ ...base, wantedOn: '2026-12-01' });
    expect(parsed.success).toBe(false);
  });

  it('sends the normalized phone and the wanted date to the database', () => {
    const args = bookingRpcArguments(
      bookingSchema.parse({
        ...base, customerPhone: '+20 101 234 5678', customerAddress: 'المنصورة', wantedOn: '2026-12-20',
      }),
      'EGP',
    );
    expect(args.p_customer_phone).toBe('01012345678');
    expect(args.p_customer_address).toBe('المنصورة');
    expect(args.p_wanted_on).toBe('2026-12-20');
    expect(args.p_price_minor_units).toBe('4500000');
  });

  it('sends nulls when nothing was typed', () => {
    const args = bookingRpcArguments(bookingSchema.parse(base), 'EGP');
    expect(args.p_customer_phone).toBeNull();
    expect(args.p_customer_address).toBeNull();
    expect(args.p_wanted_on).toBeNull();
  });
});

/* ----------------------------------------------------------------------- */
/* Amending a booking                                                       */
/* ----------------------------------------------------------------------- */

describe('amendment form', () => {
  const base = {
    ...CTX,
    bookingId: UUID,
    portion: 'QUARTER' as const,
    pricingBasis: 'PER_KG' as const,
    price: '315',
    deposit: '0',
    reason: 'العميل غيّر طلبه',
  };

  it('converts a quarter booking to a half with a new price', () => {
    const parsed = amendBookingSchema.parse({ ...base, portion: 'HALF', price: '600' });
    expect(parsed.portion).toBe('HALF');
    expect(BOOKING_PORTIONS).toContain(parsed.portion);
  });

  it('requires a reason for the change', () => {
    const parsed = amendBookingSchema.safeParse({ ...base, reason: '' });
    expect(parsed.success).toBe(false);
  });

  it('takes an empty phone and address as "clear them"', () => {
    const parsed = amendBookingSchema.parse({ ...base, customerPhone: '', customerAddress: '' });
    const args = amendBookingRpcArguments(parsed, 'EGP');
    expect(args.p_customer_phone).toBe('');
    expect(args.p_customer_address).toBe('');
  });

  it('normalizes a phone that was typed', () => {
    const parsed = amendBookingSchema.parse({ ...base, customerPhone: '+20 111 234 5678' });
    const args = amendBookingRpcArguments(parsed, 'EGP');
    expect(args.p_customer_phone).toBe('01112345678');
  });

  it('refuses a phone that is not a number', () => {
    expect(amendBookingSchema.safeParse({ ...base, customerPhone: '0111' }).success).toBe(false);
  });

  it('tells the database to clear the wanted date when it is empty', () => {
    const cleared = amendBookingRpcArguments(amendBookingSchema.parse({ ...base, wantedOn: '' }), 'EGP');
    expect(cleared.p_clear_wanted_on).toBe(true);
    expect(cleared.p_wanted_on).toBeNull();

    const kept = amendBookingRpcArguments(amendBookingSchema.parse({ ...base, wantedOn: '2026-12-24' }), 'EGP');
    expect(kept.p_clear_wanted_on).toBe(false);
    expect(kept.p_wanted_on).toBe('2026-12-24');
  });

  it('sends the amount in minor units of the project currency', () => {
    const args = amendBookingRpcArguments(amendBookingSchema.parse({ ...base, price: '600', deposit: '50' }), 'EGP');
    expect(args.p_price_minor_units).toBe('60000');
    expect(args.p_deposit_minor_units).toBe('5000');
  });
});

/* ----------------------------------------------------------------------- */
/* Who may be amended                                                       */
/* ----------------------------------------------------------------------- */

describe('amendment gate', () => {
  it('offers the amendment only while nothing is allocated', () => {
    expect(bookingActions('OPEN').amend).toBe(true);
    expect(bookingActions('PARTIAL').amend).toBe(false);
    expect(bookingActions('ALLOCATED').amend).toBe(false);
    expect(bookingActions('DELIVERED').amend).toBe(false);
    expect(bookingActions('CANCELED').amend).toBe(false);
  });

  it('keeps cancel available wherever the terms freeze', () => {
    expect(bookingActions('PARTIAL').cancel).toBe(true);
    expect(bookingActions('ALLOCATED').cancel).toBe(true);
  });
});

/* ----------------------------------------------------------------------- */
/* The number the edit form starts from                                     */
/* ----------------------------------------------------------------------- */

describe('majorUnitsText', () => {
  it('shows the amount the owner typed', () => {
    expect(majorUnitsText('4500000', 2)).toBe('45000');
    expect(majorUnitsText('4500050', 2)).toBe('45000.5');
    expect(majorUnitsText('0', 2)).toBe('0');
    expect(majorUnitsText('31500', 2)).toBe('315');
  });

  it('is empty for a value that is not a whole number of minor units', () => {
    expect(majorUnitsText('abc', 2)).toBe('');
  });
});

/* ----------------------------------------------------------------------- */
/* Arabic error messages                                                    */
/* ----------------------------------------------------------------------- */

describe('amendment errors in Arabic', () => {
  it('explains that an allocated booking cannot be amended', () => {
    expect(livestockErrorMessage('a livestock booking can only be amended while nothing is allocated to it (status PARTIAL)'))
      .toContain('مينفعش يتعدّل');
  });

  it('explains a wrong phone number', () => {
    expect(livestockErrorMessage('invalid booking customer phone')).toContain('01012345678');
  });

  it('explains a missing reason', () => {
    expect(livestockErrorMessage('booking amendment reason required')).toContain('سبب التعديل');
  });
});

/* ----------------------------------------------------------------------- */
/* The migration says what the code expects                                 */
/* ----------------------------------------------------------------------- */

describe('GF-030b migration contract', () => {
  it('adds the contact columns and the wanted date without touching an existing column', () => {
    expect(migrationSql).toContain('add column if not exists customer_phone text');
    expect(migrationSql).toContain('add column if not exists customer_address text');
    expect(migrationSql).toContain('add column if not exists wanted_on date');
    expect(migrationSql).not.toMatch(/drop column/i);
    expect(migrationSql).not.toMatch(/alter column/i);
  });

  it('exposes them on the read view the search and the documents read', () => {
    expect(migrationSql).toContain('b.customer_phone, b.customer_address, b.wanted_on');
    expect(migrationSql).toContain('as amendment_count');
  });

  it('logs every amendment with before and after, immutably', () => {
    expect(migrationSql).toContain('create table if not exists public.livestock_booking_amendments');
    expect(migrationSql).toContain('before_values jsonb not null');
    expect(migrationSql).toContain('after_values jsonb not null');
    expect(migrationSql).toContain('livestock booking amendments cannot be deleted');
    expect(migrationSql).toContain('livestock booking amendments are immutable');
  });

  it('freezes the terms once meat is allocated', () => {
    expect(migrationSql).toContain('a livestock booking that took meat cannot be amended; cancel it instead');
    expect(migrationSql).toContain('a livestock booking can only be amended while nothing is allocated to it');
    expect(migrationSql).toContain("set_config('gf030.amend', 'on', true)");
    expect(migrationSql).toContain("set_config('gf030.amend', 'off', true)");
  });

  it('creates a booking with the contact details in one command', () => {
    expect(migrationSql).toContain('p_customer_phone text default null, p_customer_address text default null');
    expect(migrationSql).toContain('p_wanted_on date default null');
    expect(migrationSql).toContain('v_phone, v_address, p_wanted_on');
  });

  it('moves no money and posts no journal entry', () => {
    expect(migrationSql).not.toMatch(/journal_batches/i);
    expect(migrationSql).not.toMatch(/insert into public\.journal/i);
    expect(migrationSql).not.toMatch(/payment|collection/i);
  });

  it('keeps the new objects default-deny', () => {
    expect(migrationSql).toContain('revoke all on public.livestock_booking_amendments from public, anon, authenticated');
    expect(migrationSql).toContain('grant select on public.livestock_booking_amendments to authenticated');
    expect(migrationSql).toContain('to authenticated');
    expect(migrationSql).not.toMatch(/grant [a-z ]*to anon/i);
  });
});

describe('direct-column booking read model keeps every column', () => {
  const direct = readFileSync(
    'supabase/migrations/20261224000000_livestock_booking_reads_direct_columns.sql', 'utf8');
  const searchView = direct.slice(
    direct.indexOf('create or replace view public.livestock_booking_search_read'),
    direct.indexOf('create or replace view public.livestock_booking_summary_read'));

  it('keeps amendment_count, which 20261221000000 added last', () => {
    expect(searchView).toContain('as amendment_count');
  });

  it('reads the contact and promised date off the columns, not the row JSON', () => {
    expect(searchView).toContain('b.customer_phone');
    expect(searchView).toContain('b.wanted_on');
    expect(searchView).not.toContain('to_jsonb(b)');
  });
});
