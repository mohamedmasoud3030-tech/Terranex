import { parseMajorUnitsToMinor } from '@/shared/money';
import {
  percentToBps,
  type AddPartnerInput,
  type BatchCycleInput,
  type CloseBatchInput,
  type PartnerMoneyInput,
  type RecognizeBookingInput,
} from './batch-money-schema';

const context = (input: { organizationId: string; projectId: string; idempotencyKey: string }) => ({
  p_organization_id: input.organizationId,
  p_project_id: input.projectId,
  p_idempotency_key: input.idempotencyKey,
});

export const addPartnerRpcArguments = (input: AddPartnerInput) => ({
  ...context(input),
  p_cohort_id: input.cohortId,
  p_party_id: input.partyId,
  p_partner_role: input.partnerRole,
  p_share_basis: input.shareBasis,
  p_share_bps: input.shareBasis === 'PRO_RATA' || !input.fixedPercent ? null : percentToBps(input.fixedPercent),
  p_joined_on: input.joinedOn,
});

export const partnerMoneyRpcArguments = (input: PartnerMoneyInput, currency: string) => ({
  ...context(input),
  p_cohort_id: input.cohortId,
  p_partner_id: input.partnerId,
  p_kind: input.kind,
  p_amount_minor_units: parseMajorUnitsToMinor(input.amount.replace(/[,٫]/, '.'), currency),
  p_occurred_on: input.occurredOn,
  p_cash_account_id: input.cashAccountId,
  p_note: input.note ?? null,
});

export const batchCycleRpcArguments = (input: BatchCycleInput) => ({
  ...context(input),
  p_cohort_id: input.cohortId,
  p_animal_kind: input.animalKind,
  p_opened_on: input.openedOn,
  p_planned_close_on: input.plannedCloseOn ?? null,
});

export const recognizeBookingRpcArguments = (input: RecognizeBookingInput) => ({
  ...context(input),
  p_booking_id: input.bookingId,
  p_cash_account_id: input.cashAccountId,
});

export const closeBatchRpcArguments = (input: CloseBatchInput) => ({
  ...context(input),
  p_cohort_id: input.cohortId,
  p_close_note: input.closeNote,
});
