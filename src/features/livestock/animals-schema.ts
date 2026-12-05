import { z } from 'zod';

const uuid = z.string().uuid('معرّف غير صالح');
const idempotencyKey = z.string().trim().min(8).max(120);
const context = { organizationId: uuid, projectId: uuid, idempotencyKey };
const emptyToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value);
const date = (message: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, message);
const optionalText = (max: number) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());
const weight = (message: string) =>
  z.string().trim().regex(/^(?:[1-9]\d{0,8}|0)(?:\.\d{1,3})?$/, message)
    .refine((value) => Number(value) > 0, message);
const optionalWeight = z.preprocess(emptyToNull, weight('الوزن يجب أن يكون رقمًا أكبر من صفر').nullable().optional());
const money = (message: string) => z.string().trim().regex(/^\d{1,12}(?:[.,٫]\d{1,2})?$/, message);

export const ANIMAL_STATUSES = ['ACTIVE', 'SOLD', 'DEAD', 'SLAUGHTERED'] as const;
export type AnimalStatus = (typeof ANIMAL_STATUSES)[number];
export const BOOKING_PORTIONS = ['QUARTER', 'HALF', 'WHOLE'] as const;
export type BookingPortion = (typeof BOOKING_PORTIONS)[number];
export const BOOKING_PRICING = ['PER_PORTION', 'PER_KG'] as const;
export type BookingPricing = (typeof BOOKING_PRICING)[number];
export const BOOKING_STATUSES = ['OPEN', 'PARTIAL', 'ALLOCATED', 'DELIVERED', 'CANCELED'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export const SLAUGHTER_WEIGHT_BASES = ['LIVE', 'CARCASS'] as const;
export const DEPOSIT_DISPOSITIONS = ['RETURN_TO_CUSTOMER', 'KEPT_BY_FARM', 'UNDECIDED'] as const;
export type DepositDisposition = (typeof DEPOSIT_DISPOSITIONS)[number];
export const ANIMAL_SEX_CHOICES = ['UNKNOWN', 'MALE', 'FEMALE'] as const;
export const ANIMAL_EXIT_TYPES = ['SOLD', 'DEAD'] as const;
export const ANIMAL_DEATH_CAUSES = ['DISEASE', 'INJURY', 'PREDATION', 'WEATHER', 'UNKNOWN', 'OTHER'] as const;

/** Owner numbers typed as a list: commas, Arabic commas, spaces or new lines all separate. */
export function parseAnimalNumbers(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\s,،;؛]+/)) {
    const value = part.trim();
    if (!value) continue;
    const key = value.replace(/[-\s]+/g, '').toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

export const registerAnimalSchema = z.object({
  ...context,
  cohortId: uuid,
  ownerNumber: z.string().trim().min(1, 'اكتب رقم الحيوان').max(100),
  sex: z.preprocess(emptyToNull, z.enum(ANIMAL_SEX_CHOICES).nullable().optional()),
  entryDate: date('اختر تاريخ الدخول'),
  entryWeightKg: optionalWeight,
  notes: optionalText(2000),
});

export const slaughterSchema = z.object({
  ...context,
  cohortId: uuid,
  heads: z.string().trim().regex(/^[1-9]\d{0,5}$/, 'اكتب عدد الرؤوس (رقم صحيح أكبر من صفر)'),
  slaughterDate: date('اختر تاريخ الذبح'),
  openedAt: z.string().min(10),
  totalWeightKg: weight('اكتب الوزن الكلي بالكيلو'),
  liveWeightKg: optionalWeight,
  weightBasis: z.enum(SLAUGHTER_WEIGHT_BASES).default('CARCASS'),
  animalNumbers: optionalText(4000),
  notes: optionalText(2000),
}).superRefine((data, ctx) => {
  const numbers = parseAnimalNumbers(data.animalNumbers ?? '');
  if (numbers.length > 0 && numbers.length !== Number(data.heads)) {
    ctx.addIssue({
      code: 'custom',
      path: ['animalNumbers'],
      message: `كتبت ${numbers.length} رقم وعدد الرؤوس ${data.heads}. اجعلهم متساويين أو سيب الأرقام فاضية`,
    });
  }
});

export const bookingSchema = z.object({
  ...context,
  customerName: z.string().trim().min(2, 'اكتب اسم العميل').max(160),
  portion: z.enum(BOOKING_PORTIONS),
  bookedOn: date('اختر تاريخ الحجز'),
  pricingBasis: z.enum(BOOKING_PRICING),
  price: money('اكتب السعر كرقم'),
  deposit: z.preprocess(emptyToNull, money('اكتب العربون كرقم').nullable().optional()),
  notes: optionalText(2000),
});

export const deliverBookingSchema = z.object({
  ...context,
  bookingId: uuid,
  deliveredOn: date('اختر تاريخ التسليم'),
  deliveredWeightKg: optionalWeight,
});

export const cancelBookingSchema = z.object({
  ...context,
  bookingId: uuid,
  reason: z.string().trim().min(2, 'اكتب سبب الإلغاء').max(500),
  depositDisposition: z.enum(DEPOSIT_DISPOSITIONS).default('KEPT_BY_FARM'),
  depositNote: optionalText(500),
});

export const animalExitSchema = z.object({
  ...context,
  cohortId: uuid,
  animalNumbers: z.string().trim().min(1, 'اكتب رقم حيوان واحد على الأقل'),
  exitType: z.enum(ANIMAL_EXIT_TYPES),
  exitOn: date('اختر التاريخ'),
  cause: z.preprocess(emptyToNull, z.enum(ANIMAL_DEATH_CAUSES).nullable().optional()),
});

export type RegisterAnimalInput = z.infer<typeof registerAnimalSchema>;
export type SlaughterInput = z.infer<typeof slaughterSchema>;
export type BookingInput = z.infer<typeof bookingSchema>;
export type DeliverBookingInput = z.infer<typeof deliverBookingSchema>;
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;
export type AnimalExitInput = z.infer<typeof animalExitSchema>;
