import { z } from 'zod';

const uuid = z.string().uuid('معرّف غير صالح');
const idempotencyKey = z.string().trim().min(8).max(120);
const context = { organizationId: uuid, projectId: uuid, idempotencyKey };
const emptyToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value);
const date = (message: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, message);
const optionalText = (max: number) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());
const positive = (message: string) =>
  z.string().trim().regex(/^(?:[1-9]\d{0,8}|0)(?:\.\d{1,3})?$/, message)
    .refine((value) => Number(value) > 0, message);
const optionalPositive = z.preprocess(emptyToNull, positive('اكتب رقمًا أكبر من صفر').nullable().optional());
const money = (message: string) => z.string().trim().regex(/^\d{1,12}(?:[.,٫]\d{1,2})?$/, message);
const optionalMoney = z.preprocess(emptyToNull, money('اكتب المبلغ كأرقام').nullable().optional());

export const HEAD_SOURCE_KINDS = ['MARKET', 'SUPPLIER', 'FARM_BIRTH', 'OTHER'] as const;
export const HEAD_COST_KINDS = ['FEED', 'HEALTH', 'TRANSPORT', 'OTHER'] as const;
export const HEAD_SOURCE_LABEL: Record<(typeof HEAD_SOURCE_KINDS)[number], string> = {
  MARKET: 'سوق', SUPPLIER: 'مورد', FARM_BIRTH: 'مولود في المزرعة', OTHER: 'مصدر تاني',
};
export const HEAD_COST_LABEL: Record<(typeof HEAD_COST_KINDS)[number], string> = {
  FEED: 'علف', HEALTH: 'تحصين وعلاج', TRANSPORT: 'نقل', OTHER: 'مصاريف تانية',
};

export const headEntrySchema = z.object({
  ...context,
  cohortId: uuid,
  ownerNumber: z.string().trim().min(1, 'اكتب رقم الحيوان').max(100),
  sex: z.preprocess(emptyToNull, z.enum(['MALE', 'FEMALE', 'UNKNOWN']).nullable().optional()),
  sourceKind: z.enum(HEAD_SOURCE_KINDS),
  sourceName: optionalText(160),
  purchasedOn: z.preprocess(emptyToNull, date('اكتب تاريخ الشراء').nullable().optional()),
  purchaseWeightKg: optionalPositive,
  pricePerKg: optionalMoney,
  totalPrice: optionalMoney,
  transportCost: optionalMoney,
  arrivedOn: z.preprocess(emptyToNull, date('اكتب تاريخ الوصول').nullable().optional()),
  arrivalWeightKg: optionalPositive,
  notes: optionalText(2000),
}).superRefine((data, ctx) => {
  if (data.sourceKind === 'FARM_BIRTH') return;
  if (!data.purchasedOn) ctx.addIssue({ code: 'custom', path: ['purchasedOn'], message: 'اكتب تاريخ الشراء' });
  if (!data.purchaseWeightKg) ctx.addIssue({ code: 'custom', path: ['purchaseWeightKg'], message: 'اكتب وزن الشراء' });
  if (!data.pricePerKg && !data.totalPrice) {
    ctx.addIssue({ code: 'custom', path: ['pricePerKg'], message: 'اكتب سعر الكيلو أو السعر الإجمالي للرأس' });
  }
});

export const headWeightSchema = z.object({
  ...context,
  animalId: uuid,
  weighedOn: date('اكتب تاريخ الوزن'),
  weightKg: positive('اكتب الوزن بالكيلو'),
  note: optionalText(500),
});

export const headCostSchema = z.object({
  ...context,
  animalId: uuid,
  costKind: z.enum(HEAD_COST_KINDS),
  amount: money('اكتب المبلغ'),
  effectiveOn: date('اكتب التاريخ'),
  note: optionalText(500),
});

export const headSlaughterSchema = z.object({
  ...context,
  cohortId: uuid,
  slaughterDate: date('اكتب تاريخ الذبح'),
  openedAt: z.string().min(10),
  animalNumbers: z.string().trim().min(1, 'اكتب أرقام الرؤوس اللي بتتذبح'),
  liveWeightKg: positive('اكتب الوزن القائم'),
  yieldPct: z.preprocess(emptyToNull, positive('اكتب نسبة التصافي').nullable().optional()),
  slaughterhouseFee: optionalMoney,
  slaughterTransport: optionalMoney,
  notes: optionalText(2000),
});

export const surplusSaleSchema = z.object({
  ...context,
  slaughterEventId: uuid,
  weightKg: positive('اكتب الوزن بالكيلو'),
  pricePerKg: money('اكتب سعر الكيلو'),
  buyerName: z.string().trim().min(2, 'اكتب اسم المشتري').max(160),
  soldOn: date('اكتب تاريخ البيع'),
  notes: optionalText(500),
});

export const cycleSettingsSchema = z.object({
  ...context,
  targetWeightKg: positive('اكتب الوزن المستهدف'),
  yieldPct: positive('اكتب نسبة التصافي'),
});

export const HEAD_BUILTIN_BREEDS = [
  { code: 'BALADI', label: 'بلدي' }, { code: 'ROUMI', label: 'رومي' }, { code: 'BARQI', label: 'برقي' },
] as const;
export const HEAD_PURPOSE_LABEL = { FATTENING: 'تسمين', BREEDING: 'تربية', PRODUCTION: 'إنتاج' } as const;
export const HEAD_SEX_LABEL = { MALE: 'ذكر', FEMALE: 'أنثى' } as const;
export const HEAD_REPRO_LABEL = { PREGNANT: 'حامل', OPEN: 'فاضية', LACTATING: 'بترضّع', DRY: 'جافة' } as const;
const optionalInt = z.preprocess(emptyToNull, z.string().trim().regex(/^\d{1,3}$/, 'اكتب العمر بالشهور كرقم').nullable().optional());

export const headDetailsSchema = z.object({
  ...context,
  animalId: uuid,
  breedCode: z.preprocess(emptyToNull, z.string().trim().regex(/^[A-Z0-9_]{2,32}$/, 'سلالة غير صالحة').nullable().optional()),
  sex: z.preprocess(emptyToNull, z.enum(['MALE', 'FEMALE']).nullable().optional()),
  purpose: z.preprocess(emptyToNull, z.enum(['FATTENING', 'BREEDING', 'PRODUCTION']).nullable().optional()),
  ageMonths: optionalInt,
  reproductiveStatus: z.preprocess(emptyToNull, z.enum(['PREGNANT', 'OPEN', 'LACTATING', 'DRY']).nullable().optional()),
  lastBirthOn: z.preprocess(emptyToNull, date('اكتب تاريخ آخر ولادة').nullable().optional()),
}).superRefine((data, ctx) => {
  if (data.sex !== 'FEMALE' && (data.reproductiveStatus || data.lastBirthOn)) {
    ctx.addIssue({ code: 'custom', path: ['reproductiveStatus'], message: 'الحالة التناسلية للإناث بس' });
  }
});

export const headBreedSchema = z.object({
  ...context,
  label: z.string().trim().min(2, 'اكتب اسم السلالة').max(60),
});

export const marketPriceSchema = z.object({
  ...context,
  pricePerKg: money('اكتب سعر الكيلو'),
});

export const headContactSchema = z.object({
  ...context,
  animalId: uuid,
  sellerPhone: z.preprocess(emptyToNull, z.string().trim().regex(/^[+0-9][0-9 -]{5,24}$/, 'اكتب رقم تليفون صحيح (أرقام فقط)').nullable().optional()),
  note: z.preprocess(emptyToNull, z.string().trim().max(1000, 'الملاحظة أطول من ١٠٠٠ حرف').nullable().optional()),
});
export type HeadContactInput = z.infer<typeof headContactSchema>;
export type HeadDetailsInput = z.infer<typeof headDetailsSchema>;
export type HeadBreedInput = z.infer<typeof headBreedSchema>;
export type MarketPriceInput = z.infer<typeof marketPriceSchema>;
export type HeadEntryInput = z.infer<typeof headEntrySchema>;
export type HeadWeightInput = z.infer<typeof headWeightSchema>;
export type HeadCostInput = z.infer<typeof headCostSchema>;
export type HeadSlaughterInput = z.infer<typeof headSlaughterSchema>;
export type SurplusSaleInput = z.infer<typeof surplusSaleSchema>;
export type CycleSettingsInput = z.infer<typeof cycleSettingsSchema>;
