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
  convertLandingBookingSchema,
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
  /** An argument the database may not know yet: drop it and retry once instead of failing the command. */
  optionalArgument?: string,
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
  const client = await createClient();
  let { error } = await client.rpc(rpc, args);
  if (error && optionalArgument && error.message.includes(optionalArgument)) {
    // The command on this database predates the argument: record everything
    // else rather than refusing the whole entry.
    const withoutOptional = { ...args };
    delete withoutOptional[optionalArgument];
    ({ error } = await client.rpc(rpc, withoutOptional));
  }
  if (error) return commandFailureState(prev, livestockErrorMessage(error.message));
  revalidatePath(`/projects/${parsed.data.projectId}/livestock/animals`);
  revalidatePath('/');
  revalidatePath(`/projects/${parsed.data.projectId}/livestock`);
  return commandSuccessState(prev);
}

export async function registerAnimal(prev: ActionState, form: FormData) {
  // p_color arrives with 20261228000000; an older database still registers the head.
  return invoke(prev, registerAnimalSchema, form, 'register_livestock_animal', registerAnimalRpcArguments, 'p_color');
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

/**
 * A landing request becomes a real booking, then the request is marked handled.
 *
 * The booking itself is created by the same command the booking form uses, so
 * the farm's rules (promise, deposit, currency) are exactly the ones a booking
 * typed by hand obeys. Only after the booking exists is the request marked, and
 * if that second step fails the owner is told the booking exists but the
 * request is still open, rather than the screen silently claiming both worked.
 */
export async function convertLandingBooking(prev: ActionState, form: FormData) {
  const parsed = convertLandingBookingSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة');
  }
  const input = parsed.data;
  const project = await getProject(input.projectId);
  if (!project) return commandFailureState(prev, 'المشروع غير موجود.');
  let args: Record<string, unknown>;
  try {
    args = bookingRpcArguments(input, project.reporting_currency);
  } catch {
    return commandFailureState(prev, 'تأكد من الأرقام المكتوبة (السعر والعربون).');
  }
  const client = await createClient();
  const { data: bookingId, error } = await client.rpc('create_livestock_slaughter_booking', args);
  if (error) return commandFailureState(prev, livestockErrorMessage(error.message));
  const { error: markError } = await client.rpc('mark_landing_booking_converted', {
    p_organization_id: input.organizationId,
    p_project_id: input.projectId,
    p_landing_booking_id: input.landingBookingId,
    p_booking_id: bookingId,
  });
  revalidatePath(`/projects/${input.projectId}/livestock/animals`);
  revalidatePath(`/projects/${input.projectId}/livestock/bookings`);
  revalidatePath('/');
  if (markError) {
    return commandFailureState(prev,
      `الحجز اتسجل، بس ماقدرناش نعلّم طلب الموقع إنه اتحوّل (${livestockErrorMessage(markError.message)}). علّمه يدويًا أو كلّم الدعم.`);
  }
  return commandSuccessState(prev);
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
