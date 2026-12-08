import { createClient } from '@/shared/supabase/server';
import { throwOperatorQuery } from '@/shared/supabase/errors';
import type { AnimalStatus, BookingPortion, BookingPricing, BookingStatus } from './animals-schema';

export type AnimalRegisterRow = {
  animal_id: string;
  cohort_id: string;
  cohort_reference: string;
  species: string;
  owner_number: string;
  identifier_normalized: string;
  sex: string;
  entry_date: string | null;
  entry_weight_kg: string | null;
  status: AnimalStatus;
  exit_on: string | null;
  slaughter_event_id: string | null;
  /** Owner's own description of the coat. Absent until 20261228000000 runs. */
  color?: string | null;
};

export type SlaughterEventRow = {
  id: string;
  cohort_id: string;
  cohort_reference: string;
  effective_at: string;
  heads: number;
  total_weight_kg: string;
  weight_basis: 'LIVE' | 'CARCASS';
  capacity_units: number;
  allocated_units: number;
  unallocated_units: number;
  animal_count: number;
  notes: string | null;
  allocated_weight_kg: string;
  available_weight_kg: string;
  live_weight_kg: string | null;
};

export type BookingRow = {
  id: string;
  project_id: string;
  customer_name: string;
  portion: BookingPortion;
  booked_on: string;
  pricing_basis: BookingPricing;
  price_minor_units: string;
  deposit_minor_units: string;
  currency: string;
  status: BookingStatus;
  slaughter_event_id: string | null;
  target_weight_kg: string | null;
  remaining_weight_kg: string;
  allocated_events: number;
  allocated_weight_kg: string | null;
  allocated_at: string | null;
  delivered_on: string | null;
  delivered_weight_kg: string | null;
  total_minor_units: string | null;
  remaining_minor_units: string | null;
  canceled_on: string | null;
  cancel_reason: string | null;
  deposit_disposition: string | null;
  deposit_disposition_note: string | null;
  customer_phone: string | null;
  customer_address: string | null;
  wanted_on: string | null;
  amendment_count: number;
  notes: string | null;
  created_at: string;
};

export type MeatStockRow = {
  slaughtered_weight_kg: string;
  booked_weight_kg: string;
  available_weight_kg: string;
};

const REGISTER_COLUMNS =
  'animal_id,cohort_id,cohort_reference,species,owner_number,identifier_normalized,sex,entry_date,entry_weight_kg,status,exit_on,slaughter_event_id';

/** Normalizes an owner number the way the database does, so a search finds "k-101" for "K 101". */
export const normalizeAnimalNumber = (value: string) => value.trim().replace(/[\s-]+/g, '').toUpperCase();

export async function getAnimalRegister(projectId: string, search = ''): Promise<AnimalRegisterRow[]> {
  const client = await createClient();
  let query = client.from('livestock_animal_register_read').select(REGISTER_COLUMNS).eq('project_id', projectId);
  const needle = normalizeAnimalNumber(search).replace(/[%_,()]/g, '');
  if (needle) query = query.ilike('identifier_normalized', `%${needle}%`);
  const { data, error } = await query.order('owner_number', { ascending: true }).limit(500);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as AnimalRegisterRow[];
}

export async function getSlaughterEvents(projectId: string): Promise<SlaughterEventRow[]> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_slaughter_events_read')
    .select('id,cohort_id,cohort_reference,effective_at,heads,total_weight_kg,weight_basis,capacity_units,allocated_units,unallocated_units,animal_count,notes,allocated_weight_kg,available_weight_kg,live_weight_kg')
    .eq('project_id', projectId)
    .order('effective_at', { ascending: false })
    .limit(200);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as SlaughterEventRow[];
}

export async function getSlaughterBookings(projectId: string): Promise<BookingRow[]> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_slaughter_bookings_read')
    .select('id,project_id,customer_name,portion,booked_on,pricing_basis,price_minor_units,deposit_minor_units,currency,status,slaughter_event_id,target_weight_kg,remaining_weight_kg,allocated_events,allocated_weight_kg,allocated_at,delivered_on,delivered_weight_kg,total_minor_units,remaining_minor_units,canceled_on,cancel_reason,deposit_disposition,deposit_disposition_note,notes,created_at,customer_phone,customer_address,wanted_on,amendment_count')
    .eq('project_id', projectId)
    .order('booked_on', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(1000);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as BookingRow[];
}

/** Meat on the books for this project: slaughtered, held by bookings, still available. */
export async function getMeatStock(projectId: string): Promise<MeatStockRow | null> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_meat_stock_read')
    .select('slaughtered_weight_kg,booked_weight_kg,available_weight_kg')
    .eq('project_id', projectId)
    .maybeSingle();
  if (error) throwOperatorQuery(error);
  return (data as unknown as MeatStockRow | null) ?? null;
}

export type LandingBookingRow = {
  id: string;
  name: string;
  phone: string;
  /** Arabic portion word as typed on the landing: ربع / نصف / كامل. */
  portion: string;
  delivery_date: string;
  note: string | null;
  created_at: string;
};

/** Pending requests that came from the public landing page. Read-only; the database function checks membership.
 *  An environment without the function yet (older database) simply shows no landing requests. */
export async function getLandingBookings(organizationId: string, projectId: string): Promise<LandingBookingRow[]> {
  const client = await createClient();
  const { data, error } = await client.rpc('list_landing_bookings', {
    p_organization_id: organizationId,
    p_project_id: projectId,
  });
  if (error) return [];
  return (data ?? []) as unknown as LandingBookingRow[];
}

/** One booking by id, through the signed-in client so row-level security decides who can read it. */
export async function getSlaughterBooking(bookingId: string): Promise<BookingRow | null> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_slaughter_bookings_read')
    .select('id,project_id,customer_name,portion,booked_on,pricing_basis,price_minor_units,deposit_minor_units,currency,status,slaughter_event_id,target_weight_kg,remaining_weight_kg,allocated_events,allocated_weight_kg,allocated_at,delivered_on,delivered_weight_kg,total_minor_units,remaining_minor_units,canceled_on,cancel_reason,deposit_disposition,deposit_disposition_note,notes,created_at,customer_phone,customer_address,wanted_on,amendment_count')
    .eq('id', bookingId)
    .maybeSingle();
  if (error) throwOperatorQuery(error);
  return (data as unknown as BookingRow | null) ?? null;
}

/**
 * What the first-run card needs: does this farm have its first animal, its
 * first booking and its first slaughter yet. Counted in the database, not by
 * reading every row.
 */
export async function getFirstRunCounts(projectId: string): Promise<{
  animals: number;
  bookings: number;
  slaughter: number;
  delivered: number;
}> {
  const client = await createClient();
  const [animals, bookings, slaughter, delivered] = await Promise.all([
    client.from('livestock_animal_register_read').select('animal_id', { count: 'exact', head: true }).eq('project_id', projectId),
    client.from('livestock_slaughter_bookings_read').select('id', { count: 'exact', head: true }).eq('project_id', projectId),
    client.from('livestock_slaughter_events_read').select('id', { count: 'exact', head: true }).eq('project_id', projectId),
    client.from('livestock_slaughter_bookings_read').select('id', { count: 'exact', head: true })
      .eq('project_id', projectId).eq('status', 'DELIVERED'),
  ]);
  if (animals.error) throwOperatorQuery(animals.error);
  if (bookings.error) throwOperatorQuery(bookings.error);
  if (slaughter.error) throwOperatorQuery(slaughter.error);
  if (delivered.error) throwOperatorQuery(delivered.error);
  return {
    animals: animals.count ?? 0,
    bookings: bookings.count ?? 0,
    slaughter: slaughter.count ?? 0,
    delivered: delivered.count ?? 0,
  };
}
