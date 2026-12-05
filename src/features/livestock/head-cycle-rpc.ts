import { parseMajorUnitsToMinor } from '@/shared/money';
import { parseAnimalNumbers } from './animals-schema';
import { slaughterEffectiveAt } from './animals-rpc';
import type {
  CycleSettingsInput,
  HeadBreedInput,
  HeadContactInput,
  HeadDetailsInput,
  MarketPriceInput,
  HeadCostInput,
  HeadEntryInput,
  HeadSlaughterInput,
  HeadWeightInput,
  SurplusSaleInput,
} from './head-cycle-schema';

const context = (input: { organizationId: string; projectId: string; idempotencyKey: string }) => ({
  p_organization_id: input.organizationId,
  p_project_id: input.projectId,
  p_idempotency_key: input.idempotencyKey,
});

const minor = (value: string | null | undefined, currency: string) =>
  value ? parseMajorUnitsToMinor(value.replace(/[,٫]/, '.'), currency) : null;

/** The price per kilo the database stores: typed directly, or the head's total divided by its purchase weight (rounded to the smallest unit). */
export function entryPricePerKgMinor(
  input: { pricePerKg?: string | null; totalPrice?: string | null; purchaseWeightKg?: string | null },
  currency: string,
): string | null {
  if (input.pricePerKg) return minor(input.pricePerKg, currency);
  if (!input.totalPrice || !input.purchaseWeightKg) return null;
  const total = BigInt(minor(input.totalPrice, currency) ?? '0');
  const [whole, frac = ''] = input.purchaseWeightKg.split('.');
  const weightThousandths = BigInt(whole + frac.padEnd(3, '0').slice(0, 3));
  if (weightThousandths <= 0n) return null;
  return ((total * 1000n * 2n + weightThousandths) / (weightThousandths * 2n)).toString();
}

export const headEntryRpcArguments = (input: HeadEntryInput, currency: string) => ({
  ...context(input),
  p_cohort_id: input.cohortId,
  p_owner_number: input.ownerNumber,
  p_sex: input.sex ?? null,
  p_source_kind: input.sourceKind,
  p_source_name: input.sourceName ?? null,
  p_purchased_on: input.purchasedOn ?? null,
  p_purchase_weight_kg: input.purchaseWeightKg ?? null,
  p_price_per_kg_minor_units: entryPricePerKgMinor(input, currency),
  p_transport_cost_minor_units: minor(input.transportCost, currency) ?? '0',
  p_arrived_on: input.arrivedOn ?? null,
  p_arrival_weight_kg: input.arrivalWeightKg ?? null,
  p_notes: input.notes ?? null,
});

export const headWeightRpcArguments = (input: HeadWeightInput) => ({
  ...context(input),
  p_animal_id: input.animalId,
  p_weighed_on: input.weighedOn,
  p_weight_kg: input.weightKg,
  p_note: input.note ?? null,
});

export const headCostRpcArguments = (input: HeadCostInput, currency: string) => ({
  ...context(input),
  p_animal_id: input.animalId,
  p_cost_kind: input.costKind,
  p_amount_minor_units: parseMajorUnitsToMinor(input.amount.replace(/[,٫]/, '.'), currency),
  p_effective_on: input.effectiveOn,
  p_note: input.note ?? null,
});

export const headSlaughterRpcArguments = (input: HeadSlaughterInput, currency: string, todayCairo: string) => ({
  ...context(input),
  p_cohort_id: input.cohortId,
  p_effective_at: slaughterEffectiveAt(input.slaughterDate, input.openedAt, todayCairo),
  p_animal_numbers: parseAnimalNumbers(input.animalNumbers),
  p_live_weight_kg: input.liveWeightKg,
  p_yield_pct: input.yieldPct ?? null,
  p_slaughterhouse_fee_minor_units: minor(input.slaughterhouseFee, currency) ?? '0',
  p_slaughter_transport_minor_units: minor(input.slaughterTransport, currency) ?? '0',
  p_notes: input.notes ?? null,
});

export const surplusSaleRpcArguments = (input: SurplusSaleInput, currency: string) => ({
  ...context(input),
  p_slaughter_event_id: input.slaughterEventId,
  p_weight_kg: input.weightKg,
  p_price_per_kg_minor_units: parseMajorUnitsToMinor(input.pricePerKg.replace(/[,٫]/, '.'), currency),
  p_buyer_name: input.buyerName,
  p_sold_on: input.soldOn,
  p_notes: input.notes ?? null,
});

export const cycleSettingsRpcArguments = (input: CycleSettingsInput) => ({
  ...context(input),
  p_target_weight_kg: input.targetWeightKg,
  p_yield_pct: input.yieldPct,
});

export const headDetailsRpcArguments = (input: HeadDetailsInput, today: string) => ({
  ...context(input),
  p_animal_id: input.animalId,
  p_breed_code: input.breedCode ?? null,
  p_sex: input.sex ?? null,
  p_purpose: input.purpose ?? null,
  p_age_months_estimate: input.ageMonths ? Number(input.ageMonths) : null,
  p_age_as_of: input.ageMonths ? today : null,
  p_reproductive_status: input.reproductiveStatus ?? null,
  p_last_birth_on: input.lastBirthOn ?? null,
});

/** Arabic label to an upper-case code the database accepts: a new breed is stored by label, code is derived from a stable hash. */
export const breedCodeFor = (label: string): string => {
  let h = 5381;
  for (const ch of label.trim()) h = ((h * 33) ^ ch.codePointAt(0)!) >>> 0;
  return `B${h.toString(36).toUpperCase()}`.slice(0, 32);
};

export const headBreedRpcArguments = (input: HeadBreedInput) => ({
  ...context(input),
  p_code: breedCodeFor(input.label),
  p_label: input.label,
});

export const marketPriceRpcArguments = (input: MarketPriceInput, currency: string) => ({
  ...context(input),
  p_price_per_kg_minor_units: minor(input.pricePerKg, currency),
});

export const headContactRpcArguments = (input: HeadContactInput) => ({
  ...context(input),
  p_animal_id: input.animalId,
  p_seller_phone: input.sellerPhone ?? null,
  p_note: input.note ?? null,
});
