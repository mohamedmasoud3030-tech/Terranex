import { createClient } from '@/shared/supabase/server';
import { throwOperatorQuery } from '@/shared/supabase/errors';
import type { AnimalStatus } from './animals-schema';

export type HeadFileHead = Readonly<{
  animal_id: string;
  owner_number: string;
  cohort_reference: string;
  species: string;
  sex: string;
  status: AnimalStatus;
  entry_date: string | null;
  entry_weight_kg: string | null;
  color: string | null;
  exit_on: string | null;
}>;

export type HeadFileReadiness = Readonly<{
  current_weight_kg: string | null;
  target_weight_kg: string | null;
  last_weighed_on: string | null;
  withdrawal_until: string | null;
  cost_so_far_minor_units: string | null;
  readiness: string | null;
  currency: string | null;
  purchased_on: string | null;
  purchase_weight_kg: string | null;
  arrival_weight_kg: string | null;
}>;

export type HeadFileWeight = Readonly<{
  weighed_on: string;
  weight_kg: string;
  note: string | null;
}>;

export type HeadFileCost = Readonly<{
  effective_on: string;
  cost_kind: string;
  amount_minor_units: string;
  currency: string;
  note: string | null;
}>;

export type HeadFileProfit = Readonly<{
  exit_on: string;
  total_cost_minor_units: string;
  revenue_minor_units: string;
  margin_minor_units: string;
  currency: string;
  head_net_meat_kg: string | null;
}>;

export type HeadFilePen = Readonly<{ name: string; since: string | null }>;

export type HeadFile = Readonly<{
  head: HeadFileHead | null;
  readiness: HeadFileReadiness | null;
  weights: HeadFileWeight[];
  costs: HeadFileCost[];
  profit: HeadFileProfit | null;
  pen: HeadFilePen | null;
}>;

/**
 * One head's whole story, from the read models the screens already trust:
 * who he is, what he weighs, what he has eaten and cost, whether he is inside a
 * withdrawal period, and what he returned if he has left the farm.
 */
export async function getHeadFile(projectId: string, animalId: string): Promise<HeadFile> {
  const client = await createClient();
  const [head, readiness, weights, costs, profit, profile] = await Promise.all([
    client.from('livestock_animal_register_read')
      .select('animal_id,owner_number,cohort_reference,species,sex,status,entry_date,entry_weight_kg,color,exit_on')
      .eq('project_id', projectId).eq('animal_id', animalId).maybeSingle(),
    client.from('livestock_head_readiness_read')
      .select('current_weight_kg,target_weight_kg,last_weighed_on,withdrawal_until,cost_so_far_minor_units,readiness,currency,purchased_on,purchase_weight_kg,arrival_weight_kg')
      .eq('project_id', projectId).eq('animal_id', animalId).maybeSingle(),
    client.from('livestock_head_weights')
      .select('weighed_on,weight_kg,note')
      .eq('project_id', projectId).eq('animal_id', animalId)
      .order('weighed_on', { ascending: false }).limit(100),
    client.from('livestock_head_costs')
      .select('effective_on,cost_kind,amount_minor_units,currency,note')
      .eq('project_id', projectId).eq('animal_id', animalId)
      .order('effective_on', { ascending: false }).limit(200),
    client.from('livestock_head_profitability_read')
      .select('exit_on,total_cost_minor_units,revenue_minor_units,margin_minor_units,currency,head_net_meat_kg')
      .eq('project_id', projectId).eq('animal_id', animalId).maybeSingle(),
    client.from('livestock_animal_profiles')
      .select('pen_id,pen_since')
      .eq('project_id', projectId).eq('animal_id', animalId).maybeSingle(),
  ]);
  for (const result of [head, readiness, weights, costs, profit, profile]) {
    if (result.error) throwOperatorQuery(result.error);
  }

  let pen: HeadFilePen | null = null;
  const penId = (profile.data as { pen_id: string | null } | null)?.pen_id ?? null;
  if (penId) {
    const penRow = await client.from('livestock_pens_read')
      .select('name')
      .eq('project_id', projectId).eq('pen_id', penId).maybeSingle();
    if (penRow.error) throwOperatorQuery(penRow.error);
    const name = (penRow.data as { name: string } | null)?.name;
    if (name) {
      pen = { name, since: (profile.data as { pen_since: string | null } | null)?.pen_since ?? null };
    }
  }

  return {
    head: (head.data ?? null) as unknown as HeadFileHead | null,
    readiness: (readiness.data ?? null) as unknown as HeadFileReadiness | null,
    weights: (weights.data ?? []) as unknown as HeadFileWeight[],
    costs: (costs.data ?? []) as unknown as HeadFileCost[],
    profit: (profit.data ?? null) as unknown as HeadFileProfit | null,
    pen,
  };
}
