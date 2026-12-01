'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/shared/supabase/server';
import { isLivestockMediaMime, LIVESTOCK_MEDIA_MAX_BYTES } from './media';
import { livestockCohortMediaSchema, type LivestockCohortMediaInput } from './media-schema';

export type LivestockMediaResult = { ok: true } | { ok: false; error: string };

function mediaErrorMessage(message: string): string {
  const text = message ?? '';
  if (text.includes('idempotency key payload mismatch')) {
    return 'مفتاح العملية استُخدم لبيانات مختلفة. حدّث الصفحة وأعد المحاولة.';
  }
  if (text.includes('authentication required')) return 'انتهت جلسة الدخول. سجّل الدخول ثم أعد المحاولة.';
  if (text.includes('forbidden')) return 'لا تملك صلاحية تنفيذ هذا الإجراء على هذه المنظمة.';
  if (text.includes('livestock cohort not found')) return 'الدفعة غير موجودة في هذا المشروع.';
  if (text.includes('unsupported media file type')) return 'نوع الملف غير مدعوم.';
  if (text.includes('media file size is invalid')) return 'حجم الملف غير صالح.';
  if (text.includes('invalid media checksum')) return 'بصمة الملف غير صحيحة.';
  if (text.includes('invalid media storage path')) return 'مسار الملف غير صالح. أعد رفع الملف.';
  if (text.includes('media storage object not found')) {
    return 'لم يثبت اكتمال رفع الملف. أعد الرفع ثم حاول مجددًا.';
  }
  if (text.includes('media object does not match the declared file')) {
    return 'بيانات الملف لا تطابق الملف المرفوع. أعد الرفع.';
  }
  return 'تعذر حفظ الصورة أو الفيديو. أعد المحاولة.';
}

/**
 * Registers an already-uploaded object against one livestock cohort.
 *
 * The browser uploads the bytes straight into the private bucket, so this
 * action only carries metadata. The database still validates the storage
 * object itself (size and MIME type read from `storage.objects`), so a lying
 * client cannot register a file the bucket would not accept.
 */
export async function registerLivestockCohortMedia(
  input: LivestockCohortMediaInput,
): Promise<LivestockMediaResult> {
  const parsed = livestockCohortMediaSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة' };
  }
  const value = parsed.data;
  if (!isLivestockMediaMime(value.mimeType)) {
    return { ok: false, error: 'نوع الملف غير مدعوم.' };
  }
  if (value.sizeBytes > LIVESTOCK_MEDIA_MAX_BYTES) {
    return { ok: false, error: 'حجم الملف أكبر من الحد المسموح.' };
  }

  const { error } = await (await createClient()).rpc('register_livestock_cohort_media', {
    p_organization_id: value.organizationId,
    p_project_id: value.projectId,
    p_cohort_id: value.cohortId,
    p_title: value.title,
    p_storage_object_name: value.storageObjectName,
    p_original_filename: value.originalFilename,
    p_mime_type: value.mimeType,
    p_size_bytes: value.sizeBytes,
    p_sha256: value.sha256,
    p_idempotency_key: value.idempotencyKey,
  });
  if (error) return { ok: false, error: mediaErrorMessage(error.message) };

  revalidatePath(`/projects/${value.projectId}/livestock`);
  return { ok: true };
}
