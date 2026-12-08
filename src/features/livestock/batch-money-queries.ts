import { createClient } from '@/shared/supabase/server';
import { throwOperatorQuery } from '@/shared/supabase/errors';
import type { AnimalKind, PartnerRole, ShareBasis } from './batch-money-schema';

export type BatchMoneyRow = {
  cohort_id: string;
  cohort_reference: string;
  currency: string;
  money_in_minor_units: string;
  withdrawals_minor_units: string;
  partner_count: number;
  expenses_minor_units: string;
  revenue_recognized_minor_units: string;
  revenue_collected_minor_units: string;
  receivable_minor_units: string;
  bookings_delivered_minor_units: string;
  booking_revenue_minor_units: string;
  open_bookings: number;
  cash_balance_minor_units: string;
  result_minor_units: string;
  return_bps: number | string | null;
  margin_bps: number | string | null;
  live_heads: number;
  sold_heads: number;
  animal_kind: AnimalKind;
  opened_on: string | null;
  planned_close_on: string | null;
  cycle_status: 'OPEN' | 'RUNNING' | 'CLOSED';
  closed_at: string | null;
  unallocated_minor_units: string | null;
  sold_weight_kg: string | number;
  cost_per_kg_sold_minor_units: number | string | null;
  price_per_kg_minor_units: number | string | null;
};

export type BatchPartnerRow = {
  partner_id: string;
  cohort_id: string;
  legal_name: string;
  partner_role: PartnerRole;
  share_basis: ShareBasis;
  share_bps: number | null;
  joined_on: string;
  currency: string;
  paid_in_minor_units: string;
  drawn_minor_units: string;
  money_entries: number;
  share_minor_units: string | null;
  share_contribution_minor_units: string | null;
  share_total_contributions_minor_units: string | null;
  net_due_minor_units: string | null;
  closed_at: string | null;
};

export type BatchExpenseRow = {
  cohort_id: string;
  cost_category: string;
  amount_minor_units: string;
  attribution_count: number;
};

export type AnimalCostRow = {
  animal_id: string;
  cohort_id: string;
  owner_number: string | null;
  animal_status: string | null;
  total_heads: number;
  productive_heads: number;
  dead_heads: number;
  batch_cost_minor_units: string;
  acquisition_cost_minor_units: string;
  feed_cost_minor_units: string;
  health_cost_minor_units: string;
  labour_utilities_cost_minor_units: string;
  other_cost_minor_units: string;
  head_cost_minor_units: number | string | null;
  loss_share_minor_units: number | string | null;
  carcass_weight_per_head_kg: string | number | null;
  selling_price_per_head_minor_units: number | string | null;
  margin_per_head_minor_units: number | string | null;
};

const BATCH_COLUMNS =
  'cohort_id,cohort_reference,currency,money_in_minor_units,withdrawals_minor_units,partner_count,expenses_minor_units,revenue_recognized_minor_units,revenue_collected_minor_units,receivable_minor_units,bookings_delivered_minor_units,booking_revenue_minor_units,open_bookings,cash_balance_minor_units,result_minor_units,return_bps,margin_bps,live_heads,sold_heads,animal_kind,opened_on,planned_close_on,cycle_status,closed_at,unallocated_minor_units,sold_weight_kg,cost_per_kg_sold_minor_units,price_per_kg_minor_units';

export async function getBatchMoney(projectId: string): Promise<BatchMoneyRow[]> {
  const { data, error } = await (await createClient())
    .from('livestock_batch_money_read').select(BATCH_COLUMNS).eq('project_id', projectId)
    .order('cohort_reference', { ascending: true }).limit(200);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as BatchMoneyRow[];
}

export async function getBatchPartners(projectId: string): Promise<BatchPartnerRow[]> {
  const { data, error } = await (await createClient())
    .from('livestock_batch_partners_read')
    .select('partner_id,cohort_id,legal_name,partner_role,share_basis,share_bps,joined_on,currency,paid_in_minor_units,drawn_minor_units,money_entries,share_minor_units,share_contribution_minor_units,share_total_contributions_minor_units,net_due_minor_units,closed_at')
    .eq('project_id', projectId).order('joined_on', { ascending: true }).limit(500);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as BatchPartnerRow[];
}

export async function getBatchExpenses(projectId: string): Promise<BatchExpenseRow[]> {
  const { data, error } = await (await createClient())
    .from('livestock_batch_expenses_read')
    .select('cohort_id,cost_category,amount_minor_units,attribution_count').eq('project_id', projectId).limit(1000);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as BatchExpenseRow[];
}

export async function getAnimalCosts(projectId: string, cohortId: string): Promise<AnimalCostRow[]> {
  const { data, error } = await (await createClient())
    .from('livestock_animal_cost_read')
    .select('animal_id,cohort_id,owner_number,animal_status,total_heads,productive_heads,dead_heads,batch_cost_minor_units,acquisition_cost_minor_units,feed_cost_minor_units,health_cost_minor_units,labour_utilities_cost_minor_units,other_cost_minor_units,head_cost_minor_units,loss_share_minor_units,carcass_weight_per_head_kg,selling_price_per_head_minor_units,margin_per_head_minor_units')
    .eq('project_id', projectId).eq('cohort_id', cohortId).order('owner_number', { ascending: true }).limit(500);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as AnimalCostRow[];
}

export type CohortHeadRow = {
  animal_id: string;
  owner_number: string | null;
  purchased_on: string | null;
  purchase_weight_kg: string | number | null;
  arrival_weight_kg: string | number | null;
  current_weight_kg: string | number | null;
  last_weighed_on: string | null;
  target_weight_kg: string | number | null;
  readiness: string | null;
};

/** The heads of one batch with the weights and dates the performance figures need. */
export async function getCohortHeads(projectId: string, cohortId: string): Promise<CohortHeadRow[]> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_head_readiness_read')
    .select('animal_id,owner_number,purchased_on,purchase_weight_kg,arrival_weight_kg,current_weight_kg,last_weighed_on,target_weight_kg,readiness')
    .eq('project_id', projectId)
    .eq('cohort_id', cohortId)
    .order('owner_number', { ascending: true })
    .limit(500);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as CohortHeadRow[];
}

export async function getRecognizedBookingIds(projectId: string): Promise<Set<string>> {
  const { data, error } = await (await createClient())
    .from('livestock_booking_recognitions').select('booking_id').eq('project_id', projectId).limit(2000);
  if (error) throwOperatorQuery(error);
  return new Set((data ?? []).map((row) => (row as { booking_id: string }).booking_id));
}
