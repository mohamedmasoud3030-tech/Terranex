import { createClient } from '@/shared/supabase/server';
import { throwOperatorQuery } from '@/shared/supabase/errors';
import { LIVESTOCK_MEDIA_BUCKET } from './media';

export type LivestockCohortMediaRead = {
  id: string;
  organization_id: string;
  project_id: string;
  cohort_id: string;
  cohort_reference: string;
  document_id: string;
  title: string;
  version_number: number;
  storage_object_name: string;
  original_filename: string;
  mime_type: string;
  size_bytes: string;
  uploaded_at: string;
  view_url: string | null;
};

const MEDIA_COLUMNS =
  'id,organization_id,project_id,cohort_id,cohort_reference,document_id,title,version_number,storage_object_name,original_filename,mime_type,size_bytes,uploaded_at';

/** Photos and video attached to the project's batches, newest first, with 5-minute links. */
export async function getLivestockCohortMedia(
  projectId: string,
): Promise<LivestockCohortMediaRead[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('livestock_cohort_media_read')
    .select(MEDIA_COLUMNS)
    .eq('project_id', projectId)
    .order('uploaded_at', { ascending: false });
  if (error) throwOperatorQuery(error);
  const rows = (data ?? []) as unknown as Omit<LivestockCohortMediaRead, 'view_url'>[];
  if (rows.length === 0) return [];
  const { data: signed, error: signError } = await supabase.storage
    .from(LIVESTOCK_MEDIA_BUCKET)
    .createSignedUrls(rows.map((row) => row.storage_object_name), 300);
  if (signError) throwOperatorQuery(signError);
  return rows.map((row, index) => ({
    ...row,
    view_url: signed?.[index]?.signedUrl ?? null,
  }));
}
