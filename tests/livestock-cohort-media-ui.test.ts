import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  LIVESTOCK_MEDIA_BUCKET,
  LIVESTOCK_MEDIA_MAX_BYTES,
  LIVESTOCK_MEDIA_MIME_TYPES,
  formatMediaSize,
  isImageMedia,
  livestockMediaFileProblem,
  livestockMediaObjectName,
  livestockMediaTypeLabel,
} from '@/features/livestock/media';

const migration = readFileSync(
  'supabase/migrations/20261128010000_livestock_cohort_media.sql',
  'utf8',
);
const access = readFileSync(
  'supabase/migrations/20261128020000_livestock_cohort_media_object_access.sql',
  'utf8',
);
const gate = readFileSync('supabase/tests/74_livestock_cohort_media.sql', 'utf8');
const action = readFileSync('src/features/livestock/media-actions.ts', 'utf8');
const form = readFileSync(
  'src/app/(app)/projects/[projectId]/livestock/media-forms.tsx',
  'utf8',
);
const page = readFileSync('src/app/(app)/projects/[projectId]/livestock/page.tsx', 'utf8');

describe('livestock media screen', () => {
  it('states exactly the envelope the database enforces', () => {
    expect(migration).toContain(`select '${LIVESTOCK_MEDIA_BUCKET}'::text`);
    expect(migration).toContain(`select ${LIVESTOCK_MEDIA_MAX_BYTES}::bigint`);
    for (const mime of LIVESTOCK_MEDIA_MIME_TYPES) {
      expect(migration, `migration does not allow ${mime}`).toContain(`'${mime}'`);
    }
  });

  it('names what is allowed before anything is uploaded', () => {
    expect(livestockMediaFileProblem({ type: 'application/pdf', size: 1024 })).toContain('JPG');
    expect(livestockMediaFileProblem({ type: 'video/mp4', size: 2048 })).toBeNull();
    expect(livestockMediaFileProblem({ type: 'image/jpeg', size: 0 })).not.toBeNull();
    expect(
      livestockMediaFileProblem({ type: 'video/mp4', size: LIVESTOCK_MEDIA_MAX_BYTES + 1 }),
    ).toContain('50');
  });

  it('builds the only object path the bucket policy accepts', () => {
    expect(livestockMediaObjectName('org-1', 'object-1')).toBe('org-1/object-1');
    expect(migration).toContain("split_part(p_name,'/',2) ~ '^[0-9a-f-]{36}$'");
  });

  it('reads sizes and types in Arabic rather than raw bytes or MIME strings', () => {
    expect(formatMediaSize('2048')).toBe('2 كيلوبايت');
    expect(formatMediaSize(3 * 1024 * 1024)).toBe('3.0 ميجابايت');
    expect(formatMediaSize(0)).toBe('حجم غير معروف');
    expect(livestockMediaTypeLabel('video/mp4')).toBe('فيديو MP4');
    expect(isImageMedia('image/webp')).toBe(true);
    expect(isImageMedia('video/mp4')).toBe(false);
  });

  it('registers through the one command and never writes money or quantity', () => {
    expect(action).toContain("'register_livestock_cohort_media'");
    for (const argument of [
      'p_organization_id',
      'p_project_id',
      'p_cohort_id',
      'p_title',
      'p_storage_object_name',
      'p_original_filename',
      'p_mime_type',
      'p_size_bytes',
      'p_sha256',
      'p_idempotency_key',
    ]) {
      expect(action, `action does not pass ${argument}`).toContain(argument);
    }
    expect(action).not.toMatch(/journal_batches|journal_lines|livestock_quantity_events/);
    expect(action).not.toMatch(/valuation|cost_attribution/i);
  });

  it('uploads the bytes straight to the private bucket, not through the server action', () => {
    expect(form).toContain('createClient().storage.from(LIVESTOCK_MEDIA_BUCKET)');
    expect(form).toContain('crypto.subtle.digest');
    expect(form).toContain('await bucket.remove([objectName])');
    // The bytes never go through a server action: no action state, no FormData.
    expect(form).toContain('registerLivestockCohortMedia({');
    expect(form).not.toContain('useActionState');
  });

  it('gives members a read link and removes an upload that was never registered', () => {
    expect(access).toContain('create policy livestock_media_object_read on storage.objects');
    expect(access).toContain('create policy livestock_media_unregistered_delete on storage.objects');
    expect(access).toContain('public.is_active_member(v.organization_id)');
    expect(access).toContain('public.livestock_media_can_upload_object(name)');
    expect(gate).toContain('LCM_FAIL media object access policies missing');
    expect(gate).toContain('LCM_FAIL another tenant can read the media object');
  });

  it('renders the section on the livestock page with a reachable tab', () => {
    expect(page).toContain('id="media"');
    expect(page).toContain("{ href: '#media', label: 'الصور والفيديو' }");
    expect(page).toContain('getLivestockCohortMedia');
    expect(page).toContain('<CohortMedia media={media} />');
  });
});
