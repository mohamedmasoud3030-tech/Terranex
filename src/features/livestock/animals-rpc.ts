import { parseMajorUnitsToMinor } from '@/shared/money';
import {
  parseAnimalNumbers,
  type AnimalExitInput,
  type BookingInput,
  type CancelBookingInput,
  type DeliverBookingInput,
  type RegisterAnimalInput,
  type SlaughterInput,
} from './animals-schema';

const context = (input: { organizationId: string; projectId: string; idempotencyKey: string }) => ({
  p_organization_id: input.organizationId,
  p_project_id: input.projectId,
  p_idempotency_key: input.idempotencyKey,
});

export const registerAnimalRpcArguments = (input: RegisterAnimalInput) => ({
  ...context(input),
  p_cohort_id: input.cohortId,
  p_owner_number: input.ownerNumber,
  p_sex: input.sex ?? null,
  p_entry_date: input.entryDate,
  p_entry_weight_kg: input.entryWeightKg ?? null,
  p_notes: input.notes ?? null,
});

/**
 * The moment a slaughter counts from. Today's slaughter keeps the instant the
 * form was opened (stable across retries, and never in the future), so the
 * headcount drops right away; an earlier day is stamped at midday UTC.
 */
export function slaughterEffectiveAt(slaughterDate: string, openedAt: string, todayCairo: string): string {
  return slaughterDate === todayCairo ? openedAt : `${slaughterDate}T12:00:00Z`;
}

export const slaughterRpcArguments = (input: SlaughterInput, todayCairo: string) => ({
  ...context(input),
  p_cohort_id: input.cohortId,
  p_heads: Number(input.heads),
  p_effective_at: slaughterEffectiveAt(input.slaughterDate, input.openedAt, todayCairo),
  p_total_weight_kg: input.totalWeightKg,
  p_weight_basis: input.weightBasis,
  p_live_weight_kg: input.liveWeightKg ?? null,
  p_animal_numbers: parseAnimalNumbers(input.animalNumbers ?? ''),
  p_notes: input.notes ?? null,
});

export const bookingRpcArguments = (input: BookingInput, currency: string) => ({
  ...context(input),
  p_customer_name: input.customerName,
  p_portion: input.portion,
  p_booked_on: input.bookedOn,
  p_pricing_basis: input.pricingBasis,
  p_price_minor_units: parseMajorUnitsToMinor(input.price.replace(/[,٫]/, '.'), currency),
  p_deposit_minor_units: input.deposit
    ? parseMajorUnitsToMinor(input.deposit.replace(/[,٫]/, '.'), currency)
    : '0',
  p_notes: input.notes ?? null,
});

export const deliverBookingRpcArguments = (input: DeliverBookingInput) => ({
  ...context(input),
  p_booking_id: input.bookingId,
  p_delivered_on: input.deliveredOn,
  p_delivered_weight_kg: input.deliveredWeightKg ?? null,
});

export const cancelBookingRpcArguments = (input: CancelBookingInput) => ({
  p_organization_id: input.organizationId,
  p_project_id: input.projectId,
  p_booking_id: input.bookingId,
  p_reason: input.reason,
  p_deposit_disposition: input.depositDisposition ?? 'KEPT_BY_FARM',
  p_deposit_disposition_note: input.depositNote ?? null,
});

export const animalExitRpcArguments = (input: AnimalExitInput) => ({
  ...context(input),
  p_cohort_id: input.cohortId,
  p_animal_numbers: parseAnimalNumbers(input.animalNumbers),
  p_exit_type: input.exitType,
  p_exit_on: input.exitOn,
  p_cause_category: input.exitType === 'DEAD' ? input.cause ?? 'UNKNOWN' : null,
});
