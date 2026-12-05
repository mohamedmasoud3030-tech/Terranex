'use server';

import { revalidatePath } from 'next/cache';
import type { ZodType } from 'zod';
import type { ActionState } from '@/features/auth/actions';
import { getProject } from '@/features/projects/queries';
import { createClient } from '@/shared/supabase/server';
import {
  amendBookingRpcArguments,
  animalExitRpcArguments,
  bookingRpcArguments,
  cancelBookingRpcArguments,
  deliverBookingRpcArguments,
  registerAnimalRpcArguments,
  slaughterRpcArguments,
} from './animals-rpc';
import {
  amendBookingSchema,
  animalExitSchema,
  bookingSchema,
  cancelBookingSchema,
  deliverBookingSchema,
  registerAnimalSchema,
  slaughterSchema,
} from './animals-schema';
import { livestockErrorMessage } from './errors';
import { guidedToday } from './guided-setup';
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
    return commandFailureState(prev, 'تأكد من الأرقام المكتوبة (السعر والعربون).');
  }
  const { error } = await (await createClient()).rpc(rpc, args);
  if (error) return commandFailureState(prev, livestockErrorMessage(error.message));
  revalidatePath(`/projects/${parsed.data.projectId}/livestock/animals`);
  revalidatePath('/');
  revalidatePath(`/projects/${parsed.data.projectId}/livestock`);
  return commandSuccessState(prev);
}

export async function registerAnimal(prev: ActionState, form: FormData) {
  return invoke(prev, registerAnimalSchema, form, 'register_livestock_animal', registerAnimalRpcArguments);
}

export async function recordSlaughter(prev: ActionState, form: FormData) {
  return invoke(prev, slaughterSchema, form, 'record_livestock_slaughter',
    (input) => slaughterRpcArguments(input, guidedToday()));
}

export async function createBooking(prev: ActionState, form: FormData) {
  return invoke(prev, bookingSchema, form, 'create_livestock_slaughter_booking', async (input) => {
    // The currency is the project's own, read here, never taken from the form.
    const project = await getProject(input.projectId);
    if (!project) throw new Error('project not found');
    return bookingRpcArguments(input, project.reporting_currency);
  });
}

export async function amendBooking(prev: ActionState, form: FormData) {
  return invoke(prev, amendBookingSchema, form, 'amend_livestock_slaughter_booking', async (input) => {
    // Same rule as creation: the currency is the project's own, never the form's.
    const project = await getProject(input.projectId);
    if (!project) throw new Error('project not found');
    return amendBookingRpcArguments(input, project.reporting_currency);
  });
}

export async function deliverBooking(prev: ActionState, form: FormData) {
  return invoke(prev, deliverBookingSchema, form, 'deliver_livestock_slaughter_booking', deliverBookingRpcArguments);
}

export async function cancelBooking(prev: ActionState, form: FormData) {
  return invoke(prev, cancelBookingSchema, form, 'cancel_livestock_slaughter_booking', cancelBookingRpcArguments);
}

export async function markAnimalsExit(prev: ActionState, form: FormData) {
  return invoke(prev, animalExitSchema, form, 'mark_livestock_animals_exit', animalExitRpcArguments);
}
