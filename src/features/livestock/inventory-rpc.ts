import { parseMajorUnitsToMinor } from '@/shared/money';
import type {
  AdjustmentInput,
  CreateInventoryItemInput,
  IssueInput,
  PurchaseInput,
  ReorderLevelInput,
} from './inventory-schema';

const decimal = (value: string) => value.replace(/[,٫]/, '.');

const context = (input: { organizationId: string; projectId: string; idempotencyKey: string }) => ({
  p_organization_id: input.organizationId,
  p_project_id: input.projectId,
  p_idempotency_key: input.idempotencyKey,
});

/** The price is typed in the project's own currency and sent as minor units. */
export const createItemRpcArguments = (input: CreateInventoryItemInput, currency: string) => ({
  ...context(input),
  p_name: input.name,
  p_kind: input.kind,
  p_unit: input.unit,
  p_unit_price_minor_units: parseMajorUnitsToMinor(decimal(input.price), currency),
  p_supplier_name: input.supplierName ?? null,
  p_reorder_level: input.reorderLevel ? decimal(input.reorderLevel) : '0',
});

export const purchaseRpcArguments = (input: PurchaseInput, currency: string) => ({
  ...context(input),
  p_item_id: input.itemId,
  p_quantity: decimal(input.quantity),
  p_unit_price_minor_units: input.price ? parseMajorUnitsToMinor(decimal(input.price), currency) : null,
  p_supplier_name: input.supplierName ?? null,
  p_effective_at: input.openedAt,
  p_note: input.note ?? null,
});

export const issueRpcArguments = (input: IssueInput) => ({
  ...context(input),
  p_item_id: input.itemId,
  p_cohort_id: input.cohortId,
  p_animal_id: input.animalId ?? null,
  p_quantity: decimal(input.quantity),
  p_effective_at: input.openedAt,
  p_note: input.note ?? null,
});

export const adjustmentRpcArguments = (input: AdjustmentInput) => ({
  ...context(input),
  p_item_id: input.itemId,
  p_quantity: decimal(input.quantity),
  p_effective_at: input.openedAt,
  p_note: input.note,
});

export const reorderLevelRpcArguments = (input: ReorderLevelInput) => ({
  p_organization_id: input.organizationId,
  p_project_id: input.projectId,
  p_item_id: input.itemId,
  p_reorder_level: input.reorderLevel ? decimal(input.reorderLevel) : '0',
});
