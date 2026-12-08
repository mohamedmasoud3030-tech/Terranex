import { createClient } from '@/shared/supabase/server';
import { isMissingColumn, throwOperatorQuery } from '@/shared/supabase/errors';
import type { AnimalRegisterRow, BookingRow } from './animals-queries';
import {
  ANIMAL_SEARCH_LIMIT,
  BOOKING_LIST_LIMIT,
  BOOKING_SEARCH_LIMIT,
  normalizeAnimalNumber,
  normalizePhone,
  type AnimalSearch,
  type BookingSearch,
} from './search-schema';

/**
 * Every list on the animals screen is filtered and cut in the database, so the
 * screen keeps the same speed at 5 heads or 5,000. Nothing here reads a whole
 * table and nothing filters in the browser.
 */

export type AnimalSearchRow = AnimalRegisterRow & Readonly<{
  under_treatment: boolean;
  withdrawal_ends_at: string | null;
  readiness: string | null;
}>;

export type AnimalSearchResult = Readonly<{ rows: AnimalSearchRow[]; total: number }>;

export type BookingSearchRow = BookingRow & Readonly<{ is_late: boolean; booked_today: boolean; wanted_on: string | null }>;

export type BookingSearchResult = Readonly<{ rows: BookingSearchRow[]; total: number }>;

export type BookingSummary = Readonly<{
  total: number;
  today: number;
  waiting: number;
  partial: number;
  ready: number;
  delivered: number;
  canceled: number;
  late: number;
  neededWeightKg: string;
}>;

export type AnimalSummary = Readonly<{
  total: number;
  active: number;
  slaughtered: number;
  sold: number;
  dead: number;
  ready: number;
  treatment: number;
}>;

const DATE_SHAPE = /^\d{4}-\d{2}-\d{2}$/;

const ANIMAL_COLUMNS =
  'animal_id,cohort_id,cohort_reference,species,owner_number,identifier_normalized,sex,entry_date,entry_weight_kg,status,exit_on,slaughter_event_id,withdrawal_ends_at,under_treatment,readiness';
// The colour arrives with 20261228000000; a database older than that still lists.
const ANIMAL_COLUMNS_WITH_COLOR = `${ANIMAL_COLUMNS},color`;
// The register before 20261225000000: everything except the readiness fact.
const ANIMAL_COLUMNS_BEFORE_READINESS =
  'animal_id,cohort_id,cohort_reference,species,owner_number,identifier_normalized,sex,entry_date,entry_weight_kg,status,exit_on,slaughter_event_id,withdrawal_ends_at,under_treatment';
const SUMMARY_COLUMNS = 'total_count,active_count,slaughtered_count,sold_count,dead_count';
const SUMMARY_COLUMNS_WITH_READY = `${SUMMARY_COLUMNS},ready_count`;

const BOOKING_COLUMNS =
  'id,customer_name,customer_phone,customer_address,customer_phone_search,portion,booked_on,pricing_basis,price_minor_units,deposit_minor_units,currency,status,slaughter_event_id,target_weight_kg,remaining_weight_kg,allocated_events,allocated_weight_kg,allocated_at,delivered_on,delivered_weight_kg,total_minor_units,remaining_minor_units,canceled_on,cancel_reason,deposit_disposition,deposit_disposition_note,notes,created_at,is_late,booked_today,wanted_on,amendment_count';

export async function searchAnimals(projectId: string, search: AnimalSearch): Promise<AnimalSearchResult> {
  const client = await createClient();

  const run = (columns: string, withReadiness: boolean) => {
    let query = client
      .from('livestock_animal_search_read')
      .select(columns, { count: 'exact' })
      .eq('project_id', projectId);

    const needle = normalizeAnimalNumber(search.q);
    if (needle) query = query.ilike('identifier_normalized', `%${needle}%`);
    if (search.filter === 'active') query = query.eq('status', 'ACTIVE');
    if (withReadiness && search.filter === 'ready') query = query.eq('readiness', 'READY');
    if (search.filter === 'slaughtered') query = query.eq('status', 'SLAUGHTERED');
    if (search.filter === 'treatment') query = query.eq('under_treatment', true);
    if (search.status !== 'all') query = query.eq('status', search.status);
    if (search.species) query = query.eq('species', search.species);
    if (search.cohortId) query = query.eq('cohort_id', search.cohortId);

    return query.order('owner_number', { ascending: true }).limit(ANIMAL_SEARCH_LIMIT);
  };

  const first = await run(ANIMAL_COLUMNS_WITH_COLOR, true);
  if (!first.error) return { rows: (first.data ?? []) as unknown as AnimalSearchRow[], total: first.count ?? 0 };
  if (!isMissingColumn(first.error)) throwOperatorQuery(first.error);

  // Before 20261228000000 the register has no colour column: list without it
  // rather than take the whole screen down.
  const withoutColor = await run(ANIMAL_COLUMNS, true);
  if (!withoutColor.error) {
    return { rows: (withoutColor.data ?? []) as unknown as AnimalSearchRow[], total: withoutColor.count ?? 0 };
  }
  if (!isMissingColumn(withoutColor.error)) throwOperatorQuery(withoutColor.error);

  // The readiness fact arrives with 20261225000000. Until that migration runs on
  // this database the register still lists, and the ready chip honestly shows
  // nothing rather than taking the whole screen down.
  if (search.filter === 'ready') return { rows: [], total: 0 };
  const second = await run(ANIMAL_COLUMNS_BEFORE_READINESS, false);
  if (second.error) throwOperatorQuery(second.error);
  return { rows: (second.data ?? []) as unknown as AnimalSearchRow[], total: second.count ?? 0 };
}

export async function searchBookings(projectId: string, search: BookingSearch): Promise<BookingSearchResult> {
  const client = await createClient();
  let query = client
    .from('livestock_booking_search_read')
    .select(BOOKING_COLUMNS, { count: 'exact' })
    .eq('project_id', projectId);

  const needle = search.q.toLowerCase();
  // A typed date in the same box is a booking-date search, not a name search.
  if (DATE_SHAPE.test(needle)) query = query.eq('booked_on', needle);
  else if (needle) {
    // The name and the mobile share one box. A number matches however it was
    // typed - 0101..., +20101..., 101... - and a part of one matches too,
    // because the view keeps a digits-only key beside the number itself.
    const clauses = [`customer_search_key.ilike.%${needle}%`];
    const digits = normalizePhone(search.q);
    // Only a search that carries three digits or more reads the number columns,
    // so a name search never pays for them.
    if (digits.length >= 3) {
      clauses.push(`customer_phone_search.ilike.%${digits}%`);
      // The number as it was typed, in case the stored text keeps its shape.
      clauses.push(`customer_phone.ilike.%${needle}%`);
    }
    query = query.or(clauses.join(','));
  }
  if (search.date) query = query.eq('booked_on', search.date);
  if (search.filter === 'today') query = query.eq('booked_today', true);
  if (search.filter === 'late') query = query.eq('is_late', true);
  if (search.filter === 'waiting') query = query.eq('status', 'OPEN');
  if (search.filter === 'ready') query = query.eq('status', 'ALLOCATED');
  if (search.filter === 'delivered') query = query.eq('status', 'DELIVERED');
  if (search.status !== 'all') query = query.eq('status', search.status);

  const { data, error, count } = await query
    .order('booked_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(BOOKING_SEARCH_LIMIT);
  if (error) throwOperatorQuery(error);
  return { rows: (data ?? []) as unknown as BookingSearchRow[], total: count ?? 0 };
}

/**
 * The unfiltered bookings screen: the bookings still in play, oldest first so
 * the longest-waiting customer is on top, plus the last few closed ones.
 */
export async function getBookingLists(projectId: string): Promise<Readonly<{
  active: BookingSearchRow[];
  delivered: BookingSearchRow[];
  canceled: BookingSearchRow[];
}>> {
  const client = await createClient();
  const [active, delivered, canceled] = await Promise.all([
    client.from('livestock_booking_search_read').select(BOOKING_COLUMNS)
      .eq('project_id', projectId).in('status', ['OPEN', 'PARTIAL', 'ALLOCATED'])
      .order('booked_on', { ascending: true }).order('created_at', { ascending: true })
      .limit(BOOKING_LIST_LIMIT * 5),
    client.from('livestock_booking_search_read').select(BOOKING_COLUMNS)
      .eq('project_id', projectId).eq('status', 'DELIVERED')
      .order('delivered_on', { ascending: false }).limit(BOOKING_LIST_LIMIT),
    client.from('livestock_booking_search_read').select(BOOKING_COLUMNS)
      .eq('project_id', projectId).eq('status', 'CANCELED')
      .order('canceled_on', { ascending: false }).limit(BOOKING_LIST_LIMIT),
  ]);
  if (active.error) throwOperatorQuery(active.error);
  if (delivered.error) throwOperatorQuery(delivered.error);
  if (canceled.error) throwOperatorQuery(canceled.error);
  return {
    active: (active.data ?? []) as unknown as BookingSearchRow[],
    delivered: (delivered.data ?? []) as unknown as BookingSearchRow[],
    canceled: (canceled.data ?? []) as unknown as BookingSearchRow[],
  };
}

/** Exact counts for the day summary, counted in the database. */export async function getBookingSummary(projectId: string): Promise<BookingSummary | null> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_booking_summary_read')
    .select('total_count,today_count,waiting_count,partial_count,ready_count,delivered_count,canceled_count,late_count,needed_weight_kg')
    .eq('project_id', projectId)
    .maybeSingle();
  if (error) throwOperatorQuery(error);
  if (!data) return null;
  const row = data as unknown as Record<string, number | string>;
  return {
    total: Number(row.total_count ?? 0),
    today: Number(row.today_count ?? 0),
    waiting: Number(row.waiting_count ?? 0),
    partial: Number(row.partial_count ?? 0),
    ready: Number(row.ready_count ?? 0),
    delivered: Number(row.delivered_count ?? 0),
    canceled: Number(row.canceled_count ?? 0),
    late: Number(row.late_count ?? 0),
    neededWeightKg: String(row.needed_weight_kg ?? '0'),
  };
}

/** Exact animal counts per status, plus how many heads are inside a withdrawal window. */
export async function getAnimalSummary(projectId: string): Promise<AnimalSummary> {
  const client = await createClient();
  const summaryRow = async (): Promise<Record<string, number>> => {
    const first = await client.from('livestock_animal_summary_read')
      .select(SUMMARY_COLUMNS_WITH_READY)
      .eq('project_id', projectId).maybeSingle();
    if (!first.error) return (first.data ?? {}) as unknown as Record<string, number>;
    if (!isMissingColumn(first.error)) throwOperatorQuery(first.error);
    // ready_count arrives with 20261225000000; without it the counts are the
    // same screen minus the ready chip's number.
    const older = await client.from('livestock_animal_summary_read')
      .select(SUMMARY_COLUMNS)
      .eq('project_id', projectId).maybeSingle();
    if (older.error) throwOperatorQuery(older.error);
    return (older.data ?? {}) as unknown as Record<string, number>;
  };
  const [row, treatment] = await Promise.all([
    summaryRow(),
    client.from('livestock_under_treatment_read')
      .select('animal_id', { count: 'exact', head: true }).eq('project_id', projectId),
  ]);
  if (treatment.error) throwOperatorQuery(treatment.error);
  return {
    total: Number(row.total_count ?? 0),
    active: Number(row.active_count ?? 0),
    slaughtered: Number(row.slaughtered_count ?? 0),
    sold: Number(row.sold_count ?? 0),
    dead: Number(row.dead_count ?? 0),
    ready: Number(row.ready_count ?? 0),
    treatment: Number(treatment.count ?? 0),
  };
}
