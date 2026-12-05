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
};

export type BookingRow = {
  id: string;
  customer_name: string;
  portion: BookingPortion;
  booked_on: string;
  pricing_basis: BookingPricing;
  price_minor_units: string;
  deposit_minor_units: string;
  currency: string;
  status: BookingStatus;
  slaughter_event_id: string | null;
  allocated_weight_kg: string | null;
  allocated_at: string | null;
  delivered_on: string | null;
  delivered_weight_kg: string | null;
  total_minor_units: string | null;
  remaining_minor_units: string | null;
  canceled_on: string | null;
  cancel_reason: string | null;
  notes: string | null;
  created_at: string;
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
    .select('id,cohort_id,cohort_reference,effective_at,heads,total_weight_kg,weight_basis,capacity_units,allocated_units,unallocated_units,animal_count,notes')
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
    .select('id,customer_name,portion,booked_on,pricing_basis,price_minor_units,deposit_minor_units,currency,status,slaughter_event_id,allocated_weight_kg,allocated_at,delivered_on,delivered_weight_kg,total_minor_units,remaining_minor_units,canceled_on,cancel_reason,notes,created_at')
    .eq('project_id', projectId)
    .order('booked_on', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(1000);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as BookingRow[];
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
