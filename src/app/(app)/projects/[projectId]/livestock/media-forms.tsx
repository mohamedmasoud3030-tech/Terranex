'use client';

import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/shared/supabase/browser';
import { commandIdempotencyKey } from '@/shared/idempotency';
import { registerLivestockCohortMedia } from '@/features/livestock/media-actions';
import {
  LIVESTOCK_MEDIA_ACCEPT,
  LIVESTOCK_MEDIA_BUCKET,
  livestockMediaFileProblem,
  livestockMediaObjectName,
} from '@/features/livestock/media';

type CohortOption = Readonly<{ id: string; reference: string }>;

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function LivestockMediaForm({
  organizationId,
  projectId,
  cohorts,
  commandNonce,
}: Readonly<{
  organizationId: string;
  projectId: string;
  cohorts: readonly CohortOption[];
  commandNonce: string;
}>) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [cohortId, setCohortId] = useState(cohorts[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(0);

  const idempotencyKey = useMemo(
    () => commandIdempotencyKey('ls-media', commandNonce, saved),
    [commandNonce, saved],
  );

  if (cohorts.length === 0) {
    return <p className="muted">لا توجد دفعة مسجلة بعد. سجّل دفعة أولًا ثم ارفع صورها وفيديوهاتها.</p>;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!cohortId) {
      setError('اختر الدفعة.');
      return;
    }
    if (title.trim().length < 3) {
      setError('عنوان الصورة أو الفيديو مطلوب (3 أحرف على الأقل).');
      return;
    }
    if (!file) {
      setError('اختر صورة أو فيديو.');
      return;
    }
    const problem = livestockMediaFileProblem(file);
    if (problem) {
      setError(problem);
      return;
    }

    setPending(true);
    setError(null);
    const objectName = livestockMediaObjectName(organizationId, crypto.randomUUID());
    const bucket = createClient().storage.from(LIVESTOCK_MEDIA_BUCKET);
    try {
      const checksum = await sha256Hex(await file.arrayBuffer());
      const uploaded = await bucket.upload(objectName, file, {
        contentType: file.type,
        upsert: false,
      });
      if (uploaded.error) {
        setError('تعذر رفع الملف. تحقق من الاتصال ثم أعد المحاولة.');
        return;
      }
      const result = await registerLivestockCohortMedia({
        organizationId,
        projectId,
        cohortId,
        title: title.trim(),
        storageObjectName: objectName,
        originalFilename: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        sha256: checksum,
        idempotencyKey,
      });
      if (!result.ok) {
        // The object is registered or it is not evidence: never leave an
        // orphan in the private bucket.
        await bucket.remove([objectName]);
        setError(result.error);
        return;
      }
      setSaved((count) => count + 1);
      setTitle('');
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="form-grid">
      <label>
        <span>الدفعة</span>
        <select
          name="cohortId"
          value={cohortId}
          onChange={(event) => setCohortId(event.target.value)}
        >
          {cohorts.map((cohort) => (
            <option key={cohort.id} value={cohort.id}>{cohort.reference}</option>
          ))}
        </select>
      </label>
      <label>
        <span>عنوان الصورة أو الفيديو</span>
        <input
          name="title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          placeholder="مثال: صور الدفعة بعد الشراء"
        />
      </label>
      <label>
        <span>الملف</span>
        <input
          ref={fileInput}
          name="file"
          type="file"
          accept={LIVESTOCK_MEDIA_ACCEPT}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </label>
      <p className="muted full">
        صور JPG أو PNG أو WebP، أو فيديو MP4 أو MOV أو WebM، بحد أقصى 50 ميجابايت. الملف يُحفظ في
        تخزين خاص ولا يمكن تعديله بعد الرفع، والرابط يفتح لمدة 5 دقائق. الصورة دليل على الدفعة،
        وليست قيدًا ماليًا ولا تغييرًا في العدد.
      </p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div>
        <button type="submit" disabled={pending}>
          {pending ? 'جارٍ الرفع…' : 'رفع الصورة أو الفيديو'}
        </button>
      </div>
    </form>
  );
}
