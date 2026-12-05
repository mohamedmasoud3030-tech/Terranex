'use server';

import { revalidatePath } from 'next/cache';
import type { ZodType } from 'zod';
import type { ActionState } from '@/features/auth/actions';
import { getProject } from '@/features/projects/queries';
import { createClient } from '@/shared/supabase/server';
import {
  cycleSettingsRpcArguments,
  headBreedRpcArguments,
  headContactRpcArguments,
  headCostRpcArguments,
  headDetailsRpcArguments,
  marketPriceRpcArguments,
  headEntryRpcArguments,
  headSlaughterRpcArguments,
  headWeightRpcArguments,
  surplusSaleRpcArguments,
} from './head-cycle-rpc';
import {
  cycleSettingsSchema,
  headBreedSchema,
  headContactSchema,
  headCostSchema,
  headDetailsSchema,
  marketPriceSchema,
  headEntrySchema,
  headSlaughterSchema,
  headWeightSchema,
  surplusSaleSchema,
} from './head-cycle-schema';
import { livestockErrorMessage } from './errors';
import { guidedToday } from './guided-setup';
import { commandFailureState, commandSuccessState } from './idempotency';

const CYCLE_PATH = (projectId: string) => `/projects/${projectId}/livestock/cycle`;

async function projectCurrency(projectId: string): Promise<string> {
  const project = await getProject(projectId);
  if (!project) throw new Error('project not found');
  return project.reporting_currency;
}

async function invoke<T extends { projectId: string }>(
  prev: ActionState,
  schema: ZodType<T>,
  form: FormData,
  rpc: string,
  argumentsFor: (input: T) => Promise<Record<string, unknown>>,
): Promise<ActionState> {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة');
  }
  let args: Record<string, unknown>;
  try {
    args = await argumentsFor(parsed.data);
  } catch {
    return commandFailureState(prev, 'تأكد من الأرقام المكتوبة (الوزن والسعر).');
  }
  const { error } = await (await createClient()).rpc(rpc, args);
  if (error) return commandFailureState(prev, livestockErrorMessage(error.message));
  revalidatePath(CYCLE_PATH(parsed.data.projectId));
  revalidatePath(`/projects/${parsed.data.projectId}/livestock/animals`);
  revalidatePath(`/projects/${parsed.data.projectId}/livestock`);
  revalidatePath('/');
  return commandSuccessState(prev);
}

export async function recordHeadEntry(prev: ActionState, form: FormData) {
  return invoke(prev, headEntrySchema, form, 'record_livestock_head_entry',
    async (input) => headEntryRpcArguments(input, await projectCurrency(input.projectId)));
}

export async function recordHeadWeight(prev: ActionState, form: FormData) {
  return invoke(prev, headWeightSchema, form, 'record_livestock_head_weight',
    async (input) => headWeightRpcArguments(input));
}

export async function recordHeadCost(prev: ActionState, form: FormData) {
  return invoke(prev, headCostSchema, form, 'record_livestock_head_cost',
    async (input) => headCostRpcArguments(input, await projectCurrency(input.projectId)));
}

export async function recordHeadSlaughter(prev: ActionState, form: FormData) {
  return invoke(prev, headSlaughterSchema, form, 'record_livestock_head_slaughter',
    async (input) => headSlaughterRpcArguments(input, await projectCurrency(input.projectId), guidedToday()));
}

export async function sellSurplus(prev: ActionState, form: FormData) {
  return invoke(prev, surplusSaleSchema, form, 'sell_livestock_surplus',
    async (input) => surplusSaleRpcArguments(input, await projectCurrency(input.projectId)));
}

export async function saveCycleSettings(prev: ActionState, form: FormData) {
  return invoke(prev, cycleSettingsSchema, form, 'set_livestock_head_cycle_settings',
    async (input) => cycleSettingsRpcArguments(input));
}

export async function saveHeadDetails(prev: ActionState, form: FormData) {
  return invoke(prev, headDetailsSchema, form, 'set_livestock_head_details',
    async (input) => headDetailsRpcArguments(input, guidedToday()));
}

export async function addHeadBreed(prev: ActionState, form: FormData) {
  return invoke(prev, headBreedSchema, form, 'add_livestock_head_breed',
    async (input) => headBreedRpcArguments(input));
}

export async function saveMarketPrice(prev: ActionState, form: FormData) {
  return invoke(prev, marketPriceSchema, form, 'set_livestock_head_market_price',
    async (input) => marketPriceRpcArguments(input, await projectCurrency(input.projectId)));
}

export async function saveHeadContact(prev: ActionState, form: FormData) {
  return invoke(prev, headContactSchema, form, 'set_livestock_head_contact_note',
    async (input) => headContactRpcArguments(input));
}
