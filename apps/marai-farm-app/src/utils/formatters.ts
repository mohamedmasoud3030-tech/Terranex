import type {
  AbnormalCaseStatus,
  AnimalPurpose,
  AnimalSex,
  AnimalSource,
  AnimalStatus,
  ExpenseCategory,
  PregnancyStatus,
  Species,
  TraderType,
} from '../domain/types';

export function formatMoney(amount: number, currency = 'ج.م'): string {
  const formatted = new Intl.NumberFormat('ar-EG', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(amount);
  return `${formatted} ${currency}`;
}

export function formatNumber(val: number, maxDecimals = 2): string {
  return new Intl.NumberFormat('ar-EG', {
    maximumFractionDigits: maxDecimals,
  }).format(val);
}

export function formatWeightChangeSummary(diffKg: number, days: number): string {
  const rounded = Math.round(diffKg * 10) / 10;
  const daysSuffix = days > 0 ? ` في ${formatNumber(days)} يوم` : '';
  if (rounded < 0) {
    return `نزل ${formatNumber(Math.abs(rounded), 1)} كجم${daysSuffix}`;
  }
  if (rounded === 0) {
    return `ثابت${daysSuffix}`;
  }
  return `زاد ${formatNumber(rounded, 1)} كجم${daysSuffix}`;
}

export function formatArabicDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return new Intl.DateTimeFormat('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatDateTime(isoDateTime: string | null | undefined): string {
  if (!isoDateTime) return 'لم تتم بعد';
  const dt = new Date(isoDateTime);
  if (Number.isNaN(dt.getTime())) return isoDateTime;
  return new Intl.DateTimeFormat('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(dt);
}

export function speciesLabel(species: Species | 'mixed'): string {
  switch (species) {
    case 'cow':
      return 'أبقار';
    case 'buffalo':
      return 'جاموس';
    case 'sheep':
      return 'أغنام';
    case 'mixed':
      return 'مختلط';
  }
}

export function speciesSingleLabel(species: Species): string {
  switch (species) {
    case 'cow':
      return 'بقري';
    case 'buffalo':
      return 'جاموسي';
    case 'sheep':
      return 'أغنام';
  }
}

export function sexLabel(sex: AnimalSex): string {
  return sex === 'female' ? 'أنثى' : 'ذكر';
}

export function purposeLabel(purpose: AnimalPurpose): string {
  switch (purpose) {
    case 'fattening':
      return 'تسمين';
    case 'breeding':
      return 'تربية';
    case 'general':
      return 'عام';
  }
}

export function sourceLabel(source: AnimalSource): string {
  return source === 'born_on_farm' ? 'مولود بالمزرعة' : 'شراء';
}

export function statusLabel(status: AnimalStatus): string {
  switch (status) {
    case 'present':
      return 'موجودة';
    case 'sold':
      return 'مباعة';
    case 'dead':
      return 'نافقة';
    case 'slaughtered':
      return 'مذبوحة';
  }
}

export function categoryLabel(category: ExpenseCategory): string {
  switch (category) {
    case 'feed':
      return 'علف';
    case 'labor':
      return 'عمالة';
    case 'electricity':
      return 'كهرباء';
    case 'treatment':
      return 'علاج';
    case 'other':
      return 'أخرى';
  }
}

export function pregnancyStatusLabel(status: PregnancyStatus): string {
  switch (status) {
    case 'pending':
      return 'بانتظار التأكيد';
    case 'confirmed':
      return 'حمل مؤكد';
    case 'negative':
      return 'غير حامل';
    case 'born':
      return 'تمت الولادة';
    case 'aborted':
      return 'إجهاض';
  }
}

export function abnormalStatusLabel(status: AbnormalCaseStatus): string {
  switch (status) {
    case 'reported':
      return 'بلاغ جديد';
    case 'treated':
      return 'تم العلاج';
    case 'follow_up':
      return 'قيد المتابعة';
    case 'closed':
      return 'مغلقة';
  }
}

export function traderTypeLabel(type: TraderType): string {
  switch (type) {
    case 'supplier':
      return 'مورد';
    case 'buyer':
      return 'مشتري';
    case 'both':
      return 'مورد ومشتري';
  }
}
