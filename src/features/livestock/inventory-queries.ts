import { createClient } from '@/shared/supabase/server';
import { throwOperatorQuery } from '@/shared/supabase/errors';
import type { HeadInventoryCostRow, InventoryItemRow } from './inventory';
import type { InventoryKind, InventoryMovementKind, InventoryUnit } from './inventory-schema';

export type InventoryMovementRow = {
  id: string;
  item_name: string;
  kind: InventoryKind;
  unit: InventoryUnit;
  movement_kind: InventoryMovementKind;
  quantity: string;
  unit_price_minor_units: string;
  value_minor_units: string;
  currency: string;
  cohort_reference: string | null;
  animal_number: string | null;
  supplier_name: string | null;
  effective_at: string;
  note: string | null;
};

type BalanceRow = Omit<InventoryItemRow, 'daily_use' | 'days_left'>;
type CoverageRow = { item_id: string; daily_use: string | null; days_left: number | null };

const BALANCE_COLUMNS =
  'item_id,name,kind,unit,unit_price_minor_units,currency,supplier_name,reorder_level,balance,average_cost_minor_units,stock_value_minor_units,stock_status';

/** Items with the balance and the days of cover, both computed by the database from the movements. */
export async function getInventoryItems(projectId: string): Promise<InventoryItemRow[]> {
  const client = await createClient();
  const [balances, coverage] = await Promise.all([
    client.from('livestock_inventory_balance_read').select(BALANCE_COLUMNS)
      .eq('project_id', projectId).order('name', { ascending: true }).limit(500),
    client.from('livestock_inventory_coverage_read').select('item_id,daily_use,days_left')
      .eq('project_id', projectId).limit(500),
  ]);
  if (balances.error) throwOperatorQuery(balances.error);
  if (coverage.error) throwOperatorQuery(coverage.error);
  const cover = new Map(((coverage.data ?? []) as unknown as CoverageRow[]).map((row) => [row.item_id, row]));
  return ((balances.data ?? []) as unknown as BalanceRow[]).map((row) => ({
    ...row,
    daily_use: cover.get(row.item_id)?.daily_use ?? null,
    days_left: cover.get(row.item_id)?.days_left ?? null,
  }));
}

export async function getInventoryMovements(projectId: string, limit = 40): Promise<InventoryMovementRow[]> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_inventory_movements_read')
    .select('id,item_name,kind,unit,movement_kind,quantity,unit_price_minor_units,value_minor_units,currency,cohort_reference,animal_number,supplier_name,effective_at,note')
    .eq('project_id', projectId)
    .order('effective_at', { ascending: false })
    .limit(limit);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as InventoryMovementRow[];
}

/** Actual feed and medicine cost per head, keyed by animal. */
export async function getHeadInventoryCosts(projectId: string): Promise<Map<string, HeadInventoryCostRow>> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_head_inventory_cost_read')
    .select('animal_id,owner_number,cohort_id,feed_direct_minor_units,feed_batch_share_minor_units,medicine_direct_minor_units,medicine_batch_share_minor_units,total_inventory_cost_minor_units,currency')
    .eq('project_id', projectId)
    .limit(2000);
  if (error) throwOperatorQuery(error);
  return new Map(((data ?? []) as unknown as HeadInventoryCostRow[]).map((row) => [row.animal_id, row]));
}
