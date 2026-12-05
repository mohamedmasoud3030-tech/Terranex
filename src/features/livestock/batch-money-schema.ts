import { z } from 'zod';

const uuid = z.string().uuid('معرّف غير صالح');
const idempotencyKey = z.string().trim().min(8).max(120);
const context = { organizationId: uuid, projectId: uuid, idempotencyKey };
const emptyToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value);
const date = (message: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, message);
const money = (message: string) => z.string().trim().regex(/^\d{1,12}(?:[.,٫]\d{1,2})?$/, message);

export const PARTNER_ROLES = ['FINANCIER', 'OPERATOR', 'BOTH'] as const;
export type PartnerRole = (typeof PARTNER_ROLES)[number];
export const SHARE_BASES = ['PRO_RATA', 'FIXED_PROFIT', 'FIXED_REVENUE'] as const;
export type ShareBasis = (typeof SHARE_BASES)[number];
export const ANIMAL_KINDS = ['CATTLE', 'BUFFALO', 'SHEEP', 'OTHER'] as const;
export type AnimalKind = (typeof ANIMAL_KINDS)[number];
export const PARTNER_MONEY_KINDS = ['FUNDING', 'WITHDRAWAL'] as const;
export type PartnerMoneyKind = (typeof PARTNER_MONEY_KINDS)[number];

/** A fixed percentage is typed as 0.01 to 100 and stored as basis points. */
export const percentToBps = (value: string): number => Math.round(Number(value.replace(/[,٫]/, '.')) * 100);

export const addPartnerSchema = z.object({
  ...context,
  cohortId: uuid,
  partyId: uuid,
  partnerRole: z.enum(PARTNER_ROLES),
  shareBasis: z.enum(SHARE_BASES),
  fixedPercent: z.preprocess(emptyToNull,
    z.string().trim().regex(/^\d{1,3}(?:[.,٫]\d{1,2})?$/, 'اكتب النسبة كرقم').nullable().optional()),
  joinedOn: date('اختر تاريخ الانضمام'),
}).superRefine((data, ctx) => {
  if (data.shareBasis === 'PRO_RATA') return;
  const bps = data.fixedPercent ? percentToBps(data.fixedPercent) : 0;
  if (bps < 1 || bps > 10000) {
    ctx.addIssue({ code: 'custom', path: ['fixedPercent'], message: 'النسبة الثابتة بين 0.01 و100' });
  }
});

export const partnerMoneySchema = z.object({
  ...context,
  cohortId: uuid,
  partnerId: uuid,
  kind: z.enum(PARTNER_MONEY_KINDS),
  amount: money('اكتب المبلغ كرقم'),
  occurredOn: date('اختر التاريخ'),
  cashAccountId: uuid,
  note: z.preprocess(emptyToNull, z.string().trim().max(500).nullable().optional()),
});

export const batchCycleSchema = z.object({
  ...context,
  cohortId: uuid,
  animalKind: z.enum(ANIMAL_KINDS),
  openedOn: date('اختر تاريخ الفتح'),
  plannedCloseOn: z.preprocess(emptyToNull, date('اختر تاريخ الإقفال المتوقع').nullable().optional()),
});

export const recognizeBookingSchema = z.object({
  ...context,
  bookingId: uuid,
  cashAccountId: uuid,
});

export const closeBatchSchema = z.object({
  ...context,
  cohortId: uuid,
  closeNote: z.string().trim().min(2, 'اكتب ملاحظة الإقفال').max(500),
});

export type AddPartnerInput = z.infer<typeof addPartnerSchema>;
export type PartnerMoneyInput = z.infer<typeof partnerMoneySchema>;
export type BatchCycleInput = z.infer<typeof batchCycleSchema>;
export type RecognizeBookingInput = z.infer<typeof recognizeBookingSchema>;
export type CloseBatchInput = z.infer<typeof closeBatchSchema>;
