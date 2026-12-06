import { readFileSync } from 'node:fs';
import { isMissingColumn } from '@/shared/supabase/errors';
import { describe, expect, it } from 'vitest';
import {
  ANIMAL_QUICK_FILTER_LABEL,
  ANIMAL_QUICK_FILTERS,
  BOOKING_QUICK_FILTER_HINT,
  BOOKING_QUICK_FILTER_LABEL,
  BOOKING_QUICK_FILTERS,
  LATE_AFTER_DAYS,
  animalSearchHref,
  bookingSearchHref,
  cleanSearchText,
  isAnimalSearchActive,
  isBookingSearchActive,
  looksLikePhone,
  normalizeAnimalNumber,
  normalizePhone,
  parseAnimalSearch,
  parseBookingSearch,
} from '../src/features/livestock/search-schema';

const migration = readFileSync('supabase/migrations/20261220000000_livestock_search_and_filters.sql', 'utf8');

describe('animal number search', () => {
  it('finds K-101 however the owner types it', () => {
    expect(normalizeAnimalNumber('K-101')).toBe('K101');
    expect(normalizeAnimalNumber(' k 101 ')).toBe('K101');
    expect(normalizeAnimalNumber('k\t101')).toBe('K101');
  });

  it('drops LIKE wildcards so a typed % cannot ask for everything', () => {
    expect(cleanSearchText('%')).toBe('');
    expect(cleanSearchText('K%101')).toBe('K 101');
    expect(cleanSearchText('  أحمد   علي  ')).toBe('أحمد علي');
  });

  it('defaults to the whole register, not to active only', () => {
    const search = parseAnimalSearch({});
    expect(search).toEqual({ q: '', filter: 'all', status: 'all', species: '', cohortId: '' });
    expect(isAnimalSearchActive(search)).toBe(false);
  });

  it('keeps the quick filter and drops a contradicting status picker', () => {
    const search = parseAnimalSearch({ filter: 'treatment', status: 'DEAD' });
    expect(search.filter).toBe('treatment');
    expect(search.status).toBe('all');
  });

  it('accepts only real statuses, real species and a real cohort id', () => {
    expect(parseAnimalSearch({ status: 'DEAD' }).status).toBe('DEAD');
    expect(parseAnimalSearch({ status: 'NOT_A_STATUS' }).status).toBe('all');
    expect(parseAnimalSearch({ species: 'sheep' }).species).toBe('SHEEP');
    expect(parseAnimalSearch({ species: 'sheep; drop table' }).species).toBe('');
    expect(parseAnimalSearch({ cohort: '44444444-4444-4444-8444-444444444441' }).cohortId)
      .toBe('44444444-4444-4444-8444-444444444441');
    expect(parseAnimalSearch({ cohort: 'not-a-uuid' }).cohortId).toBe('');
  });
});

describe('booking search', () => {
  it('starts empty and unfiltered', () => {
    const search = parseBookingSearch({});
    expect(search).toEqual({ q: '', filter: 'all', status: 'all', date: '' });
    expect(isBookingSearchActive(search)).toBe(false);
  });

  it('accepts a booking date and rejects anything else', () => {
    expect(parseBookingSearch({ bdate: '2026-12-05' }).date).toBe('2026-12-05');
    expect(parseBookingSearch({ bdate: '05/12/2026' }).date).toBe('');
    expect(parseBookingSearch({ bdate: '2026-12-05; drop' }).date).toBe('');
  });

  it('carries every quick filter the owner asked for', () => {
    expect([...BOOKING_QUICK_FILTERS]).toEqual(['all', 'today', 'late', 'waiting', 'ready', 'delivered']);
    expect(BOOKING_QUICK_FILTER_HINT.late).toContain(String(LATE_AFTER_DAYS));
    expect([...ANIMAL_QUICK_FILTERS]).toEqual(['all', 'active', 'ready', 'slaughtered', 'treatment']);
    expect(ANIMAL_QUICK_FILTER_LABEL.treatment).toBe('تحت علاج');
  });

  it('reads the late rule from one place', () => {
    expect(LATE_AFTER_DAYS).toBe(7);
    // The database and the screen must print the same number.
    expect(migration).toContain('b.booked_on <= t.today - 7');
    // A booking with a promised date is late once that date passes.
    expect(migration).toContain("to_jsonb(b) ->> 'wanted_on'");
  });
});

describe('phone search', () => {
  it('treats the three ways a customer types the same number as one number', () => {
    expect(normalizePhone('01012345678')).toBe('1012345678');
    expect(normalizePhone('+20 101 234 5678')).toBe('1012345678');
    expect(normalizePhone('0020-101-234-5678')).toBe('1012345678');
    expect(normalizePhone('1012345678')).toBe('1012345678');
  });

  it('knows a phone number from a customer name or a date', () => {
    expect(looksLikePhone('01012345678')).toBe(true);
    expect(looksLikePhone('+20 101 234 5678')).toBe(true);
    expect(looksLikePhone('أحمد مصطفى')).toBe(false);
    expect(looksLikePhone('2026-12-05')).toBe(false);
  });

  it('reads the phone from the booking search view', () => {
    expect(migration).toContain('customer_phone_search');
    expect(migration).toContain("'^(00)?20'");
    // The phone columns are read off the row, so the view works before and
    // after the bookings work that adds them lands.
    expect(migration).toContain("to_jsonb(b) ->> 'customer_phone'");
  });

  it('searches the name and the number in one box', () => {
    expect(normalizePhone('0101')).toBe('101');
    const queries = readFileSync('src/features/livestock/search-queries.ts', 'utf8');
    expect(queries).toContain('customer_search_key.ilike');
    expect(queries).toContain('customer_phone_search.ilike');
    expect(queries).toContain('customer_phone.ilike');
  });
});

describe('filter links', () => {
  const base = '/projects/p1/livestock/animals';

  it('keeps the list clean when nothing is filtered', () => {
    expect(animalSearchHref(base, {})).toBe(`${base}#register`);
    expect(bookingSearchHref(base, {})).toBe(`${base}#bookings`);
  });

  it('writes a filter as a shareable link and encodes Arabic', () => {
    expect(animalSearchHref(base, { q: 'K-101', filter: 'treatment' }))
      .toBe(`${base}?q=K-101&filter=treatment#register`);
    expect(bookingSearchHref(base, { q: 'أحمد علي' }))
      .toBe(`${base}?bq=${encodeURIComponent('أحمد علي')}#bookings`);
  });

  it('keeps the search text when the owner taps another chip', () => {
    const href = bookingSearchHref(base, { q: 'منى', filter: 'late' });
    expect(href).toContain('bq=%D9%85%D9%86%D9%89');
    expect(href).toContain('bfilter=late');
  });
});

describe('search read models', () => {
  it('answers the treatment filter from a medicine withdrawal window', () => {
    expect(migration).toContain('livestock_under_treatment_read');
    expect(migration).toContain('withdrawal_ends_at > now()');
  });

  it('indexes the number, the customer name and the booking date', () => {
    expect(migration).toContain('livestock_animals_number_trgm_idx');
    expect(migration).toContain('livestock_slaughter_bookings_name_trgm_idx');
    expect(migration).toContain('livestock_slaughter_bookings_booked_idx');
  });

  it('counts the buckets in the database, not in the browser', () => {
    expect(migration).toContain('livestock_booking_summary_read');
    expect(migration).toContain('late_count');
    expect(migration).toContain('needed_weight_kg');
  });

  it('adds no column and changes no existing view', () => {
    expect(migration).not.toMatch(/alter table/i);
    expect(migration).not.toMatch(/drop view/i);
  });
});

describe('ready-to-slaughter filter', () => {
  const readyMigration = readFileSync(
    'supabase/migrations/20261225000000_livestock_animal_slaughter_ready_filter.sql', 'utf8');

  it('carries the readiness fact onto the animal search read model', () => {
    expect(readyMigration).toContain('public.livestock_head_readiness_read');
    expect(readyMigration).toContain('hr.readiness');
  });

  it('counts ready heads in the summary', () => {
    expect(readyMigration).toContain("count(*) filter (where hr.readiness = 'READY')::integer as ready_count");
  });

  it('keeps the read models default-deny', () => {
    expect(readyMigration).toContain('revoke all on public.livestock_animal_search_read from public, anon');
    expect(readyMigration).toContain('grant select on public.livestock_animal_search_read to authenticated');
  });
});

describe('read models that predate a migration', () => {
  it('recognises a column the read model has not been given yet', () => {
    expect(isMissingColumn({ code: '42703', message: 'column livestock_animal_search_read.readiness does not exist' })).toBe(true);
    expect(isMissingColumn({
      code: 'PGRST204',
      message: "Could not find the 'ready_count' column of 'livestock_animal_summary_read' in the schema cache",
    })).toBe(true);
  });

  it('leaves every other failure to the operator error', () => {
    expect(isMissingColumn({ code: '42501', message: 'permission denied for view livestock_animal_search_read' })).toBe(false);
    expect(isMissingColumn({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' })).toBe(false);
    expect(isMissingColumn(null)).toBe(false);
  });

  it('the register asks for the older read model when the readiness column is absent', () => {
    const source = readFileSync('src/features/livestock/search-queries.ts', 'utf8');
    expect(source).toContain('ANIMAL_COLUMNS_BEFORE_READINESS');
    expect(source).toContain('SUMMARY_COLUMNS_WITH_READY');
  });
});
