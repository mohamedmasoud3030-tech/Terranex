import type { InventoryKind, InventoryStockStatus, InventoryUnit } from './inventory-schema';
import { INVENTORY_UNIT_LABEL } from './inventory-labels';

/** Cover at or under this many days is shown on the farm home as an alert. */
export const COVER_ALERT_DAYS = 7;
/** Cover at or under this many days is a red alert, above it an amber one. */
export const COVER_URGENT_DAYS = 3;

export type InventoryItemRow = {
  item_id: string;
  name: string;
  kind: InventoryKind;
  unit: InventoryUnit;
  unit_price_minor_units: string;
  currency: string;
  supplier_name: string | null;
  reorder_level: string;
  balance: string;
  average_cost_minor_units: string | null;
  stock_value_minor_units: string | null;
  stock_status: InventoryStockStatus;
  daily_use: string | null;
  days_left: number | null;
};

export type InventoryAlert = Readonly<{
  itemId: string;
  name: string;
  tone: 'danger' | 'warning';
  message: string;
}>;

/** "1.500" -> "1.5", "28.000" -> "28". Quantities come from the database as text. */
export function formatQuantity(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '0';
  const text = String(value);
  if (!text.includes('.')) return text;
  return text.replace(/0+$/, '').replace(/\.$/, '');
}

/** Arabic day count: 1 يوم, 2 يومين, 3 to 10 أيام, 11 and over يوم. */
export function arabicDays(days: number): string {
  if (days === 1) return 'يوم';
  if (days === 2) return 'يومين';
  if (days >= 3 && days <= 10) return `${days} أيام`;
  return `${days} يوم`;
}

/**
 * The line shown to the farmer. The days come from the database coverage view
 * (balance / average daily use). Nothing here computes stock.
 */
export function inventoryAlertFor(row: Pick<InventoryItemRow, 'item_id' | 'name' | 'unit' | 'balance' | 'reorder_level' | 'stock_status' | 'days_left'>): InventoryAlert | null {
  if (row.stock_status === 'OUT') {
    return { itemId: row.item_id, name: row.name, tone: 'danger', message: `${row.name} خلص` };
  }
  if (row.days_left !== null && row.days_left <= COVER_ALERT_DAYS) {
    return {
      itemId: row.item_id,
      name: row.name,
      tone: row.days_left <= COVER_URGENT_DAYS ? 'danger' : 'warning',
      message: row.days_left === 0 ? `${row.name} هيخلص النهاردة` : `${row.name} هيخلص بعد ${arabicDays(row.days_left)}`,
    };
  }
  if (row.stock_status === 'LOW') {
    return {
      itemId: row.item_id,
      name: row.name,
      tone: 'warning',
      message: `${row.name} وصل لحد إعادة الطلب (باقي ${formatQuantity(row.balance)} ${INVENTORY_UNIT_LABEL[row.unit]})`,
    };
  }
  return null;
}

/** Most urgent first: red before amber, then the fewest days left. */
export function inventoryAlerts(rows: readonly InventoryItemRow[]): InventoryAlert[] {
  const byId = new Map(rows.map((row) => [row.item_id, row]));
  return rows
    .map(inventoryAlertFor)
    .filter((alert): alert is InventoryAlert => alert !== null)
    .sort((a, b) => {
      if (a.tone !== b.tone) return a.tone === 'danger' ? -1 : 1;
      const left = byId.get(a.itemId)?.days_left ?? 0;
      const right = byId.get(b.itemId)?.days_left ?? 0;
      return left - right;
    });
}

/** Why a cover figure is missing: no use recorded yet is not "never runs out". */
export function coverageText(row: Pick<InventoryItemRow, 'days_left' | 'daily_use' | 'stock_status'>): string {
  if (row.stock_status === 'OUT') return 'خلص';
  if (row.days_left === null) return 'مفيش صرف مسجل، فمعروفش بيكفي كام يوم';
  return `يكفي حوالي ${arabicDays(row.days_left)}`;
}

export type HeadInventoryCostRow = {
  animal_id: string;
  owner_number: string;
  cohort_id: string;
  feed_direct_minor_units: string;
  feed_batch_share_minor_units: string | null;
  medicine_direct_minor_units: string;
  medicine_batch_share_minor_units: string | null;
  total_inventory_cost_minor_units: string | null;
  currency: string | null;
};

/**
 * Own use is a fact; the share of what was issued to the whole batch is an
 * allocation. The screen labels the share as an estimate.
 */
export function headCostParts(row: HeadInventoryCostRow): {
  direct: bigint;
  share: bigint | null;
  total: bigint | null;
} {
  const direct = BigInt(row.feed_direct_minor_units) + BigInt(row.medicine_direct_minor_units);
  const feedShare = row.feed_batch_share_minor_units === null ? null : BigInt(row.feed_batch_share_minor_units);
  const medicineShare = row.medicine_batch_share_minor_units === null ? null : BigInt(row.medicine_batch_share_minor_units);
  const share = feedShare === null || medicineShare === null ? null : feedShare + medicineShare;
  const total = row.total_inventory_cost_minor_units === null ? null : BigInt(row.total_inventory_cost_minor_units);
  return { direct, share, total };
}
