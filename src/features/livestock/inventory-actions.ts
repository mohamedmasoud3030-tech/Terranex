'use server';

import { revalidatePath } from 'next/cache';
import type { ZodType } from 'zod';
import type { ActionState } from '@/features/auth/actions';
import { getProject } from '@/features/projects/queries';
import { createClient } from '@/shared/supabase/server';
import { livestockErrorMessage } from './errors';
import { commandFailureState, commandSuccessState } from './idempotency';
import {
  adjustmentRpcArguments,
  createItemRpcArguments,
  issueRpcArguments,
  purchaseRpcArguments,
  reorderLevelRpcArguments,
} from './inventory-rpc';
import {
  adjustmentSchema,
  createInventoryItemSchema,
  issueSchema,
  purchaseSchema,
  reorderLevelSchema,
} from './inventory-schema';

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
    return commandFailureState(prev, 'تأكد من الأرقام المكتوبة (السعر والكمية).');
  }
  const { error } = await (await createClient()).rpc(rpc, args);
  if (error) return commandFailureState(prev, livestockErrorMessage(error.message));
  const base = `/projects/${parsed.data.projectId}/livestock`;
  revalidatePath(`${base}/inventory`);
  revalidatePath(`${base}/inventory/issue`);
  revalidatePath(`${base}/animals`);
  revalidatePath(base);
  revalidatePath('/');
  return commandSuccessState(prev);
}

/** The currency is the project's own, read here, never taken from the form. */
async function projectCurrency(projectId: string): Promise<string> {
  const project = await getProject(projectId);
  if (!project) throw new Error('project not found');
  return project.reporting_currency;
}

export async function createInventoryItem(prev: ActionState, form: FormData) {
  return invoke(prev, createInventoryItemSchema, form, 'create_livestock_inventory_item', async (input) =>
    createItemRpcArguments(input, await projectCurrency(input.projectId)));
}

export async function recordPurchase(prev: ActionState, form: FormData) {
  return invoke(prev, purchaseSchema, form, 'record_livestock_inventory_purchase', async (input) =>
    purchaseRpcArguments(input, await projectCurrency(input.projectId)));
}

export async function recordIssue(prev: ActionState, form: FormData) {
  return invoke(prev, issueSchema, form, 'record_livestock_inventory_issue', issueRpcArguments);
}

export async function recordAdjustment(prev: ActionState, form: FormData) {
  return invoke(prev, adjustmentSchema, form, 'record_livestock_inventory_adjustment', adjustmentRpcArguments);
}

export async function setReorderLevel(prev: ActionState, form: FormData) {
  return invoke(prev, reorderLevelSchema, form, 'set_livestock_inventory_reorder_level', reorderLevelRpcArguments);
}
