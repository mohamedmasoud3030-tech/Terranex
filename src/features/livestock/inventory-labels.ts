import type { BadgeTone } from '@/shared/ui';
import type { InventoryKind, InventoryMovementKind, InventoryStockStatus, InventoryUnit } from './inventory-schema';

export const INVENTORY_KIND_LABEL: Record<InventoryKind, string> = {
  FEED: 'علف',
  CONCENTRATE: 'علف مركز',
  MEDICINE: 'دواء',
  VACCINE: 'تحصين',
};

export const INVENTORY_UNIT_LABEL: Record<InventoryUnit, string> = {
  BAG: 'شيكارة',
  KG: 'كيلو',
  BOTTLE: 'زجاجة',
};

export const INVENTORY_MOVEMENT_LABEL: Record<InventoryMovementKind, string> = {
  PURCHASE: 'وارد (شراء)',
  CONSUMPTION: 'صرف',
  ADJUSTMENT_OUT: 'تسوية (تالف أو عجز)',
};

export const INVENTORY_STATUS_LABEL: Record<InventoryStockStatus, string> = {
  OK: 'متوفر',
  LOW: 'قرّب يخلص',
  OUT: 'خلص',
};

export const INVENTORY_STATUS_TONE: Record<InventoryStockStatus, BadgeTone> = {
  OK: 'success',
  LOW: 'warning',
  OUT: 'danger',
};
