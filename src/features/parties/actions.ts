'use server';

import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/features/auth/actions';
import { commandFailureState, commandSuccessState } from '@/shared/idempotency';
import { createClient } from '@/shared/supabase/server';
import { partyCreateSchema, partyUpdateSchema } from './schema';
import { normalizePartyRoles } from './roles';

/**
 * Party master data commands. Both writes go through the security-definer RPCs
 * in 20261204010000_party_roles_and_directory.sql: the browser has no write
 * policy on parties or party_roles, and the database — not this file — owns the
 * name/type/role validation and the audit event.
 */

function domainError(prev: ActionState, message: string | undefined, fallback: string): ActionState {
  const text = message ?? '';
  if (text.includes('idempotency key payload mismatch')) return commandFailureState(prev, 'مفتاح العملية استُخدم لبيانات مختلفة. حدّث الصفحة وأعد المحاولة.');
  if (text.includes('invalid idempotency key')) return commandFailureState(prev, 'مفتاح العملية غير صالح. حدّث الصفحة وأعد المحاولة.');
  if (text.includes('invalid party name')) return commandFailureState(prev, 'اسم الطرف يجب أن يكون بين حرفين و160 حرفًا.');
  if (text.includes('invalid party type')) return commandFailureState(prev, 'نوع الطرف غير صالح.');
  if (text.includes('party roles required')) return commandFailureState(prev, 'اختر دورًا واحدًا على الأقل.');
  if (text.includes('invalid party role')) return commandFailureState(prev, 'أحد الأدوار المختارة غير معروف.');
  if (text.includes('party not found')) return commandFailureState(prev, 'هذا الطرف غير موجود في هذه المنظمة.');
  if (text.includes('forbidden')) return commandFailureState(prev, 'لا تملك صلاحية تعديل أطراف هذه المنظمة.');
  if (text.includes('authentication required')) return commandFailureState(prev, 'انتهت جلسة الدخول. سجّل الدخول ثم أعد المحاولة.');
  if (text.includes('duplicate key')) return commandFailureState(prev, 'يوجد طرف بنفس البيانات مسجل بالفعل.');
  return commandFailureState(prev, fallback);
}

function refresh(partyId?: string) {
  revalidatePath('/parties');
  if (partyId) revalidatePath(`/parties/${partyId}`);
}

export async function createPartyWithRoles(prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = partyCreateSchema.safeParse({
    organizationId: form.get('organizationId'),
    legalName: form.get('legalName'),
    partyType: form.get('partyType'),
    roles: normalizePartyRoles(form.getAll('roles').map(String)),
    idempotencyKey: form.get('idempotencyKey'),
  });
  if (!parsed.success) {
    return commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة');
  }
  const value = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc('create_party_with_roles', {
    p_organization_id: value.organizationId,
    p_legal_name: value.legalName,
    p_party_type: value.partyType,
    p_roles: value.roles,
    p_idempotency_key: value.idempotencyKey,
  });
  if (error) return domainError(prev, error.message, 'تعذر حفظ الطرف.');
  refresh();
  return commandSuccessState(prev);
}

export async function updatePartyDetails(prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = partyUpdateSchema.safeParse({
    organizationId: form.get('organizationId'),
    partyId: form.get('partyId'),
    legalName: form.get('legalName'),
    partyType: form.get('partyType'),
    roles: normalizePartyRoles(form.getAll('roles').map(String)),
  });
  if (!parsed.success) {
    return commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة');
  }
  const value = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc('update_party', {
    p_organization_id: value.organizationId,
    p_party_id: value.partyId,
    p_legal_name: value.legalName,
    p_party_type: value.partyType,
    p_roles: value.roles,
  });
  if (error) return domainError(prev, error.message, 'تعذر حفظ تعديلات الطرف.');
  refresh(value.partyId);
  return commandSuccessState(prev);
}
