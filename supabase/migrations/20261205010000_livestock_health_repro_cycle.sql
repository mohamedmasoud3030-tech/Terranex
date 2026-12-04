-- GF-027 — Livestock health & reproduction cycle.
--
-- Two bounded operational additions on top of GF-023:
--   1. An upcoming-due register (vaccination / booster / dry-off) whose
--      closures are their own append-only facts. Nothing is inferred from a
--      protocol: a due date is only ever the date an operator recorded.
--   2. A reproduction cycle that recognises HEAT and lets an actual birth
--      place its live births in a dedicated BORN Cohort instead of silently
--      adding them to the dam's Cohort.
--
-- Deliberately absent: medicine or feed inventory, purchase/cost posting, sale
-- blocks, automatic withdrawal or dry-period arithmetic, and any second
-- quantity ledger. The only authoritative birth quantity remains the GF-022
-- BIRTH command, called inside the same transaction.

-- ---------------------------------------------------------------------------
-- 1. A BORN Cohort may open with zero headcount when its quantity arrives as a
--    GF-022 BIRTH event. Splits and merges keep their explicit zero rule, and
--    every other origin still requires a positive opening headcount.
-- ---------------------------------------------------------------------------
alter table public.livestock_cohorts
  drop constraint livestock_cohorts_opening_headcount_check;
alter table public.livestock_cohorts
  add constraint livestock_cohorts_opening_headcount_check
  check (
    case
      when origin_type in ('SPLIT_FROM_COHORT', 'MERGED_FROM_COHORTS')
        then opening_headcount = 0
      when origin_type = 'BORN'
        then opening_headcount >= 0
      else opening_headcount > 0
    end
  );

-- ---------------------------------------------------------------------------
-- 2. Upcoming-due register and its append-only closures.
-- ---------------------------------------------------------------------------
create table public.livestock_health_due_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  cohort_id uuid not null,
  animal_id uuid,
  due_kind text not null check (due_kind in ('VACCINATION', 'BOOSTER', 'DRY_OFF')),
  due_on date not null,
  medicine_product_id uuid,
  source_health_event_id uuid,
  basis_reference text
    check (basis_reference is null or char_length(trim(basis_reference)) between 2 and 200),
  notes text check (notes is null or char_length(trim(notes)) between 3 and 2000),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),

  unique (id, organization_id, project_id),
  unique (organization_id, idempotency_key),

  -- A vaccination or booster due item names the product that will be given;
  -- a dry-off item is a management action and must not pretend to be a dose.
  constraint livestock_due_item_product_scope check (
    (due_kind in ('VACCINATION', 'BOOSTER') and medicine_product_id is not null)
    or (due_kind = 'DRY_OFF' and medicine_product_id is null and source_health_event_id is null)
  ),

  foreign key (cohort_id, organization_id, project_id)
    references public.livestock_cohorts(id, organization_id, project_id) on delete restrict,
  foreign key (animal_id, organization_id, project_id)
    references public.livestock_animals(id, organization_id, project_id) on delete restrict,
  foreign key (medicine_product_id, organization_id, project_id)
    references public.livestock_medicine_products(id, organization_id, project_id) on delete restrict,
  foreign key (source_health_event_id, organization_id, project_id)
    references public.livestock_health_events(id, organization_id, project_id) on delete restrict
);
create index livestock_health_due_items_cohort_idx
  on public.livestock_health_due_items(cohort_id, due_on);
create index livestock_health_due_items_project_idx
  on public.livestock_health_due_items(project_id, due_on);

create table public.livestock_health_due_closures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  due_item_id uuid not null,
  closure_kind text not null check (closure_kind in ('COMPLETED', 'CANCELED')),
  closed_on date not null,
  closed_by_name text not null check (char_length(trim(closed_by_name)) between 2 and 160),
  health_event_id uuid,
  evidence_reference text
    check (evidence_reference is null or char_length(trim(evidence_reference)) between 2 and 200),
  notes text check (notes is null or char_length(trim(notes)) between 3 and 2000),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),

  unique (id, organization_id, project_id),
  unique (organization_id, idempotency_key),
  -- A due item is closed exactly once: done, or explicitly canceled.
  unique (due_item_id),

  constraint livestock_due_closure_event_scope check (
    (closure_kind = 'COMPLETED') or (closure_kind = 'CANCELED' and health_event_id is null)
  ),

  foreign key (due_item_id, organization_id, project_id)
    references public.livestock_health_due_items(id, organization_id, project_id) on delete restrict,
  foreign key (health_event_id, organization_id, project_id)
    references public.livestock_health_events(id, organization_id, project_id) on delete restrict
);
create index livestock_health_due_closures_project_idx
  on public.livestock_health_due_closures(project_id, closed_on);

-- ---------------------------------------------------------------------------
-- 3. Invariant guards for the due register.
-- ---------------------------------------------------------------------------
create function public.gf027_validate_due_item() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_product record; v_source record;
begin
  perform public.gf023_validate_operational_target(
    new.organization_id, new.project_id, new.cohort_id,
    new.animal_id, new.recorded_at, false
  );

  if new.due_kind in ('VACCINATION', 'BOOSTER') then
    select * into v_product from public.livestock_medicine_products
     where id = new.medicine_product_id
       and organization_id = new.organization_id
       and project_id = new.project_id;
    if not found then raise exception 'livestock medicine product not found'; end if;
    if v_product.product_kind <> 'VACCINE' then
      raise exception 'a vaccination or booster due item requires a vaccine product';
    end if;
    if new.source_health_event_id is not null then
      select * into v_source from public.livestock_health_events
       where id = new.source_health_event_id
         and organization_id = new.organization_id
         and project_id = new.project_id;
      if not found
         or v_source.event_type <> 'VACCINATION'
         or v_source.cohort_id <> new.cohort_id
         or (new.animal_id is not null and v_source.animal_id is distinct from new.animal_id) then
        raise exception 'a due item source must be a vaccination of the same Cohort';
      end if;
    end if;
  end if;
  return new;
end $$;

create function public.gf027_validate_due_closure() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_item record; v_event record;
begin
  select * into v_item from public.livestock_health_due_items
   where id = new.due_item_id
     and organization_id = new.organization_id
     and project_id = new.project_id;
  if not found then raise exception 'livestock due item not found'; end if;

  if new.closed_on > current_date then
    raise exception 'a due closure date cannot be in the future';
  end if;

  if new.closure_kind = 'COMPLETED' and v_item.due_kind in ('VACCINATION', 'BOOSTER') then
    if new.health_event_id is null then
      raise exception 'completing a vaccination due item requires the vaccination event';
    end if;
    select * into v_event from public.livestock_health_events
     where id = new.health_event_id
       and organization_id = new.organization_id
       and project_id = new.project_id;
    if not found
       or v_event.event_type <> 'VACCINATION'
       or v_event.cohort_id <> v_item.cohort_id
       or (v_item.animal_id is not null and v_event.animal_id is distinct from v_item.animal_id) then
      raise exception 'a due closure must link a vaccination of the same Cohort';
    end if;
  end if;
  return new;
end $$;

create trigger livestock_health_due_items_validate
  before insert on public.livestock_health_due_items
  for each row execute function public.gf027_validate_due_item();
create trigger livestock_health_due_closures_validate
  before insert on public.livestock_health_due_closures
  for each row execute function public.gf027_validate_due_closure();

do $$
declare t text;
begin
  foreach t in array array['livestock_health_due_items', 'livestock_health_due_closures'] loop
    execute format('create trigger %I before insert on public.%I for each row execute function public.gf020_sector_guard()', t || '_sector_guard', t);
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.gf021_immutable()', t || '_no_change', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Reproduction: HEAT and a BORN offspring Cohort.
-- ---------------------------------------------------------------------------
alter table public.livestock_reproduction_events
  add column offspring_cohort_id uuid,
  add column offspring_birth_event_id uuid;

do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.livestock_reproduction_events'::regclass
     and contype = 'c'
     and pg_get_constraintdef(oid) like '%BREEDING_SERVICE%';
  if c is not null then
    execute format('alter table public.livestock_reproduction_events drop constraint %I', c);
  end if;
end $$;

alter table public.livestock_reproduction_events
  add constraint livestock_reproduction_events_event_type_check
  check (event_type in ('HEAT', 'BREEDING_SERVICE', 'PREGNANCY_CHECK', 'BIRTH_OUTCOME', 'WEANING'));

alter table public.livestock_reproduction_events
  add constraint livestock_reproduction_offspring_shape check (
    (offspring_cohort_id is null and offspring_birth_event_id is null)
    or (event_type = 'BIRTH_OUTCOME'
        and offspring_cohort_id is not null
        and offspring_birth_event_id is not null)
  ),
  add constraint livestock_reproduction_offspring_cohort_fkey
    foreign key (offspring_cohort_id, organization_id, project_id)
    references public.livestock_cohorts(id, organization_id, project_id) on delete restrict,
  add constraint livestock_reproduction_offspring_birth_fkey
    foreign key (offspring_birth_event_id, organization_id, project_id, offspring_cohort_id)
    references public.livestock_quantity_events(id, organization_id, project_id, cohort_id) on delete restrict,
  add constraint livestock_reproduction_offspring_birth_unique unique (offspring_birth_event_id);

create or replace function public.gf023_validate_reproduction_event() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_birth record; v_parent record; v_offspring record;
begin
  perform public.gf023_validate_operational_target(
    new.organization_id, new.project_id, new.cohort_id,
    new.subject_animal_id, new.effective_at,
    new.event_type = 'BIRTH_OUTCOME'
  );
  if new.subject_animal_id is not null and new.subject_count <> 1 then
    raise exception 'individual reproduction event subject count must equal one';
  end if;
  if new.event_type <> 'BIRTH_OUTCOME'
     and new.subject_count > public.livestock_cohort_quantity_as_of(new.cohort_id, new.effective_at) then
    raise exception 'reproduction subject count exceeds Cohort quantity at the effective time';
  end if;
  if new.expected_birth_date is not null
     and new.expected_birth_date < (new.effective_at at time zone 'UTC')::date then
    raise exception 'expected birth date cannot precede the reproduction event';
  end if;

  if new.event_type = 'HEAT' then
    if new.service_method is not null or new.pregnancy_status is not null
       or new.expected_birth_date is not null or new.observed_live_birth_count is not null
       or new.stillbirth_count is not null or new.birth_quantity_effect is not null
       or new.birth_quantity_event_id is not null or new.weaned_count is not null
       or new.dam_animal_id is not null or new.sire_animal_id is not null
       or new.offspring_cohort_id is not null or new.offspring_birth_event_id is not null then
      raise exception 'invalid heat observation fields';
    end if;
  elsif new.event_type = 'BREEDING_SERVICE' then
    if new.service_method is null then raise exception 'breeding service method is required'; end if;
    if new.pregnancy_status is not null or new.observed_live_birth_count is not null
       or new.stillbirth_count is not null or new.birth_quantity_effect is not null
       or new.birth_quantity_event_id is not null or new.weaned_count is not null
       or new.dam_animal_id is not null or new.sire_animal_id is not null
       or new.offspring_cohort_id is not null or new.offspring_birth_event_id is not null then
      raise exception 'invalid breeding service fields';
    end if;
  elsif new.event_type = 'PREGNANCY_CHECK' then
    if new.pregnancy_status is null then raise exception 'pregnancy check status is required'; end if;
    if new.pregnancy_status <> 'POSITIVE' and new.expected_birth_date is not null then
      raise exception 'expected birth date requires a positive pregnancy check';
    end if;
    if new.service_method is not null or new.observed_live_birth_count is not null
       or new.stillbirth_count is not null or new.birth_quantity_effect is not null
       or new.birth_quantity_event_id is not null or new.weaned_count is not null
       or new.dam_animal_id is not null or new.sire_animal_id is not null
       or new.offspring_cohort_id is not null or new.offspring_birth_event_id is not null then
      raise exception 'invalid pregnancy check fields';
    end if;
  elsif new.event_type = 'BIRTH_OUTCOME' then
    if new.observed_live_birth_count is null or new.stillbirth_count is null
       or new.birth_quantity_effect is null
       or new.observed_live_birth_count + new.stillbirth_count <= 0 then
      raise exception 'birth outcome requires observed live/stillbirth counts and quantity effect';
    end if;
    if new.service_method is not null or new.pregnancy_status is not null
       or new.expected_birth_date is not null or new.weaned_count is not null then
      raise exception 'invalid birth outcome fields';
    end if;
    if new.birth_quantity_effect = 'GF022_BIRTH' then
      if new.offspring_cohort_id is not null then
        -- The live births belong to a dedicated BORN Cohort created for this
        -- birth; the dam's Cohort keeps its own quantity untouched.
        if new.birth_quantity_event_id is not null then
          raise exception 'an offspring birth outcome must not also link a dam Cohort birth event';
        end if;
        if new.observed_live_birth_count <= 0 or new.offspring_birth_event_id is null then
          raise exception 'authoritative offspring birth requires a GF-022 BIRTH event';
        end if;
        if new.offspring_cohort_id = new.cohort_id then
          raise exception 'offspring Cohort must differ from the dam Cohort';
        end if;
        select * into v_offspring from public.livestock_cohorts
         where id = new.offspring_cohort_id
           and organization_id = new.organization_id
           and project_id = new.project_id;
        if not found or v_offspring.origin_type <> 'BORN'
           or v_offspring.origin_date <> (new.effective_at at time zone 'UTC')::date then
          raise exception 'offspring Cohort must be a BORN Cohort created for this birth';
        end if;
        select * into v_birth from public.livestock_quantity_events
         where id = new.offspring_birth_event_id
           and organization_id = new.organization_id
           and project_id = new.project_id
           and cohort_id = new.offspring_cohort_id;
        if not found or v_birth.event_type <> 'BIRTH'
           or v_birth.quantity <> new.observed_live_birth_count
           or v_birth.effective_at <> new.effective_at then
          raise exception 'offspring birth outcome does not match the GF-022 BIRTH event';
        end if;
      else
        if new.offspring_birth_event_id is not null then
          raise exception 'offspring birth event requires an offspring Cohort';
        end if;
        if new.observed_live_birth_count <= 0 or new.birth_quantity_event_id is null then
          raise exception 'authoritative birth outcome requires a GF-022 BIRTH event';
        end if;
        select * into v_birth from public.livestock_quantity_events
         where id = new.birth_quantity_event_id
           and organization_id = new.organization_id
           and project_id = new.project_id
           and cohort_id = new.cohort_id;
        if not found or v_birth.event_type <> 'BIRTH'
           or v_birth.quantity <> new.observed_live_birth_count
           or v_birth.effective_at <> new.effective_at then
          raise exception 'reproduction birth outcome does not match the GF-022 BIRTH event';
        end if;
      end if;
    elsif new.birth_quantity_event_id is not null or new.offspring_cohort_id is not null then
      raise exception 'observation-only birth outcome must not link a quantity event';
    end if;
  else
    if new.weaned_count is null then raise exception 'weaning requires a weaned count'; end if;
    if new.weaned_count > public.livestock_cohort_quantity_as_of(new.cohort_id, new.effective_at) then
      raise exception 'weaned count exceeds Cohort quantity at the effective time';
    end if;
    if new.service_method is not null or new.pregnancy_status is not null
       or new.expected_birth_date is not null or new.observed_live_birth_count is not null
       or new.stillbirth_count is not null or new.birth_quantity_effect is not null
       or new.birth_quantity_event_id is not null or new.dam_animal_id is not null
       or new.sire_animal_id is not null
       or new.offspring_cohort_id is not null or new.offspring_birth_event_id is not null then
      raise exception 'invalid weaning fields';
    end if;
  end if;

  if new.dam_animal_id is not null then
    select sex into v_parent from public.livestock_animals
     where id = new.dam_animal_id and organization_id = new.organization_id and project_id = new.project_id;
    if not found or v_parent.sex <> 'FEMALE' then raise exception 'livestock dam must reference a female Animal'; end if;
  end if;
  if new.sire_animal_id is not null then
    select sex into v_parent from public.livestock_animals
     where id = new.sire_animal_id and organization_id = new.organization_id and project_id = new.project_id;
    if not found or v_parent.sex <> 'MALE' then raise exception 'livestock sire must reference a male Animal'; end if;
  end if;
  if new.dam_animal_id is not null and new.dam_animal_id = new.sire_animal_id then
    raise exception 'livestock dam and sire must be distinct';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Commands: schedule a due item, close it, and record a reproduction event
--    that may place the live births in a dedicated BORN Cohort.
-- ---------------------------------------------------------------------------
create function public.schedule_livestock_health_due(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid, p_animal_id uuid,
  p_due_kind text, p_due_on date, p_medicine_product_id uuid,
  p_source_health_event_id uuid, p_basis_reference text, p_notes text,
  p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_hash text;
  v_row record;
  v_id uuid;
  v_kind text := upper(trim(coalesce(p_due_kind, '')));
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(p_idempotency_key);
  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_cohort_id::text || '|' || coalesce(p_animal_id::text, '') || '|' ||
    v_kind || '|' || coalesce(p_due_on::text, '') || '|' ||
    coalesce(p_medicine_product_id::text, '') || '|' ||
    coalesce(p_source_health_event_id::text, '') || '|' ||
    coalesce(trim(p_basis_reference), '') || '|' || coalesce(trim(p_notes), '')
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf027-due:' || trim(p_idempotency_key), 0
  ));
  select * into v_row from public.livestock_health_due_items
   where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if v_kind not in ('VACCINATION', 'BOOSTER', 'DRY_OFF') then
    raise exception 'invalid livestock due kind';
  end if;
  if p_due_on is null then raise exception 'invalid livestock due date'; end if;
  if char_length(trim(coalesce(p_basis_reference, ''))) not between 2 and 200 then
    raise exception 'invalid livestock due basis reference';
  end if;
  insert into public.livestock_health_due_items(
    organization_id, project_id, cohort_id, animal_id, due_kind, due_on,
    medicine_product_id, source_health_event_id, basis_reference, notes,
    recorded_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, p_cohort_id, p_animal_id, v_kind, p_due_on,
    p_medicine_product_id, p_source_health_event_id, trim(p_basis_reference),
    nullif(trim(p_notes), ''), v_actor, trim(p_idempotency_key), v_hash
  ) returning id into v_id;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_HEALTH_DUE_SCHEDULED', 'livestock_health_due_item', v_id,
    jsonb_build_object('project_id', p_project_id, 'cohort_id', p_cohort_id, 'due_kind', v_kind, 'due_on', p_due_on));
  return v_id;
end $$;

create function public.close_livestock_health_due(
  p_organization_id uuid, p_project_id uuid, p_due_item_id uuid,
  p_closure_kind text, p_closed_on date, p_closed_by_name text,
  p_health_event_id uuid, p_evidence_reference text, p_notes text,
  p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_hash text;
  v_row record;
  v_id uuid;
  v_kind text := upper(trim(coalesce(p_closure_kind, '')));
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(p_idempotency_key);
  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_due_item_id::text || '|' || v_kind || '|' ||
    coalesce(p_closed_on::text, '') || '|' || trim(coalesce(p_closed_by_name, '')) || '|' ||
    coalesce(p_health_event_id::text, '') || '|' ||
    coalesce(trim(p_evidence_reference), '') || '|' || coalesce(trim(p_notes), '')
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf027-due-close:' || trim(p_idempotency_key), 0
  ));
  select * into v_row from public.livestock_health_due_closures
   where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if v_kind not in ('COMPLETED', 'CANCELED') then raise exception 'invalid livestock due closure kind'; end if;
  if p_closed_on is null then raise exception 'invalid livestock due closure date'; end if;
  if char_length(trim(coalesce(p_closed_by_name, ''))) not between 2 and 160 then
    raise exception 'invalid livestock due closure actor';
  end if;
  begin
    insert into public.livestock_health_due_closures(
      organization_id, project_id, due_item_id, closure_kind, closed_on, closed_by_name,
      health_event_id, evidence_reference, notes, recorded_by, idempotency_key, request_hash
    ) values (
      p_organization_id, p_project_id, p_due_item_id, v_kind, p_closed_on, trim(p_closed_by_name),
      p_health_event_id, nullif(trim(p_evidence_reference), ''), nullif(trim(p_notes), ''),
      v_actor, trim(p_idempotency_key), v_hash
    ) returning id into v_id;
  exception when unique_violation then
    raise exception 'livestock due item is already closed';
  end;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_HEALTH_DUE_CLOSED', 'livestock_health_due_item', p_due_item_id,
    jsonb_build_object('project_id', p_project_id, 'closure_id', v_id, 'closure_kind', v_kind, 'closed_on', p_closed_on));
  return v_id;
end $$;

create function public.record_livestock_reproduction_event(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid, p_subject_animal_id uuid,
  p_event_type text, p_subject_count integer, p_service_method text,
  p_pregnancy_status text, p_expected_birth_date date,
  p_observed_live_birth_count integer, p_stillbirth_count integer,
  p_birth_quantity_effect text,
  p_offspring_cohort_reference text, p_offspring_herd_id uuid, p_offspring_site_id uuid,
  p_weaned_count integer,
  p_dam_animal_id uuid, p_sire_animal_id uuid, p_effective_at timestamptz,
  p_performed_by_name text, p_evidence_reference text, p_notes text,
  p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_hash text;
  v_row record;
  v_id uuid;
  v_birth uuid;
  v_offspring uuid;
  v_seed text;
  v_offspring_origin timestamptz;
  v_offspring_reference text := upper(trim(coalesce(p_offspring_cohort_reference, '')));
  v_type text := upper(trim(coalesce(p_event_type, '')));
  v_effect text := nullif(upper(trim(coalesce(p_birth_quantity_effect, ''))), '');
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(p_idempotency_key);
  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_cohort_id::text || '|' || coalesce(p_subject_animal_id::text, '') || '|' ||
    v_type || '|' || coalesce(p_subject_count::text, '') || '|' ||
    upper(trim(coalesce(p_service_method, ''))) || '|' ||
    upper(trim(coalesce(p_pregnancy_status, ''))) || '|' ||
    coalesce(p_expected_birth_date::text, '') || '|' ||
    coalesce(p_observed_live_birth_count::text, '') || '|' ||
    coalesce(p_stillbirth_count::text, '') || '|' || coalesce(v_effect, '') || '|' ||
    v_offspring_reference || '|' || coalesce(p_offspring_herd_id::text, '') || '|' ||
    coalesce(p_offspring_site_id::text, '') || '|' ||
    coalesce(p_weaned_count::text, '') || '|' ||
    coalesce(p_dam_animal_id::text, '') || '|' || coalesce(p_sire_animal_id::text, '') || '|' ||
    coalesce(p_effective_at::text, '') || '|' || trim(coalesce(p_performed_by_name, '')) || '|' ||
    coalesce(trim(p_evidence_reference), '') || '|' || coalesce(trim(p_notes), '')
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf023-reproduction:' || trim(p_idempotency_key), 0
  ));
  select * into v_row from public.livestock_reproduction_events
   where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if v_type not in ('HEAT', 'BREEDING_SERVICE', 'PREGNANCY_CHECK', 'BIRTH_OUTCOME', 'WEANING') then
    raise exception 'invalid livestock reproduction event type';
  end if;
  if p_subject_count is null or p_subject_count <= 0 then
    raise exception 'invalid livestock reproduction subject count';
  end if;
  if char_length(trim(coalesce(p_performed_by_name, ''))) not between 2 and 160 then
    raise exception 'invalid livestock reproduction actor';
  end if;

  -- The offspring Cohort is all-or-none, birth-only, and never the dam's own
  -- Cohort. Its quantity arrives as a GF-022 BIRTH event in the same
  -- transaction; no second quantity path is introduced.
  if (v_offspring_reference = '') <> (p_offspring_herd_id is null and p_offspring_site_id is null) then
    raise exception 'an offspring Cohort requires reference, herd and site together';
  end if;
  if v_offspring_reference <> '' then
    if p_offspring_herd_id is null or p_offspring_site_id is null then
      raise exception 'an offspring Cohort requires reference, herd and site together';
    end if;
    if v_type <> 'BIRTH_OUTCOME' then
      raise exception 'an offspring Cohort is only valid on a birth outcome';
    end if;
  end if;

  if v_type = 'BIRTH_OUTCOME' and v_effect = 'GF022_BIRTH' then
    if p_observed_live_birth_count is null or p_observed_live_birth_count <= 0 then
      raise exception 'authoritative birth outcome requires a positive live birth count';
    end if;
    v_seed := substring(public.gf020_hash(p_organization_id::text || '|' || trim(p_idempotency_key)) from 1 for 40);
    if v_offspring_reference <> '' then
      -- Cohort inception is UTC midnight of the origin date (GF-022). A birth
      -- recorded just after local midnight east of UTC would otherwise land
      -- before its own offspring Cohort's inception, so the origin date is
      -- derived from the UTC date of the recorded moment.
      v_offspring_origin := date_trunc('day', p_effective_at at time zone 'UTC') at time zone 'UTC';
      v_offspring := public.gf022_create_derived_cohort(
        p_organization_id, p_project_id, p_offspring_herd_id, p_offspring_site_id,
        v_offspring_reference, 'BORN', v_offspring_origin, null, null,
        p_evidence_reference, p_notes, v_actor, 'gf027-birth-' || v_seed
      );
      v_birth := public.record_livestock_birth(
        p_organization_id, p_project_id, v_offspring, p_observed_live_birth_count, p_effective_at,
        p_evidence_reference, p_notes, 'gf027-offspring-birth-' || v_seed
      );
    else
      v_birth := public.record_livestock_birth(
        p_organization_id, p_project_id, p_cohort_id, p_observed_live_birth_count, p_effective_at,
        p_evidence_reference, p_notes,
        'gf023-birth-' || substring(public.gf020_hash(p_organization_id::text || '|' || trim(p_idempotency_key)) from 1 for 48)
      );
    end if;
  end if;

  insert into public.livestock_reproduction_events(
    organization_id, project_id, cohort_id, subject_animal_id, event_type, subject_count,
    service_method, pregnancy_status, expected_birth_date, observed_live_birth_count,
    stillbirth_count, birth_quantity_effect,
    birth_quantity_event_id, offspring_cohort_id, offspring_birth_event_id,
    weaned_count, dam_animal_id, sire_animal_id, effective_at, performed_by_name,
    evidence_reference, notes, recorded_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, p_cohort_id, p_subject_animal_id, v_type, p_subject_count,
    nullif(upper(trim(coalesce(p_service_method, ''))), ''),
    nullif(upper(trim(coalesce(p_pregnancy_status, ''))), ''),
    p_expected_birth_date, p_observed_live_birth_count, p_stillbirth_count, v_effect,
    case when v_offspring is null then v_birth else null end,
    v_offspring,
    case when v_offspring is null then null else v_birth end,
    p_weaned_count, p_dam_animal_id, p_sire_animal_id, p_effective_at,
    trim(p_performed_by_name), nullif(trim(p_evidence_reference), ''), nullif(trim(p_notes), ''),
    v_actor, trim(p_idempotency_key), v_hash
  ) returning id into v_id;

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_REPRODUCTION_EVENT_RECORDED', 'livestock_reproduction_event', v_id,
    jsonb_build_object('project_id', p_project_id, 'cohort_id', p_cohort_id, 'event_type', v_type,
                       'birth_quantity_effect', v_effect,
                       'birth_quantity_event_id', case when v_offspring is null then v_birth else null end,
                       'offspring_cohort_id', v_offspring,
                       'offspring_birth_event_id', case when v_offspring is null then null else v_birth end));
  return v_id;
end $$;

-- The 19-argument GF-023 signature is superseded by the birth-aware command.
drop function if exists public.record_livestock_reproduction_event(
  uuid, uuid, uuid, uuid, text, integer, text, text, date, integer, integer, text,
  integer, uuid, uuid, timestamptz, text, text, text, text
);

-- ---------------------------------------------------------------------------
-- 6. Operator-safe read models.
-- ---------------------------------------------------------------------------
drop view if exists public.livestock_reproduction_events_read;
create view public.livestock_reproduction_events_read with (security_invoker=on) as
select e.id, e.organization_id, e.project_id, e.cohort_id, c.cohort_reference,
       e.subject_animal_id, sa.identifier_value as subject_animal_identifier,
       e.event_type, e.subject_count, e.service_method, e.pregnancy_status,
       e.expected_birth_date, e.observed_live_birth_count, e.stillbirth_count,
       e.birth_quantity_effect, e.birth_quantity_event_id,
       e.offspring_cohort_id, oc.cohort_reference as offspring_cohort_reference,
       e.offspring_birth_event_id,
       coalesce(e.birth_quantity_effect = 'GF022_BIRTH', false) as affects_authoritative_quantity,
       e.weaned_count, e.dam_animal_id, da.identifier_value as dam_identifier,
       e.sire_animal_id, si.identifier_value as sire_identifier,
       e.effective_at, e.performed_by_name, e.evidence_reference, e.notes,
       e.recorded_by, e.recorded_at
from public.livestock_reproduction_events e
join public.livestock_cohorts c
  on (c.id, c.organization_id, c.project_id) = (e.cohort_id, e.organization_id, e.project_id)
left join public.livestock_animals sa
  on (sa.id, sa.organization_id, sa.project_id) = (e.subject_animal_id, e.organization_id, e.project_id)
left join public.livestock_animals da
  on (da.id, da.organization_id, da.project_id) = (e.dam_animal_id, e.organization_id, e.project_id)
left join public.livestock_animals si
  on (si.id, si.organization_id, si.project_id) = (e.sire_animal_id, e.organization_id, e.project_id)
left join public.livestock_cohorts oc
  on (oc.id, oc.organization_id, oc.project_id) = (e.offspring_cohort_id, e.organization_id, e.project_id);

-- Status is a fact about the recorded dates, never a plan: OVERDUE means the
-- recorded due date has passed with no closure on file.
create view public.livestock_health_due_items_read with (security_invoker=on) as
select d.id, d.organization_id, d.project_id, d.cohort_id, c.cohort_reference,
       d.animal_id, a.identifier_value as animal_identifier,
       d.due_kind, d.due_on,
       d.medicine_product_id, p.product_reference, p.name as product_name,
       d.source_health_event_id, d.basis_reference, d.notes,
       cl.id as closure_id, cl.closure_kind, cl.closed_on, cl.closed_by_name,
       cl.health_event_id as closure_health_event_id,
       cl.evidence_reference as closure_evidence_reference,
       cl.notes as closure_notes,
       case
         when cl.closure_kind = 'CANCELED' then 'CANCELED'
         when cl.closure_kind = 'COMPLETED' then 'COMPLETED'
         when d.due_on < current_date then 'OVERDUE'
         when d.due_on = current_date then 'DUE_TODAY'
         else 'UPCOMING'
       end as due_status,
       (d.due_on - current_date) as days_until_due,
       d.recorded_by, d.recorded_at
from public.livestock_health_due_items d
join public.livestock_cohorts c
  on (c.id, c.organization_id, c.project_id) = (d.cohort_id, d.organization_id, d.project_id)
left join public.livestock_animals a
  on (a.id, a.organization_id, a.project_id) = (d.animal_id, d.organization_id, d.project_id)
left join public.livestock_medicine_products p
  on (p.id, p.organization_id, p.project_id) = (d.medicine_product_id, d.organization_id, d.project_id)
left join public.livestock_health_due_closures cl
  on (cl.due_item_id, cl.organization_id, cl.project_id) = (d.id, d.organization_id, d.project_id);

-- ---------------------------------------------------------------------------
-- 7. Default-deny RLS and least-privilege grants.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['livestock_health_due_items', 'livestock_health_due_closures'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_active_member(organization_id))', t || '_read', t);
    execute format('revoke all on public.%I from public,anon,authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

revoke all on public.livestock_health_due_items_read from public, anon;
grant select on public.livestock_health_due_items_read to authenticated;
revoke all on public.livestock_reproduction_events_read from public, anon;
grant select on public.livestock_reproduction_events_read to authenticated;

revoke all on function
  public.gf027_validate_due_item(),
  public.gf027_validate_due_closure()
from public, anon, authenticated;

revoke all on function
  public.schedule_livestock_health_due(uuid, uuid, uuid, uuid, text, date, uuid, uuid, text, text, text),
  public.close_livestock_health_due(uuid, uuid, uuid, text, date, text, uuid, text, text, text),
  public.record_livestock_reproduction_event(uuid, uuid, uuid, uuid, text, integer, text, text, date, integer, integer, text, text, uuid, uuid, integer, uuid, uuid, timestamptz, text, text, text, text)
from public, anon;
grant execute on function
  public.schedule_livestock_health_due(uuid, uuid, uuid, uuid, text, date, uuid, uuid, text, text, text),
  public.close_livestock_health_due(uuid, uuid, uuid, text, date, text, uuid, text, text, text),
  public.record_livestock_reproduction_event(uuid, uuid, uuid, uuid, text, integer, text, text, date, integer, integer, text, text, uuid, uuid, integer, uuid, uuid, timestamptz, text, text, text, text)
to authenticated;

comment on table public.livestock_health_due_items is
  'Operator-recorded upcoming due dates only. No protocol calendar, no inferred interval, no inventory or commercial effect.';
comment on table public.livestock_health_due_closures is
  'Append-only closure of a due item: COMPLETED (with the vaccination event that did it) or CANCELED. One closure per item.';
comment on view public.livestock_health_due_items_read is
  'Due status is derived from recorded dates and closures only; OVERDUE never implies a missed protocol.';
comment on column public.livestock_reproduction_events.offspring_cohort_id is
  'BORN Cohort that received the live births of this outcome; the dam Cohort quantity is untouched.';
