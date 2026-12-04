/**
 * GF-028 — per-cohort mortality rate.
 *
 * The database exposes the numerator (mortality quantity) and the denominator
 * (opening headcount + births + split_in + merge_in) and never a stored
 * percentage, so the arithmetic stays visible to the operator. When the basis
 * cannot support a rate the helper refuses to invent one and names the reason.
 */
export type MortalityRateRead = {
  cohort_id: string;
  organization_id: string;
  project_id: string;
  cohort_reference: string;
  opening_headcount: number;
  births: number;
  split_in: number;
  merge_in: number;
  mortality_quantity: number;
  quantity_basis: number;
  rate_status: string;
};

export type MortalityRateResult =
  | { ratePct: number; blockedReason: null }
  | { ratePct: null; blockedReason: string };

const RATE_STATUS_REASON: Record<string, string> = {
  NO_BASIS: 'لا توجد قاعدة كمية مسجلة لهذه الدفعة بعد.',
  BASIS_MISSING: 'يوجد نفوق مسجل بدون أي رأس دخل الدفعة؛ راجع واقعات الكمية.',
  BASIS_BELOW_MORTALITY: 'النفوق المسجل أكبر من أساس الكمية؛ راجع واقعات الكمية.',
};

/** Short label for tight spaces (table cells); the full sentence stays in `title`. */
const RATE_STATUS_SHORT: Record<string, string> = {
  NO_BASIS: 'لا قاعدة كمية',
  BASIS_MISSING: 'نفوق بدون أساس',
  BASIS_BELOW_MORTALITY: 'الأساس أقل من النفوق',
};

export function mortalityBlockedShort(row: MortalityRateRead): string {
  return RATE_STATUS_SHORT[row.rate_status] ?? 'حالة غير معروفة';
}

/** One decimal place, never a fabricated value when the basis is unusable. */
export function mortalityRate(row: MortalityRateRead): MortalityRateResult {
  const reason = RATE_STATUS_REASON[row.rate_status] ?? 'حالة معدل النفوق غير معروفة.';
  if (row.rate_status !== 'OK' || row.quantity_basis <= 0) {
    return { ratePct: null, blockedReason: reason };
  }
  return { ratePct: Math.round((row.mortality_quantity / row.quantity_basis) * 1000) / 10, blockedReason: null };
}

/**
 * The same rule for a project-wide roll-up: the aggregate is only a rate when
 * the deaths it sums can be carried by the basis it sums.
 */
export function rollupMortalityStatus(deaths: number, basis: number): string {
  if (basis <= 0) return deaths > 0 ? 'BASIS_MISSING' : 'NO_BASIS';
  return deaths > basis ? 'BASIS_BELOW_MORTALITY' : 'OK';
}

export function formatMortalityRate(row: MortalityRateRead): string {
  const result = mortalityRate(row);
  return result.ratePct === null ? '—' : `${result.ratePct}%`;
}

/** "2 من 20" — the fraction behind the percentage, always shown together. */
export function mortalityFractionText(row: MortalityRateRead): string {
  return `${row.mortality_quantity} من ${row.quantity_basis}`;
}
