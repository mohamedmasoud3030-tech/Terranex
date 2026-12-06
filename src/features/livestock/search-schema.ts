import { ANIMAL_STATUSES, BOOKING_STATUSES, type AnimalStatus, type BookingStatus } from './animals-schema';

/**
 * Search and one-tap filters for the two lists that grow with the farm: the
 * animal register and the customer bookings.
 *
 * Everything here is pure: the screen turns a query string into typed filters,
 * and the same values come back out as links, so a filter is a URL a person can
 * bookmark, share or refresh. The database does the filtering (see
 * search-queries.ts); nothing is filtered in the browser.
 */

/**
 * A booking is late when the customer is still waiting for it (open, part
 * served, or ready but not handed over) and the booking date is this many days
 * old or more. The farm keeps no promised delivery date, so this is the only
 * lateness its recorded facts support. The number is printed on the chip so the
 * owner always sees the rule he is looking at.
 */
export const LATE_AFTER_DAYS = 7;

export const ANIMAL_QUICK_FILTERS = ['all', 'active', 'ready', 'slaughtered', 'treatment'] as const;
export type AnimalQuickFilter = (typeof ANIMAL_QUICK_FILTERS)[number];
export const ANIMAL_QUICK_FILTER_LABEL: Record<AnimalQuickFilter, string> = {
  all: 'الكل',
  active: 'نشط',
  ready: 'جاهز للذبح',
  slaughtered: 'مذبوح',
  treatment: 'تحت علاج',
};
export const ANIMAL_QUICK_FILTER_HINT: Record<AnimalQuickFilter, string> = {
  all: 'كل الحيوانات المسجلة بالرقم',
  active: 'الحيوانات اللي لسه في المزرعة',
  ready: 'الحيوانات اللي وصلت وزنها المستهدف ومش في فترة سحب دواء',
  slaughtered: 'الحيوانات اللي اتذبحت',
  treatment: 'الحيوانات اللي في فترة سحب دواء لسه ما خلصتش',
};

export const BOOKING_QUICK_FILTERS = ['all', 'today', 'late', 'waiting', 'ready', 'delivered'] as const;
export type BookingQuickFilter = (typeof BOOKING_QUICK_FILTERS)[number];
export const BOOKING_QUICK_FILTER_LABEL: Record<BookingQuickFilter, string> = {
  all: 'الكل',
  today: 'حجوزات النهاردة',
  late: 'متأخرة',
  waiting: 'مستنية ذبح',
  ready: 'جاهزة للتسليم',
  delivered: 'اتسلّمت',
};
export const BOOKING_QUICK_FILTER_HINT: Record<BookingQuickFilter, string> = {
  all: 'كل الحجوزات',
  today: 'الحجوزات اللي تاريخها النهاردة',
  late: `حجز لسه ما اتسلّمتش وعدّى ميعاده، أو عدّى على تاريخه ${LATE_AFTER_DAYS} أيام من غير ميعاد`,
  waiting: 'مستنية الذبح',
  ready: 'نصيبها كله موجود ومستنية التسليم',
  delivered: 'اتسلّمت للعميل',
};

/** Rows a search shows at once. The count line says how many matched in total. */
export const ANIMAL_SEARCH_LIMIT = 50;
export const BOOKING_SEARCH_LIMIT = 50;
/** Rows per list on the unfiltered bookings screen. */
export const BOOKING_LIST_LIMIT = 12;

/** The number as a person typed it, in the form the database compares: no spaces or dashes, upper case. */
export const normalizeAnimalNumber = (value: string) => value.trim().replace(/[\s-]+/g, '').toUpperCase();

/**
 * A phone number the way the farm types it, reduced to the digits that matter:
 * "0101 234 5678", "+20 101 234 5678" and "1012345678" are the same customer.
 * The database stores the same reduction in customer_phone_search.
 */
export const normalizePhone = (value: string) =>
  value.replace(/[^0-9]/g, '').replace(/^(00)?20/, '').replace(/^0/, '');

/** A search that is only a phone number is a phone search, not a name search. */
export const looksLikePhone = (value: string) => {
  const text = value.trim();
  const digits = text.replace(/[^0-9]/g, '');
  return /^[+0-9][0-9+\s-]{5,}$/.test(text) && !DATE_SHAPE.test(text) && digits.length >= 8;
};

/** What a search box may contain: no LIKE wildcards and no filter syntax. */
export const cleanSearchText = (value: string) =>
  value.replace(/[%_,()\\*"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

const DATE_SHAPE = /^\d{4}-\d{2}-\d{2}$/;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

const pickOne = <T extends string>(allowed: readonly T[], value: string, fallback: T): T =>
  (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

const pick = <T extends string>(allowed: readonly T[], value: string): T | null =>
  (allowed as readonly string[]).includes(value) ? (value as T) : null;

export type AnimalSearch = Readonly<{
  q: string;
  filter: AnimalQuickFilter;
  status: AnimalStatus | 'all';
  species: string;
  cohortId: string;
}>;

export type BookingSearch = Readonly<{
  q: string;
  filter: BookingQuickFilter;
  status: BookingStatus | 'all';
  date: string;
}>;

export function parseAnimalSearch(params: Record<string, string | string[] | undefined>): AnimalSearch {
  const filter = pickOne(ANIMAL_QUICK_FILTERS, first(params.filter), 'all');
  const picked = pick(ANIMAL_STATUSES, first(params.status));
  const species = cleanSearchText(first(params.species)).toUpperCase().slice(0, 20);
  const cohortId = first(params.cohort).trim();
  return {
    q: cleanSearchText(first(params.q)),
    filter,
    // A quick filter is the answer to "which status"; the extra status picker
    // only applies when no quick filter is on.
    status: filter === 'all' && picked ? picked : 'all',
    species: /^[A-Z]+$/.test(species) ? species : '',
    cohortId: /^[0-9a-fA-F-]{36}$/.test(cohortId) ? cohortId : '',
  };
}

export function parseBookingSearch(params: Record<string, string | string[] | undefined>): BookingSearch {
  const filter = pickOne(BOOKING_QUICK_FILTERS, first(params.bfilter), 'all');
  const picked = pick(BOOKING_STATUSES, first(params.bstatus));
  const date = first(params.bdate).trim();
  return {
    q: cleanSearchText(first(params.bq)),
    filter,
    status: filter === 'all' && picked ? picked : 'all',
    date: DATE_SHAPE.test(date) ? date : '',
  };
}

/** True when the person asked the animal list for something specific. */
export const isAnimalSearchActive = (search: AnimalSearch) =>
  search.q !== '' || search.filter !== 'all' || search.status !== 'all' || search.species !== '' || search.cohortId !== '';

/** True when the person asked the booking list for something specific. */
export const isBookingSearchActive = (search: BookingSearch) =>
  search.q !== '' || search.filter !== 'all' || search.status !== 'all' || search.date !== '';

const queryString = (pairs: readonly (readonly [string, string])[]) => {
  const parts = pairs.filter(([, value]) => value !== '').map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
  return parts.length === 0 ? '' : `?${parts.join('&')}`;
};

export function animalSearchHref(base: string, search: Partial<AnimalSearch>, hash = '#register'): string {
  const merged = { ...parseAnimalSearch({}), ...search };
  const params = queryString([
    ['q', merged.q],
    ['filter', merged.filter === 'all' ? '' : merged.filter],
    ['status', merged.status === 'all' ? '' : merged.status],
    ['species', merged.species],
    ['cohort', merged.cohortId],
  ]);
  return `${base}${params}${hash}`;
}

export function bookingSearchHref(base: string, search: Partial<BookingSearch>, hash = '#bookings'): string {
  const merged = { ...parseBookingSearch({}), ...search };
  const params = queryString([
    ['bq', merged.q],
    ['bfilter', merged.filter === 'all' ? '' : merged.filter],
    ['bstatus', merged.status === 'all' ? '' : merged.status],
    ['bdate', merged.date],
  ]);
  return `${base}${params}${hash}`;
}
