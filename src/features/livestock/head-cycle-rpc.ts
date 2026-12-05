import { parseMajorUnitsToMinor } from '@/shared/money';
import { parseAnimalNumbers } from './animals-schema';
import { slaughterEffectiveAt } from './animals-rpc';
import type {
  CycleSettingsInput,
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

export const headEntryRpcArguments = (input: HeadEntryInput, currency: string) => ({
  ...context(input),
  p_cohort_id: input.cohortId,
  p_owner_number: input.ownerNumber,
  p_sex: input.sex ?? null,
  p_source_kind: input.sourceKind,
  p_source_name: input.sourceName ?? null,
  p_purchased_on: input.purchasedOn ?? null,
  p_purchase_weight_kg: input.purchaseWeightKg ?? null,
  p_price_per_kg_minor_units: minor(input.pricePerKg, currency),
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
