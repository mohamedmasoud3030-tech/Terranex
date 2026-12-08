'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ActionState } from '@/features/auth/actions';
import { createClient } from '@/shared/supabase/server';
import { livestockErrorMessage } from './errors';
import { commandFailureState, commandSuccessState } from './idempotency';

const uuid = z.string().uuid('معرّف غير صالح');
const emptyToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

const penSchema = z.object({
  organizationId: uuid,
  projectId: uuid,
  name: z.string().trim().min(1, 'اكتب اسم الحظيرة').max(60, 'اسم الحظيرة طويل'),
  capacityHeads: z.preprocess(emptyToNull,
    z.string().trim().regex(/^\d{1,5}$/, 'اكتب عدد رؤوس صحيح').nullable().optional()),
  note: z.preprocess(emptyToNull, z.string().trim().max(500, 'الملاحظة طويلة').nullable().optional()),
});

/** Adds a pen, or updates the capacity and note of a pen with the same name. */
export async function createPen(prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = penSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة');
  }
  const { organizationId, projectId, name, capacityHeads, note } = parsed.data;
  const client = await createClient();
  const { error } = await client.rpc('create_livestock_pen', {
    p_organization_id: organizationId,
    p_project_id: projectId,
    p_name: name,
    p_capacity_heads: capacityHeads ? Number(capacityHeads) : null,
    p_note: note ?? null,
  });
  if (error) return commandFailureState(prev, livestockErrorMessage(error.message));
  revalidatePath(`/projects/${projectId}/livestock/animals`);
  return commandSuccessState(prev);
}

const assignSchema = z.object({
  organizationId: uuid,
  projectId: uuid,
  animalId: uuid,
  penId: z.preprocess(emptyToNull, uuid.nullable().optional()),
  since: z.preprocess(emptyToNull,
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'اختر التاريخ').nullable().optional()),
});

/** Puts a head in a pen, or takes it out of every pen when no pen is chosen. */
export async function assignPen(prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = assignSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة');
  }
  const { organizationId, projectId, animalId, penId, since } = parsed.data;
  const client = await createClient();
  const { error } = await client.rpc('assign_livestock_animal_pen', {
    p_organization_id: organizationId,
    p_project_id: projectId,
    p_animal_id: animalId,
    p_pen_id: penId ?? null,
    p_since: since ?? null,
  });
  if (error) return commandFailureState(prev, livestockErrorMessage(error.message));
  revalidatePath(`/projects/${projectId}/livestock/animals`);
  return commandSuccessState(prev);
}
