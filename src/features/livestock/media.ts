/**
 * One place the app names the livestock media envelope.
 *
 * The bucket, its MIME list and its ceiling are enforced by the database
 * (`public.livestock_media_bucket()`, `livestock_media_mime_types()`,
 * `livestock_media_max_bytes()`), not by this file. These constants only have
 * to agree with it so the operator reads the same limit the database applies;
 * `tests/livestock-cohort-media-ui.test.ts` fails when the two drift apart.
 */
export const LIVESTOCK_MEDIA_BUCKET = 'livestock-media';

export const LIVESTOCK_MEDIA_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/quicktime',
  'video/webm',
] as const;

export const LIVESTOCK_MEDIA_MAX_BYTES = 52428800;

export const LIVESTOCK_MEDIA_ACCEPT = LIVESTOCK_MEDIA_MIME_TYPES.join(',');

export type LivestockMediaMime = (typeof LIVESTOCK_MEDIA_MIME_TYPES)[number];

const MEDIA_TYPE_LABEL: Record<LivestockMediaMime, string> = {
  'image/jpeg': 'صورة JPG',
  'image/png': 'صورة PNG',
  'image/webp': 'صورة WebP',
  'video/mp4': 'فيديو MP4',
  'video/quicktime': 'فيديو MOV',
  'video/webm': 'فيديو WebM',
};

export function isLivestockMediaMime(value: string): value is LivestockMediaMime {
  return (LIVESTOCK_MEDIA_MIME_TYPES as readonly string[]).includes(value);
}

export function livestockMediaTypeLabel(value: string): string {
  return isLivestockMediaMime(value) ? MEDIA_TYPE_LABEL[value] : 'ملف مرفق';
}

export function isImageMedia(value: string): boolean {
  return value.startsWith('image/');
}

/** Arabic unit and one decimal: "12.4 ميجابايت" — never a raw byte count. */
export function formatMediaSize(bytes: number | string): string {
  const size = typeof bytes === 'string' ? Number(bytes) : bytes;
  if (!Number.isFinite(size) || size <= 0) return 'حجم غير معروف';
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} كيلوبايت`;
  return `${(size / (1024 * 1024)).toFixed(1)} ميجابايت`;
}

/**
 * The one file check the browser and the server both run. The database checks
 * the storage object again when it registers the file, so this decides the
 * message the operator reads, not the security boundary.
 */
export function livestockMediaFileProblem(file: { type: string; size: number }): string | null {
  if (!isLivestockMediaMime(file.type)) {
    return 'الملفات المسموحة: صور JPG أو PNG أو WebP، أو فيديو MP4 أو MOV أو WebM.';
  }
  if (file.size <= 0) return 'الملف فارغ. اختر ملفًا فعليًا.';
  if (file.size > LIVESTOCK_MEDIA_MAX_BYTES) {
    return 'أقصى حجم للملف 50 ميجابايت. اختر ملفًا أصغر.';
  }
  return null;
}

/** `<organization>/<uuid>` — the only object path the bucket policy accepts. */
export function livestockMediaObjectName(organizationId: string, objectId: string): string {
  return `${organizationId}/${objectId}`;
}
