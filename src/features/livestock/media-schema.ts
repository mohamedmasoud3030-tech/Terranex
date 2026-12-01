import { z } from 'zod';

const uuid = z.string().uuid('معرّف غير صالح');

/**
 * What the browser sends back after it has uploaded the file to the private
 * bucket. The bytes never travel through the server action: a 50 MB video
 * would exceed the request body limit long before it reached the database.
 */
export const livestockCohortMediaSchema = z.object({
  organizationId: uuid,
  projectId: uuid,
  cohortId: uuid,
  title: z
    .string()
    .trim()
    .min(3, 'عنوان الصورة أو الفيديو مطلوب (3 أحرف على الأقل)')
    .max(200, 'العنوان طويل جدًا'),
  storageObjectName: z.string().trim().min(3).max(200),
  originalFilename: z.string().trim().min(1, 'اسم الملف مطلوب').max(240, 'اسم الملف طويل جدًا'),
  mimeType: z.string().trim().min(3).max(120),
  sizeBytes: z.coerce.number().int().positive('حجم الملف غير صالح'),
  sha256: z.string().regex(/^[0-9a-f]{64}$/, 'بصمة الملف غير صحيحة'),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export type LivestockCohortMediaInput = z.infer<typeof livestockCohortMediaSchema>;
