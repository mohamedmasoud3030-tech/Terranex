import type { AnimalStatus, BookingPortion, BookingPricing, BookingStatus } from './animals-schema';

export const ANIMAL_STATUS_LABEL: Record<AnimalStatus, string> = {
  ACTIVE: 'نشط', SOLD: 'مباع', DEAD: 'نافق', SLAUGHTERED: 'مذبوح',
};
export const ANIMAL_STATUS_TONE: Record<AnimalStatus, 'success' | 'neutral' | 'danger' | 'warning'> = {
  ACTIVE: 'success', SOLD: 'neutral', DEAD: 'danger', SLAUGHTERED: 'warning',
};
export const SPECIES_LABEL: Record<string, string> = {
  CATTLE: 'أبقار', BUFFALO: 'جاموس', SHEEP: 'خرفان', GOAT: 'ماعز',
};
export const ANIMAL_SEX_LABEL: Record<string, string> = { MALE: 'ذكر', FEMALE: 'أنثى', UNKNOWN: 'غير محدد' };
export const PORTION_LABEL: Record<BookingPortion, string> = { QUARTER: 'ربع', HALF: 'نصف', WHOLE: 'كامل' };
export const PRICING_LABEL: Record<BookingPricing, string> = { PER_PORTION: 'بالجزء', PER_KG: 'بالكيلو' };
export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  OPEN: 'مستني الذبح', PARTIAL: 'اتوزّع جزء', ALLOCATED: 'جاهز للتسليم',
  DELIVERED: 'اتسلّم', CANCELED: 'ملغي',
};
export const BOOKING_STATUS_TONE: Record<BookingStatus, 'success' | 'neutral' | 'danger' | 'warning'> = {
  OPEN: 'warning', PARTIAL: 'warning', ALLOCATED: 'success', DELIVERED: 'neutral', CANCELED: 'danger',
};
export const DEPOSIT_DISPOSITION_LABEL: Record<string, string> = {
  RETURN_TO_CUSTOMER: 'العربون يرجع للعميل',
  KEPT_BY_FARM: 'العربون يتحجز للمزرعة',
  UNDECIDED: 'العربون لسه مش متقرر',
};
export const WEIGHT_BASIS_LABEL: Record<'LIVE' | 'CARCASS', string> = { LIVE: 'وزن حي', CARCASS: 'وزن بعد الذبح' };
export const DEATH_CAUSE_LABEL: Record<string, string> = {
  DISEASE: 'مرض', INJURY: 'إصابة', PREDATION: 'افتراس', WEATHER: 'طقس', UNKNOWN: 'غير معروف', OTHER: 'سبب آخر',
};
