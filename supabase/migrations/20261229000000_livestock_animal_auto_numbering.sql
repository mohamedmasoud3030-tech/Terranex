-- A farm counts heads, not tags. When the owner opens a batch of 97 heads the
-- batch should already hold 97 animals numbered 001..097 inside it, instead of
-- 97 hand entries. Numbers are the owner's own series, so a number already used
-- in the project is skipped and never overwritten; the owner can still rename
-- or add any animal afterwards.
create function public.register_livestock_animals_auto(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid,
  p_count integer, p_prefix text, p_idempotency_key text
) returns integer language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_i integer;
  v_number text;
  v_id uuid;
  v_created integer := 0;
  v_prefix text := coalesce(trim(p_prefix), '');
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if p_count is null or p_count < 1 or p_count > 500 then
    raise exception 'livestock auto numbering count must be between 1 and 500';
  end if;
  if char_length(v_prefix) > 90 then
    raise exception 'livestock auto numbering prefix is too long';
  end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);

  for v_i in 1..p_count loop
    v_number := v_prefix || lpad(v_i::text, 3, '0');
    begin
      v_id := public.identify_livestock_animal(
        p_organization_id, p_project_id, p_cohort_id, 'OTHER', v_number, 'UNKNOWN',
        null, null, now(), null, null, p_idempotency_key || '-' || v_i::text
      );
      insert into public.livestock_animal_profiles(
        animal_id, organization_id, project_id, entry_date, entry_weight_kg, recorded_by
      ) values (
        v_id, p_organization_id, p_project_id, current_date, null, v_actor
      ) on conflict (animal_id) do nothing;
      v_created := v_created + 1;
    exception
      when unique_violation then
        -- the owner already has an animal with this number: keep theirs
        continue;
      when others then
        if sqlerrm like '%already exists%' then continue; else raise; end if;
    end;
  end loop;
  return v_created;
end $$;

revoke all on function public.register_livestock_animals_auto(
  uuid, uuid, uuid, integer, text, text
) from public, anon;
grant execute on function public.register_livestock_animals_auto(
  uuid, uuid, uuid, integer, text, text
) to authenticated;
