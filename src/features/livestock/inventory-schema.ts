import { z } from 'zod';

/**
 * GF-031: feed and medicine inventory. The kind decides the unit, the same way
 * the database does: feed is counted in bags or kilograms, medicine and
 * vaccines in bottles.
 */
export const INVENTORY_KINDS = ['FEED', 'CONCENTRATE', 'MEDICINE', 'VACCINE'] as const;
export type InventoryKind = (typeof INVENTORY_KINDS)[number];
export const INVENTORY_UNITS = ['BAG', 'KG', 'BOTTLE'] as const;
export type InventoryUnit = (typeof INVENTORY_UNITS)[number];
export const INVENTORY_MOVEMENT_KINDS = ['PURCHASE', 'CONSUMPTION', 'ADJUSTMENT_OUT'] as const;
export type InventoryMovementKind = (typeof INVENTORY_MOVEMENT_KINDS)[number];
export const INVENTORY_STOCK_STATUSES = ['OK', 'LOW', 'OUT'] as const;
export type InventoryStockStatus = (typeof INVENTORY_STOCK_STATUSES)[number];

const FEED_UNITS: readonly InventoryUnit[] = ['BAG', 'KG'];
const MEDICINE_UNITS: readonly InventoryUnit[] = ['BOTTLE'];

export const unitsForKind = (kind: InventoryKind): readonly InventoryUnit[] =>
  kind === 'FEED' || kind === 'CONCENTRATE' ? FEED_UNITS : MEDICINE_UNITS;

const uuid = z.string().uuid('معرّف غير صالح');
const idempotencyKey = z.string().trim().min(8).max(120);
const context = { organizationId: uuid, projectId: uuid, idempotencyKey };
const emptyToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value);
const optionalText = (max: number) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());
const optionalUuid = z.preprocess(emptyToNull, uuid.nullable().optional());
const instant = z.string().datetime({ offset: true, message: 'وقت العملية غير صالح' });

/** A quantity in whole or fractional units, up to three decimals, above zero. */
export const quantity = (message: string) =>
  z.string().trim()
    .regex(/^(?:[1-9]\d{0,9}|0)(?:[.,٫]\d{1,3})?$/, message)
    .refine((value) => Number(value.replace(/[,٫]/, '.')) > 0, message);
const optionalQuantity = z.preprocess(emptyToNull, quantity('اكتب كمية صحيحة').nullable().optional());
const money = (message: string) => z.string().trim().regex(/^\d{1,12}(?:[.,٫]\d{1,2})?$/, message);
const optionalMoney = z.preprocess(emptyToNull, money('اكتب السعر كرقم').nullable().optional());

export const createInventoryItemSchema = z.object({
  ...context,
  name: z.string().trim().min(2, 'اكتب اسم الصنف').max(160),
  kind: z.enum(INVENTORY_KINDS),
  unit: z.enum(INVENTORY_UNITS),
  price: money('اكتب سعر الوحدة كرقم'),
  supplierName: optionalText(160),
  reorderLevel: optionalQuantity,
}).refine((value) => unitsForKind(value.kind).includes(value.unit), {
  message: 'الوحدة لا تناسب نوع الصنف: العلف بالشيكارة أو الكيلو، والدواء بالزجاجة.',
  path: ['unit'],
});

export const purchaseSchema = z.object({
  ...context,
  itemId: uuid,
  quantity: quantity('اكتب الكمية الواردة'),
  price: optionalMoney,
  supplierName: optionalText(160),
  openedAt: instant,
  note: optionalText(500),
});

export const issueSchema = z.object({
  ...context,
  itemId: uuid,
  cohortId: uuid,
  animalId: optionalUuid,
  quantity: quantity('اكتب الكمية المصروفة'),
  openedAt: instant,
  note: optionalText(500),
});

export const adjustmentSchema = z.object({
  ...context,
  itemId: uuid,
  quantity: quantity('اكتب الكمية'),
  openedAt: instant,
  note: z.string().trim().min(2, 'اكتب سبب التسوية').max(500),
});

export const reorderLevelSchema = z.object({
  organizationId: uuid,
  projectId: uuid,
  itemId: uuid,
  reorderLevel: z.preprocess(emptyToNull, quantity('اكتب حد إعادة الطلب').nullable().optional()),
});

export type CreateInventoryItemInput = z.infer<typeof createInventoryItemSchema>;
export type PurchaseInput = z.infer<typeof purchaseSchema>;
export type IssueInput = z.infer<typeof issueSchema>;
export type AdjustmentInput = z.infer<typeof adjustmentSchema>;
export type ReorderLevelInput = z.infer<typeof reorderLevelSchema>;
