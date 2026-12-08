'use server';

import { revalidatePath } from 'next/cache';
import type { ZodType } from 'zod';
import type { ActionState } from '@/features/auth/actions';
import { getProject } from '@/features/projects/queries';
import { createClient } from '@/shared/supabase/server';
import {
  addPartnerRpcArguments,
  batchCycleRpcArguments,
  closeBatchRpcArguments,
  partnerMoneyRpcArguments,
  recognizeBookingRpcArguments,
} from './batch-money-rpc';
import {
  addPartnerSchema,
  batchCycleSchema,
  closeBatchSchema,
  partnerMoneySchema,
  recognizeBookingSchema,
} from './batch-money-schema';
import { batchMoneyErrorMessage } from './batch-money';
import { minimumParticipationMinor, participationShortfall } from './batch-finance';
import { getBatchPartners } from './batch-money-queries';
import { currencyDecimals, formatMinorUnits, parseMajorUnitsToMinor } from '@/shared/money';
import { commandFailureState, commandSuccessState } from './idempotency';

async function invoke<T extends { projectId: string }>(
  prev: ActionState,
  schema: ZodType<T>,
  form: FormData,
  rpc: string,
  argumentsFor: (input: T) => Record<string, unknown> | Promise<Record<string, unknown>>,
): Promise<ActionState> {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة');
  }
  let args: Record<string, unknown>;
  try {
    args = await argumentsFor(parsed.data);
  } catch {
    return commandFailureState(prev, 'تأكد من الأرقام المكتوبة.');
  }
  const { error } = await (await createClient()).rpc(rpc, args);
  if (error) return commandFailureState(prev, batchMoneyErrorMessage(error.message));
  revalidatePath(`/projects/${parsed.data.projectId}/livestock/batch-money`);
  return commandSuccessState(prev);
}

export async function addBatchPartner(prev: ActionState, form: FormData) {
  return invoke(prev, addPartnerSchema, form, 'add_livestock_batch_partner', addPartnerRpcArguments);
}

export async function recordPartnerMoney(prev: ActionState, form: FormData) {
  const parsed = partnerMoneySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة');
  }
  const input = parsed.data;
  // The currency is the project's own, read here, never taken from the form.
  const project = await getProject(input.projectId);
  if (!project) return commandFailureState(prev, 'المشروع غير موجود.');

  if (input.kind === 'FUNDING') {
    // A participation starts at 100,000: a payment that leaves the partner under
    // the minimum is refused here, before it reaches the ledger.
    const partners = await getBatchPartners(input.projectId);
    const partner = partners.find((row) => row.partner_id === input.partnerId);
    const amountMinor = parseMajorUnitsToMinor(input.amount.replace(/[,٫]/, '.'), project.reporting_currency);
    const after = BigInt(partner?.paid_in_minor_units ?? '0') + amountMinor;
    const short = participationShortfall({
      partnerTotalAfterMinor: after,
      minimumMinor: minimumParticipationMinor(currencyDecimals(project.reporting_currency)),
    });
    if (short > 0n) {
      return commandFailureState(prev,
        `أقل مشاركة ١٠٠ ألف جنيه. ناقص ${formatMinorUnits(String(short), project.reporting_currency)}.`);
    }
  }

  const { error } = await (await createClient())
    .rpc('record_livestock_batch_partner_money', partnerMoneyRpcArguments(input, project.reporting_currency));
  if (error) return commandFailureState(prev, batchMoneyErrorMessage(error.message));
  revalidatePath(`/projects/${input.projectId}/livestock/batch-money`);
  return commandSuccessState(prev);
}

export async function setBatchCycle(prev: ActionState, form: FormData) {
  return invoke(prev, batchCycleSchema, form, 'set_livestock_batch_cycle', batchCycleRpcArguments);
}

export async function recognizeBookingRevenue(prev: ActionState, form: FormData) {
  return invoke(prev, recognizeBookingSchema, form, 'recognize_livestock_booking_revenue', recognizeBookingRpcArguments);
}

export async function closeBatchMoney(prev: ActionState, form: FormData) {
  return invoke(prev, closeBatchSchema, form, 'close_livestock_batch_money', closeBatchRpcArguments);
}
