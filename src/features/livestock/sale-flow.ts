import { parseMajorUnitsToMinor } from '@/shared/money';

export const SALE_PAYMENT_MODES = ['CASH', 'CREDIT', 'PARTIAL'] as const;
export type SalePaymentMode = (typeof SALE_PAYMENT_MODES)[number];

export const SALE_PAYMENT_MODE_LABEL: Record<SalePaymentMode, string> = {
  CASH: 'كاش (تحصيل كامل الآن)',
  CREDIT: 'آجل (بدون تحصيل الآن)',
  PARTIAL: 'دفعة الآن والباقي آجل',
};

export type SaleFlowAmounts = Readonly<{
  totalMinor: bigint;
  collectedMinor: bigint;
  outstandingMinor: bigint;
}>;

/**
 * Preview of the one-step sale. Display only: the database re-derives every
 * amount from the same integers, so this never decides what is posted.
 */
export function computeSaleFlowAmounts(input: {
  quantity: number;
  unitPriceMinor: bigint;
  mode: SalePaymentMode;
  collectedMinor?: bigint;
}): SaleFlowAmounts {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new Error('sale quantity must be a positive integer');
  }
  if (input.unitPriceMinor <= 0n) throw new Error('unit price must be positive');
  const totalMinor = BigInt(input.quantity) * input.unitPriceMinor;
  let collectedMinor = 0n;
  if (input.mode === 'CASH') collectedMinor = totalMinor;
  if (input.mode === 'PARTIAL') {
    collectedMinor = input.collectedMinor ?? 0n;
    if (collectedMinor <= 0n || collectedMinor >= totalMinor) {
      throw new Error('partial collection must be between zero and the sale total');
    }
  }
  return { totalMinor, collectedMinor, outstandingMinor: totalMinor - collectedMinor };
}

/** Average weight per head in kg, 3 decimals, or null when not computable. */
export function averageWeightPerHeadKg(totalWeightKg: string, quantity: number): string | null {
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(totalWeightKg.trim());
  if (!match || !Number.isInteger(quantity) || quantity <= 0) return null;
  const milli = BigInt(match[1]) * 1000n + BigInt((match[2] ?? '').padEnd(3, '0'));
  if (milli <= 0n) return null;
  const perHead = milli / BigInt(quantity);
  const whole = perHead / 1000n;
  const frac = (perHead % 1000n).toString().padStart(3, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole.toString();
}

export const sellCohortRpcArguments = (input: {
  organizationId: string;
  projectId: string;
  idempotencyKey: string;
  cohortId: string;
  buyerPartyId: string;
  saleReference: string;
  saleDate: string;
  quantity: string;
  unitPrice: string;
  totalWeightKg: string;
  paymentMode: SalePaymentMode;
  cashAccountId?: string | null;
  collectedAmount?: string | null;
  evidenceReference: string;
}, currency: string) => ({
  p_organization_id: input.organizationId,
  p_project_id: input.projectId,
  p_cohort_id: input.cohortId,
  p_buyer_party_id: input.buyerPartyId,
  p_sale_reference: input.saleReference,
  p_sale_date: input.saleDate,
  p_quantity: Number(input.quantity),
  p_unit_price_minor_units: parseMajorUnitsToMinor(input.unitPrice, currency),
  p_total_weight_kg: input.totalWeightKg,
  p_payment_mode: input.paymentMode,
  p_cash_account_id: input.paymentMode === 'CREDIT' ? null : input.cashAccountId ?? null,
  p_collected_minor_units: input.paymentMode === 'PARTIAL' && input.collectedAmount
    ? parseMajorUnitsToMinor(input.collectedAmount, currency)
    : null,
  p_evidence_reference: input.evidenceReference,
  p_idempotency_key: input.idempotencyKey,
});
