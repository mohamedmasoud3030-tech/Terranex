-- GF-031 (round 5): the seller's phone and a free note on the head, both
-- editable with history, plus a small read view the card joins to.
begin;

alter table public.livestock_head_details
  add column seller_phone text
    check (seller_phone is null or seller_phone ~ '^[+0-9][0-9 -]{5,24}$'),
  add column note text
    check (note is null or char_length(note) <= 1000);

comment on column public.livestock_head_details.seller_phone is
  'GF-031: phone of the seller or trader the head came from. The seller name is the entry source_name.';
comment on column public.livestock_head_details.note is
  'GF-031: free note on the head (a limp, an eye, a broken horn). Changes are kept in the history.';

create or replace function public.gf031_head_details_history() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_field text;
  v_old text;
  v_new text;
begin
  if tg_op = 'INSERT' then
    foreach v_field in array array['breed_code', 'sex', 'purpose', 'age_months_estimate',
                                   'reproductive_status', 'last_birth_on', 'seller_phone', 'note'] loop
      execute format('select ($1).%I::text', v_field) into v_new using new;
      if v_new is not null then
        insert into public.livestock_head_details_history(
          organization_id, project_id, animal_id, changed_by, field, old_value, new_value
        ) values (new.organization_id, new.project_id, new.animal_id, new.updated_by, v_field, null, v_new);
      end if;
    end loop;
    return new;
  end if;
  foreach v_field in array array['breed_code', 'sex', 'purpose', 'age_months_estimate',
                                 'reproductive_status', 'last_birth_on', 'seller_phone', 'note'] loop
    execute format('select ($1).%I::text', v_field) into v_old using old;
    execute format('select ($1).%I::text', v_field) into v_new using new;
    if coalesce(v_old, '') <> coalesce(v_new, '') then
      insert into public.livestock_head_details_history(
        organization_id, project_id, animal_id, changed_by, field, old_value, new_value
      ) values (new.organization_id, new.project_id, new.animal_id, new.updated_by, v_field, v_old, v_new);
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.gf031_head_details_history() from public, anon, authenticated;

create function public.set_livestock_head_contact_note(
  p_organization_id uuid, p_project_id uuid, p_animal_id uuid,
  p_seller_phone text, p_note text, p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_phone text := nullif(trim(coalesce(p_seller_phone, '')), '');
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(v_key);
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if not exists (
    select 1 from public.livestock_animals a
     where a.id = p_animal_id and a.organization_id = p_organization_id and a.project_id = p_project_id
  ) then raise exception 'head not found'; end if;
  if v_phone is not null and v_phone !~ '^[+0-9][0-9 -]{5,24}$' then
    raise exception 'seller phone is not valid'; end if;
  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'note is too long'; end if;
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf031-details:' || p_animal_id::text, 0
  ));
  insert into public.livestock_head_details(
    animal_id, organization_id, project_id, seller_phone, note, updated_by, updated_at
  ) values (p_animal_id, p_organization_id, p_project_id, v_phone, v_note, v_actor, now())
  on conflict (animal_id) do update
    set seller_phone = excluded.seller_phone,
        note = excluded.note,
        updated_by = excluded.updated_by,
        updated_at = now();
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_HEAD_CONTACT_NOTE_SET', 'livestock_animal', p_animal_id,
          jsonb_build_object('seller_phone_set', v_phone is not null, 'note_set', v_note is not null));
  return p_animal_id;
end $$;

create view public.livestock_head_extra_read with (security_invoker=on) as
select a.id as animal_id, a.organization_id, a.project_id,
       e.source_name as seller_name,
       d.seller_phone,
       d.note,
       e.purchase_weight_kg::text as purchase_weight_kg,
       e.purchase_price_per_kg_minor_units::bigint as purchase_price_per_kg_minor_units
  from public.livestock_animals a
  left join public.livestock_head_entries e on e.animal_id = a.id
  left join public.livestock_head_details d on d.animal_id = a.id;
comment on view public.livestock_head_extra_read is
  'GF-031: seller name (entry source), seller phone, note and per-kilo purchase price for the head card.';

revoke all on public.livestock_head_extra_read from public, anon;
grant select on public.livestock_head_extra_read to authenticated;
revoke all on function public.set_livestock_head_contact_note(uuid,uuid,uuid,text,text,text) from public, anon;
grant execute on function public.set_livestock_head_contact_note(uuid,uuid,uuid,text,text,text) to authenticated;

commit;
