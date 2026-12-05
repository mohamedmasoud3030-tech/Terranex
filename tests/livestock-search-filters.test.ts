import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ANIMAL_QUICK_FILTER_LABEL,
  ANIMAL_QUICK_FILTERS,
  BOOKING_QUICK_FILTER_LABEL,
  BOOKING_QUICK_FILTERS,
  LATE_AFTER_DAYS,
  animalSearchHref,
  bookingSearchHref,
  cleanSearchText,
  isAnimalSearchActive,
  isBookingSearchActive,
  normalizeAnimalNumber,
  parseAnimalSearch,
  parseBookingSearch,
} from '../src/features/livestock/search-schema';

const migration = readFileSync('supabase/migrations/20261209020000_livestock_search_and_filters.sql', 'utf8');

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
    expect(BOOKING_QUICK_FILTER_LABEL.late).toContain(String(LATE_AFTER_DAYS));
    expect([...ANIMAL_QUICK_FILTERS]).toEqual(['all', 'active', 'slaughtered', 'treatment']);
    expect(ANIMAL_QUICK_FILTER_LABEL.treatment).toBe('تحت علاج');
  });

  it('reads the late rule from one place', () => {
    expect(LATE_AFTER_DAYS).toBe(7);
    // The database and the screen must print the same number.
    expect(migration).toContain('public.org_today(b.organization_id) - 7');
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
