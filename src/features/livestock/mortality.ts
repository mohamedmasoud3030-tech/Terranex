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

/** One decimal place, never a fabricated value when the basis is unusable. */
export function mortalityRate(row: MortalityRateRead): MortalityRateResult {
  const reason = RATE_STATUS_REASON[row.rate_status] ?? 'حالة معدل النفوق غير معروفة.';
  if (row.rate_status !== 'OK' || row.quantity_basis <= 0) {
    return { ratePct: null, blockedReason: reason };
  }
  return { ratePct: Math.round((row.mortality_quantity / row.quantity_basis) * 1000) / 10, blockedReason: null };
}

export function formatMortalityRate(row: MortalityRateRead): string {
  const result = mortalityRate(row);
  return result.ratePct === null ? '—' : `${result.ratePct}%`;
}

/** "2 من 20" — the fraction behind the percentage, always shown together. */
export function mortalityFractionText(row: MortalityRateRead): string {
  return `${row.mortality_quantity} من ${row.quantity_basis}`;
}
