import { createClient } from '@/shared/supabase/server';
import { throwOperatorQuery } from '@/shared/supabase/errors';
import type { BookingPortion, BookingStatus } from './animals-schema';
import type { Readiness } from './head-cycle';

export type HeadCycleSummary = {
  heads_in_farm: number;
  heads_ready: number;
  heads_in_withdrawal: number;
  waiting_units: number;
  bookings_waiting: number;
  bookings_ready: number;
  bookings_delivered: number;
  surplus_available_kg: string;
  margin_minor_units: string;
  revenue_minor_units: string;
  currency: string;
};

export type HeadReadinessRow = {
  animal_id: string;
  cohort_id: string;
  cohort_reference: string;
  owner_number: string;
  source_kind: string | null;
  purchased_on: string | null;
  purchase_weight_kg: string | null;
  arrival_weight_kg: string | null;
  current_weight_kg: string | null;
  last_weighed_on: string | null;
  target_weight_kg: string;
  yield_pct: string;
  withdrawal_until: string | null;
  cost_so_far_minor_units: string;
  currency: string;
  readiness: Readiness;
};

export type HeadProfitRow = {
  animal_id: string;
  owner_number: string;
  exit_on: string;
  slaughter_event_id: string;
  heads: number;
  head_net_meat_kg: string;
  purchase_minor_units: string;
  entry_transport_minor_units: string;
  feed_minor_units: string;
  health_minor_units: string;
  other_transport_minor_units: string;
  other_minor_units: string;
  slaughter_minor_units: string;
  total_cost_minor_units: string;
  revenue_minor_units: string;
  margin_minor_units: string;
  cost_per_kg_minor_units: string | null;
  sale_price_per_kg_minor_units: string | null;
  currency: string;
};

export type SurplusRow = {
  slaughter_event_id: string;
  effective_at: string;
  heads: number;
  net_meat_kg: string;
  booked_weight_kg: string;
  sold_weight_kg: string;
  available_weight_kg: string;
  surplus_revenue_minor_units: string;
  currency: string;
};

export type CycleBookingRow = {
  id: string;
  customer_name: string;
  portion: BookingPortion;
  status: BookingStatus;
  booked_on: string;
  pricing_basis: 'PER_PORTION' | 'PER_KG';
  price_minor_units: string;
  deposit_minor_units: string;
  currency: string;
  needed_units: number;
  allocated_units: number | null;
  allocated_weight_total_kg: string;
  allocated_weight_kg: string | null;
  delivered_on: string | null;
  total_minor_units: string | null;
  remaining_minor_units: string | null;
};

export async function getHeadCycle(projectId: string): Promise<Readonly<{
  summary: HeadCycleSummary | null;
  heads: HeadReadinessRow[];
  profits: HeadProfitRow[];
  surplus: SurplusRow[];
  bookings: CycleBookingRow[];
}>> {
  const client = await createClient();
  const [summary, heads, profits, surplus, bookings] = await Promise.all([
    client.from('livestock_head_cycle_read')
      .select('heads_in_farm,heads_ready,heads_in_withdrawal,waiting_units,bookings_waiting,bookings_ready,bookings_delivered,surplus_available_kg,margin_minor_units,revenue_minor_units,currency')
      .eq('project_id', projectId).maybeSingle(),
    client.from('livestock_head_readiness_read')
      .select('animal_id,cohort_id,cohort_reference,owner_number,source_kind,purchased_on,purchase_weight_kg,arrival_weight_kg,current_weight_kg,last_weighed_on,target_weight_kg,yield_pct,withdrawal_until,cost_so_far_minor_units,currency,readiness')
      .eq('project_id', projectId).order('owner_number', { ascending: true }).limit(500),
    client.from('livestock_head_profitability_read')
      .select('animal_id,owner_number,exit_on,slaughter_event_id,heads,head_net_meat_kg,purchase_minor_units,entry_transport_minor_units,feed_minor_units,health_minor_units,other_transport_minor_units,other_minor_units,slaughter_minor_units,total_cost_minor_units,revenue_minor_units,margin_minor_units,cost_per_kg_minor_units,sale_price_per_kg_minor_units,currency')
      .eq('project_id', projectId).order('exit_on', { ascending: false }).limit(200),
    client.from('livestock_meat_surplus_read')
      .select('slaughter_event_id,effective_at,heads,net_meat_kg,booked_weight_kg,sold_weight_kg,available_weight_kg,surplus_revenue_minor_units,currency')
      .eq('project_id', projectId).order('effective_at', { ascending: false }).limit(100),
    client.from('livestock_slaughter_bookings_read')
      .select('id,customer_name,portion,status,booked_on,pricing_basis,price_minor_units,deposit_minor_units,currency,needed_units,allocated_units,allocated_weight_total_kg,allocated_weight_kg,delivered_on,total_minor_units,remaining_minor_units')
      .eq('project_id', projectId).order('booked_on', { ascending: true }).limit(500),
  ]);
  for (const result of [summary, heads, profits, surplus, bookings]) {
    if (result.error) throwOperatorQuery(result.error);
  }
  return {
    summary: (summary.data ?? null) as unknown as HeadCycleSummary | null,
    heads: (heads.data ?? []) as unknown as HeadReadinessRow[],
    profits: (profits.data ?? []) as unknown as HeadProfitRow[],
    surplus: (surplus.data ?? []) as unknown as SurplusRow[],
    bookings: (bookings.data ?? []) as unknown as CycleBookingRow[],
  };
}
