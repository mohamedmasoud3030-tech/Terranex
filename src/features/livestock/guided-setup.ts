import { z } from 'zod';

/**
 * Guided first-run setup for the livestock edition.
 *
 * Three screens, each one form: the farm, the first batch, the first sale.
 * This module holds only the defaults and the input checks. Every write still
 * goes through the same database commands the full screens use, so no rule,
 * guard or accounting step is skipped. Fields the owner does not need to think
 * about get a fixed, readable default here instead of a form field.
 */

export const GUIDED_CURRENCY = 'EGP';
export const GUIDED_TIME_ZONE = 'Africa/Cairo';

export const GUIDED_SPECIES = ['SHEEP', 'CATTLE', 'BUFFALO', 'GOAT'] as const;
export type GuidedSpecies = (typeof GUIDED_SPECIES)[number];

export const GUIDED_SPECIES_LABEL: Record<GuidedSpecies, string> = {
  SHEEP: 'أغنام',
  CATTLE: 'أبقار',
  BUFFALO: 'جاموس',
  GOAT: 'ماعز',
};

export const GUIDED_PAYMENT_LABEL = {
  CASH: 'استلمت الفلوس كلها',
  PARTIAL: 'استلمت جزء والباقي عليه',
  CREDIT: 'لسه ما استلمتش',
} as const;

export const GUIDED_DEFAULTS = {
  cashAccountName: 'الخزينة',
  siteName: 'العنبر الرئيسي',
  siteReference: 'MAIN',
  siteType: 'BARN',
  herdPurpose: 'MEAT',
  cohortOrigin: 'OPENING_BALANCE',
  activationReason: 'بداية التشغيل',
} as const;

/** Today as YYYY-MM-DD on the farm's clock (Cairo), not the server's. */
export function guidedToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: GUIDED_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function compactDate(isoDate: string): string {
  return isoDate.replaceAll('-', '');
}

/** Short stable suffix from the form's own nonce, so references never collide. */
function shortId(nonce: string): string {
  return nonce.replaceAll('-', '').slice(0, 6).toUpperCase();
}

export const guidedHerdName = (species: GuidedSpecies) => `قطيع ${GUIDED_SPECIES_LABEL[species]}`;
export const guidedHerdReference = (species: GuidedSpecies) => `H-${species}`;
export const guidedCohortReference = (originDate: string, nonce: string) =>
  `B-${compactDate(originDate)}-${shortId(nonce)}`;
export const guidedSaleReference = (saleDate: string, nonce: string) =>
  `S-${compactDate(saleDate)}-${shortId(nonce)}`;
export const guidedSaleEvidence = (saleDate: string) => `بيع بتاريخ ${saleDate}`;

const nonce = z.string().trim().min(8, 'حدّث الصفحة وأعد المحاولة').max(80);
const uuid = z.string().uuid('حدّث الصفحة وأعد المحاولة');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'التاريخ غير صحيح');

/** Optional date field: empty means today. */
const optionalDate = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  isoDate.optional(),
);

export const guidedFarmSchema = z.object({
  farmName: z.string().trim().min(2, 'اكتب اسم المزرعة').max(120, 'الاسم طويل'),
  nonce,
  organizationId: z.preprocess((v) => (v === '' ? undefined : v), uuid.optional()),
  projectId: z.preprocess((v) => (v === '' ? undefined : v), uuid.optional()),
});

export const guidedBatchSchema = z.object({
  organizationId: uuid,
  projectId: uuid,
  nonce,
  species: z.enum(GUIDED_SPECIES, { message: 'اختر نوع الحيوان' }),
  headcount: z.string().trim().regex(/^[1-9]\d{0,5}$/, 'اكتب عدد الرؤوس بالأرقام'),
  originDate: optionalDate,
});

export const guidedSaleSchema = z.object({
  organizationId: uuid,
  projectId: uuid,
  cohortId: uuid,
  nonce,
  buyerName: z.string().trim().min(2, 'اكتب اسم المشتري').max(160),
  quantity: z.string().trim().regex(/^[1-9]\d{0,5}$/, 'اكتب عدد الرؤوس المباعة'),
  unitPrice: z.string().trim().min(1, 'اكتب سعر الرأس'),
  totalWeightKg: z.string().trim().min(1, 'اكتب وزن الرؤوس المباعة بالكيلو'),
  paymentMode: z.enum(['CASH', 'PARTIAL', 'CREDIT'], { message: 'اختر طريقة الاستلام' }),
  collectedAmount: z.string().trim().optional(),
  saleDate: optionalDate,
});

export type GuidedStep = 'farm' | 'batch' | 'sale' | 'done';

/** Which screen the owner is on, from what already exists. */
export function guidedStep(state: Readonly<{
  hasProject: boolean;
  hasCohort: boolean;
  hasSale: boolean;
}>): GuidedStep {
  if (!state.hasProject) return 'farm';
  if (!state.hasCohort) return 'batch';
  if (!state.hasSale) return 'sale';
  return 'done';
}

/** Counts shown in the "before / after" of the flow, kept next to the code that implements it. */
export const GUIDED_FLOW_SUMMARY = {
  formsBefore: 9,
  formsAfter: 3,
} as const;
