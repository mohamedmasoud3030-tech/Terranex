-- Livestock media object access (read link + unregistered cleanup).
--
-- 20261226000000 gives the private media bucket an INSERT policy only, which
-- is enough for the database gate (it writes the storage row itself) but not
-- for the screen the operator actually uses: creating a signed link needs a
-- SELECT policy on storage.objects, and removing an upload whose registration
-- failed needs a DELETE policy. Without them a member can upload and then see
-- nothing, and every failed registration leaves an orphan in the bucket.
--
-- General documents already carry exactly these two policies. This mirrors
-- them for the media bucket rather than widening the document ones, so a
-- media object is readable only while a registered version points at it.

create policy livestock_media_object_read on storage.objects
for select to authenticated using (
  bucket_id = public.livestock_media_bucket() and exists (
    select 1 from public.general_document_versions v
    where v.storage_bucket = storage.objects.bucket_id
      and v.storage_object_name = storage.objects.name
      and public.is_active_member(v.organization_id)
  )
);

create policy livestock_media_unregistered_delete on storage.objects
for delete to authenticated using (
  bucket_id = public.livestock_media_bucket()
  and public.livestock_media_can_upload_object(name)
  and not exists (
    select 1 from public.general_document_versions v
    where v.storage_bucket = storage.objects.bucket_id
      and v.storage_object_name = storage.objects.name
  )
);
