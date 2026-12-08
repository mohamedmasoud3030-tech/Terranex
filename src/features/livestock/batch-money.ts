import type { AnimalKind, PartnerRole, ShareBasis } from './batch-money-schema';

export const ANIMAL_KIND_LABEL: Record<AnimalKind, string> = {
  CATTLE: 'أبقار', BUFFALO: 'جاموس', SHEEP: 'خرفان', OTHER: 'أخرى',
};
export const PARTNER_ROLE_LABEL: Record<PartnerRole, string> = {
  FINANCIER: 'ممول', OPERATOR: 'مشغّل', BOTH: 'ممول ومشغّل',
};
export const CYCLE_STATUS_LABEL = { OPEN: 'مفتوحة', RUNNING: 'شغّالة', CLOSED: 'مقفولة' } as const;
export const COST_CATEGORY_LABEL: Record<string, string> = {
  ACQUISITION: 'شراء', FEED: 'علف', HEALTH: 'تحصين وعلاج', LABOR: 'عمالة', FACILITIES: 'كهرباء ومياه',
  TRANSPORT: 'نقل', OTHER: 'أخرى',
};

/** Basis points to a percentage the owner reads in his own digits: 16000 -> "١٦٠٪". */
const BPS_FORMATTER = new Intl.NumberFormat('ar-EG', { useGrouping: false, maximumFractionDigits: 2 });

export function formatBps(bps: number | string | null | undefined): string {
  if (bps === null || bps === undefined) return '-';
  const value = Number(bps) / 100;
  if (!Number.isFinite(value)) return '-';
  return `${value < 0 ? '-' : ''}${BPS_FORMATTER.format(Math.abs(value))}٪`;
}

/** The method used for one investor, in words the owner reads on the partner card. */
export function shareMethodLabel(basis: ShareBasis, bps: number | null): string {
  if (basis === 'PRO_RATA') return 'نسبة مساهمته من إجمالي المساهمات';
  const percent = formatBps(bps);
  return basis === 'FIXED_PROFIT' ? `نسبة ثابتة ${percent} من الربح` : `نسبة ثابتة ${percent} من الإيراد`;
}

/**
 * Reference implementation of the close-time split, used by the tests to pin
 * the owner's rules: fixed percentages first, the remainder pro-rata over the
 * contributions, drawings deducted. The screens never call this: they show
 * the amounts the close recorded in the database.
 */
export type SharePartner = {
  id: string; basis: ShareBasis; bps: number | null; contribution: bigint; drawn: bigint;
};
export type ShareResult = { id: string; share: bigint; netDue: bigint };

export function splitShares(revenue: bigint, cost: bigint, partners: readonly SharePartner[]): ShareResult[] {
  const profit = revenue - cost > 0n ? revenue - cost : 0n;
  let available = profit;
  const out = new Map<string, bigint>();
  // Fixed partners first, in the given order, each capped by the profit still available.
  for (const p of partners.filter((x) => x.basis !== 'PRO_RATA')) {
    const asked = p.basis === 'FIXED_PROFIT'
      ? (profit * BigInt(p.bps ?? 0)) / 10000n
      : (revenue * BigInt(p.bps ?? 0)) / 10000n;
    const share = asked < available ? asked : available;
    available -= share;
    out.set(p.id, share);
  }
  const pool = partners.filter((x) => x.basis === 'PRO_RATA');
  const total = pool.reduce((sum, p) => sum + p.contribution, 0n);
  for (const p of pool) out.set(p.id, total > 0n ? (available * p.contribution) / total : 0n);
  return partners.map((p) => {
    const share = out.get(p.id) ?? 0n;
    return { id: p.id, share, netDue: share - p.drawn };
  });
}

const RULES: ReadonlyArray<readonly [string, string]> = [
  ['open slaughter booking', 'فيه حجوزات لسه مفتوحة. سلّمها أو الغيها الأول.'],
  ['not yet recognized', 'فيه حجز اتسلّم ومتسجّلش إيراده. سجّل إيراد الحجز الأول.'],
  ['sale(s) are not transferred', 'فيه بيع لسه مش مكتمل على الدفعة.'],
  ['uncollected', 'فيه فلوس لسه ما اتحصّلتش. حصّلها الأول.'],
  ['no recorded contribution', 'فيه شريك مفيش له مساهمة مسجلة.'],
  ['already closed', 'الدفعة اتقفلت قبل كده.'],
  ['frozen', 'الاتفاق اتجمّد بعد تسجيل فلوس أو الإقفال.'],
  ['already recognized', 'إيراد الحجز ده اتسجّل قبل كده.'],
  ['revenue is recognized when the booking is delivered', 'الإيراد بيتسجّل بعد التسليم.'],
  ['amount must be greater than zero', 'اكتب مبلغ أكبر من صفر.'],
  ['category must be one of the farm categories', 'اختار نوع المصروف: أكل، دوا، عمالة، نقل، أو تاني.'],
  ['date cannot be in the future', 'التاريخ ما ينفعش يكون في المستقبل.'],
  ['needs a description of 3 to 500', 'اكتب وصف للمصروف (٣ حروف على الأقل).'],
  ['needs one cash account on the project, found several', 'فيه أكتر من خزنة للمشروع. حدّد الخزنة الأول.'],
  ['needs a cash account on the project', 'مفيش خزنة مسجلة للمشروع. سجّل الخزنة الأول.'],
  ['livestock project not found', 'المشروع مش موجود.'],
  ['livestock cohort not found', 'الدفعة مش موجودة.'],
  ['idempotency key of 8 to 120', 'حدّث الصفحة وأعد المحاولة.'],
  ['forbidden', 'لا تملك صلاحية تنفيذ هذا الإجراء.'],
  ['authentication required', 'انتهت جلسة الدخول. سجّل الدخول ثم أعد المحاولة.'],
  ['idempotency key payload mismatch', 'حدّث الصفحة وأعد المحاولة.'],
];

export function batchMoneyErrorMessage(raw: string): string {
  const lower = raw.toLowerCase();
  return RULES.find(([needle]) => lower.includes(needle))?.[1] ?? 'تعذر الحفظ. راجع البيانات وحاول مجددًا.';
}
