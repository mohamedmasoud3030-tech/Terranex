-- The owner describes each head by its colour ("أبيض في أسود"). Colour is a
-- nullable description on the animal's entry record: it changes no weight, no
-- headcount and no booking promise, and every existing row stays exactly as it
-- is. Nothing is backfilled and nothing is dropped.
--
-- Every step is guarded on the livestock tables being present, the way the rest
-- of the livestock chain is: the forward-upgrade suites replay this directory
-- without the earlier livestock stages, and a database without them keeps
-- working untouched.

do $animal_color$
begin
  if to_regclass('public.livestock_animal_profiles') is null
     or to_regclass('public.livestock_animals') is null then
    raise notice 'livestock animal tables absent: the colour column and its command argument are not added';
    return;
  end if;

  execute $ddl$
    alter table public.livestock_animal_profiles
      add column if not exists color text
      check (color is null or char_length(trim(color)) between 2 and 40)
  $ddl$;

  if to_regclass('public.livestock_animal_register_read') is null then
    raise notice 'livestock animal register absent: no read model carries the colour';
    return;
  end if;

  -- The register read models carry the colour to the screen. It is appended last
  -- so every view keeps the columns it already had.
  create or replace view public.livestock_animal_register_read with (security_invoker=on) as
  select
    a.id as animal_id, a.organization_id, a.project_id,
    a.identification_cohort_id as cohort_id, c.cohort_reference,
    h.species, a.identifier_value as owner_number, a.identifier_normalized, a.sex,
    p.entry_date, p.entry_weight_kg::text as entry_weight_kg,
    coalesce(x.exit_type, 'ACTIVE') as status,
    x.exit_on, x.slaughter_event_id, p.color
  from public.livestock_animals a
  join public.livestock_cohorts c
    on (c.id, c.organization_id, c.project_id) = (a.identification_cohort_id, a.organization_id, a.project_id)
  join public.livestock_herds h
    on (h.id, h.organization_id, h.project_id) = (c.herd_id, c.organization_id, c.project_id)
  left join public.livestock_animal_profiles p on p.animal_id = a.id
  left join public.livestock_animal_exits x on x.animal_id = a.id
  where a.identifier_type = 'OTHER';

  if to_regclass('public.livestock_animal_search_read') is not null
     and to_regclass('public.livestock_under_treatment_read') is not null
     and to_regclass('public.livestock_head_readiness_read') is not null then
    create or replace view public.livestock_animal_search_read with (security_invoker=on) as
    select r.animal_id, r.organization_id, r.project_id, r.cohort_id, r.cohort_reference, r.species,
           r.owner_number, r.identifier_normalized, r.sex, r.entry_date, r.entry_weight_kg, r.status,
           r.exit_on, r.slaughter_event_id,
           w.withdrawal_ends_at,
           (w.animal_id is not null) as under_treatment,
           hr.readiness,
           r.color
    from public.livestock_animal_register_read r
    left join public.livestock_under_treatment_read w
      on (w.organization_id, w.project_id, w.animal_id) = (r.organization_id, r.project_id, r.animal_id)
    left join public.livestock_head_readiness_read hr
      on (hr.organization_id, hr.project_id, hr.animal_id) = (r.organization_id, r.project_id, r.animal_id);

    revoke all on public.livestock_animal_search_read from public, anon;
    grant select on public.livestock_animal_search_read to authenticated;
  else
    raise notice 'animal search read model absent or older: colour stays on the register view only';
  end if;
end
$animal_color$;

-- One new optional argument on the register command. The parameter list keeps
-- its existing order, so every caller that passes nine arguments still works.
do $animal_color_command$
begin
  if to_regclass('public.livestock_animal_profiles') is null then
    return;
  end if;

  execute $ddl$drop function if exists public.register_livestock_animal(
    uuid, uuid, uuid, text, text, date, numeric, text, text
  )$ddl$;

  execute $ddl$
create function public.register_livestock_animal(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid,
  p_owner_number text, p_sex text, p_entry_date date, p_entry_weight_kg numeric,
  p_notes text, p_idempotency_key text, p_color text default null
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $fn$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
  v_sex text := coalesce(nullif(upper(trim(coalesce(p_sex, ''))), ''), 'UNKNOWN');
  v_color text := nullif(trim(coalesce(p_color, '')), '');
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if p_entry_date is null then raise exception 'livestock animal entry date required'; end if;
  if p_entry_weight_kg is not null and p_entry_weight_kg <= 0 then
    raise exception 'livestock animal entry weight must be positive';
  end if;
  if v_color is not null and char_length(v_color) not between 2 and 40 then
    raise exception 'livestock animal colour must be between 2 and 40 characters';
  end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);

  -- Identification is idempotent on its own key; a replay finds the profile.
  v_id := public.identify_livestock_animal(
    p_organization_id, p_project_id, p_cohort_id, 'OTHER', p_owner_number, v_sex,
    null, null, (p_entry_date::timestamp at time zone 'UTC'), null, nullif(trim(p_notes), ''),
    p_idempotency_key
  );
  insert into public.livestock_animal_profiles(
    animal_id, organization_id, project_id, entry_date, entry_weight_kg, color, recorded_by
  ) values (
    v_id, p_organization_id, p_project_id, p_entry_date, p_entry_weight_kg, v_color, v_actor
  ) on conflict (animal_id) do nothing;
  return v_id;
end $fn$;
  $ddl$;

  execute $ddl$revoke all on function public.register_livestock_animal(
    uuid, uuid, uuid, text, text, date, numeric, text, text, text
  ) from public, anon$ddl$;
  execute $ddl$grant execute on function public.register_livestock_animal(
    uuid, uuid, uuid, text, text, date, numeric, text, text, text
  ) to authenticated$ddl$;
end
$animal_color_command$;
