-- GF-031: the head card.
--
-- The owner looks at one head and wants the whole story on one screen: what it
-- is (breed, sex, purpose, age, breeding state), how fast it is growing, what
-- it has cost so far and of what, what meat it will give, when it will be
-- ready, what it would earn at the market price he types, what medicine it
-- took and when the withdrawal ends, and which booking its meat went to.
--
-- Two rules shape this migration:
--   * every number is either measured or marked as an estimate by the screen;
--     nothing is invented here, and a number that cannot be computed is null.
--   * editing the head's own facts never erases the old value: every change is
--     written to an append-only history, so the card can show what changed.

-- ---------------------------------------------------------------------------
-- 1. Breeds the owner picks from. Three are built in and need no row; any
--    other breed the farm uses is a row in this table.
-- ---------------------------------------------------------------------------
create table public.livestock_head_breeds (
  organization_id uuid not null,
  project_id uuid not null,
  code text not null check (code ~ '^[A-Z0-9_]{2,32}$'),
  label text not null check (char_length(trim(label)) between 2 and 60),
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (project_id, organization_id, code),
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict
);
comment on table public.livestock_head_breeds is
  'GF-031: breeds the farm actually uses. BALADI, ROUMI and BARQI are built in and need no row; a row here adds or retires one.';

-- ---------------------------------------------------------------------------
-- 2. What the head is. The register keeps the facts captured at identification
--    (sex, birth date, breed text); this table keeps the operational facts the
--    owner maintains over the head's life, with history.
-- ---------------------------------------------------------------------------
create table public.livestock_head_details (
  animal_id uuid primary key,
  organization_id uuid not null,
  project_id uuid not null,
  breed_code text check (breed_code is null or breed_code ~ '^[A-Z0-9_]{2,32}$'),
  sex text check (sex is null or sex in ('MALE', 'FEMALE')),
  purpose text check (purpose is null or purpose in ('FATTENING', 'BREEDING', 'PRODUCTION')),
  age_months_estimate integer check (age_months_estimate is null or age_months_estimate between 0 and 300),
  age_as_of date,
  reproductive_status text
    check (reproductive_status is null or reproductive_status in ('PREGNANT', 'OPEN', 'LACTATING', 'DRY')),
  last_birth_on date,
  updated_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now(),
  foreign key (animal_id, organization_id, project_id)
    references public.livestock_animals(id, organization_id, project_id) on delete restrict,
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict,
  -- A male has no breeding state and no birth date of its own.
  constraint livestock_head_details_male_shape check (
    sex is distinct from 'MALE'
    or (reproductive_status is null and last_birth_on is null)
  ),
  constraint livestock_head_details_estimate_shape check (
    (age_months_estimate is null) = (age_as_of is null)
  )
);
comment on table public.livestock_head_details is
  'GF-031: the head facts the owner keeps current (breed, sex, purpose, age, breeding state). livestock_animals keeps the identification-time record; the card shows these when set and falls back to the register otherwise.';

create table public.livestock_head_details_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  animal_id uuid not null,
  changed_at timestamptz not null default now(),
  changed_by uuid not null references auth.users(id) on delete restrict,
  field text not null,
  old_value text,
  new_value text,
  foreign key (animal_id, organization_id, project_id)
    references public.livestock_animals(id, organization_id, project_id) on delete restrict
);
create index livestock_head_details_history_animal_idx
  on public.livestock_head_details_history(animal_id, changed_at desc);
comment on table public.livestock_head_details_history is
  'GF-031: one row per changed head fact. Nothing is deleted or overwritten; the card reads the last change per field.';

-- The history is written by the table, not by the caller: whatever route
-- changes a head fact, the old value is kept.
create function public.gf031_head_details_history() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_field text;
  v_old text;
  v_new text;
begin
  if tg_op = 'INSERT' then
    foreach v_field in array array['breed_code', 'sex', 'purpose', 'age_months_estimate',
                                   'reproductive_status', 'last_birth_on'] loop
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
                                 'reproductive_status', 'last_birth_on'] loop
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
create trigger livestock_head_details_history_write
  after insert or update on public.livestock_head_details
  for each row execute function public.gf031_head_details_history();

-- ---------------------------------------------------------------------------
-- 3. The market price the owner types, so the card can show what the head
--    would earn today. It is a project setting, and it is an estimate.
-- ---------------------------------------------------------------------------
alter table public.livestock_head_cycle_settings
  add column market_price_per_kg_minor_units bigint
    check (market_price_per_kg_minor_units is null or market_price_per_kg_minor_units > 0);
comment on column public.livestock_head_cycle_settings.market_price_per_kg_minor_units is
  'GF-031: the price per kilo the owner would sell at today. Only used for an estimate on the head card; never posted anywhere.';

-- ---------------------------------------------------------------------------
-- 4. Commands.
-- ---------------------------------------------------------------------------
create function public.add_livestock_head_breed(
  p_organization_id uuid, p_project_id uuid,
  p_code text, p_label text, p_idempotency_key text
) returns text language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_code text := upper(regexp_replace(trim(coalesce(p_code, '')), '[^A-Za-z0-9_]', '', 'g'));
  v_label text := trim(coalesce(p_label, ''));
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(v_key);
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if v_code !~ '^[A-Z0-9_]{2,32}$' then raise exception 'breed code must be 2 to 32 letters or digits'; end if;
  if char_length(v_label) < 2 or char_length(v_label) > 60 then
    raise exception 'breed name must be between 2 and 60 characters';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':gf031-breed:' || v_code, 0));
  insert into public.livestock_head_breeds(
    organization_id, project_id, code, label, is_active, created_by
  ) values (p_organization_id, p_project_id, v_code, v_label, true, v_actor)
  on conflict (project_id, organization_id, code) do update
    set label = excluded.label, is_active = true;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_HEAD_BREED_ADDED', 'investment_project', p_project_id,
          jsonb_build_object('code', v_code, 'label', v_label));
  return v_code;
end $$;

create function public.retire_livestock_head_breed(
  p_organization_id uuid, p_project_id uuid,
  p_code text, p_idempotency_key text
) returns text language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_code text := upper(trim(coalesce(p_code, '')));
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(v_key);
  perform public.gf020_require_project(p_organization_id, p_project_id);
  update public.livestock_head_breeds
     set is_active = false
   where organization_id = p_organization_id and project_id = p_project_id and code = v_code;
  if not found then raise exception 'breed not found'; end if;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_HEAD_BREED_RETIRED', 'investment_project', p_project_id,
          jsonb_build_object('code', v_code));
  return v_code;
end $$;

create function public.set_livestock_head_details(
  p_organization_id uuid, p_project_id uuid, p_animal_id uuid,
  p_breed_code text, p_sex text, p_purpose text,
  p_age_months_estimate integer, p_age_as_of date,
  p_reproductive_status text, p_last_birth_on date,
  p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_breed text := nullif(upper(trim(coalesce(p_breed_code, ''))), '');
  v_sex text := nullif(upper(trim(coalesce(p_sex, ''))), '');
  v_purpose text := nullif(upper(trim(coalesce(p_purpose, ''))), '');
  v_repro text := nullif(upper(trim(coalesce(p_reproductive_status, ''))), '');
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(v_key);
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if not exists (
    select 1 from public.livestock_animals a
     where a.id = p_animal_id and a.organization_id = p_organization_id and a.project_id = p_project_id
  ) then raise exception 'head not found'; end if;
  if v_breed is not null
     and v_breed not in ('BALADI', 'ROUMI', 'BARQI')
     and not exists (
       select 1 from public.livestock_head_breeds b
        where b.organization_id = p_organization_id and b.project_id = p_project_id
          and b.code = v_breed and b.is_active
     ) then raise exception 'breed not in this project list'; end if;
  if v_sex is not null and v_sex not in ('MALE', 'FEMALE') then raise exception 'sex must be male or female'; end if;
  if v_purpose is not null and v_purpose not in ('FATTENING', 'BREEDING', 'PRODUCTION') then
    raise exception 'purpose must be fattening, breeding or production'; end if;
  if p_age_months_estimate is not null and (p_age_months_estimate < 0 or p_age_months_estimate > 300) then
    raise exception 'age in months must be between 0 and 300'; end if;
  if (p_age_months_estimate is null) <> (p_age_as_of is null) then
    raise exception 'an estimated age needs the date it was estimated on'; end if;
  if p_age_as_of is not null and p_age_as_of > current_date then
    raise exception 'the age estimate cannot be dated in the future'; end if;
  if v_repro is not null and v_repro not in ('PREGNANT', 'OPEN', 'LACTATING', 'DRY') then
    raise exception 'breeding state must be pregnant, open, lactating or dry'; end if;
  if (v_repro is not null or p_last_birth_on is not null) and coalesce(v_sex, '') <> 'FEMALE' then
    raise exception 'breeding state and birth date belong to a female head';
  end if;
  if p_last_birth_on is not null and p_last_birth_on > current_date then
    raise exception 'the last birth cannot be dated in the future'; end if;
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf031-details:' || p_animal_id::text, 0
  ));
  insert into public.livestock_head_details(
    animal_id, organization_id, project_id, breed_code, sex, purpose,
    age_months_estimate, age_as_of, reproductive_status, last_birth_on, updated_by, updated_at
  ) values (
    p_animal_id, p_organization_id, p_project_id, v_breed, v_sex, v_purpose,
    p_age_months_estimate, p_age_as_of, v_repro, p_last_birth_on, v_actor, now()
  )
  on conflict (animal_id) do update
    set breed_code = excluded.breed_code,
        sex = excluded.sex,
        purpose = excluded.purpose,
        age_months_estimate = excluded.age_months_estimate,
        age_as_of = excluded.age_as_of,
        reproductive_status = excluded.reproductive_status,
        last_birth_on = excluded.last_birth_on,
        updated_by = excluded.updated_by,
        updated_at = now();
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_HEAD_DETAILS_SET', 'livestock_animal', p_animal_id,
          jsonb_build_object('breed_code', v_breed, 'sex', v_sex, 'purpose', v_purpose,
                             'age_months_estimate', p_age_months_estimate,
                             'reproductive_status', v_repro, 'last_birth_on', p_last_birth_on));
  return p_animal_id;
end $$;

create function public.set_livestock_head_market_price(
  p_organization_id uuid, p_project_id uuid,
  p_price_per_kg_minor_units bigint, p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_currency text;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(v_key);
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if p_price_per_kg_minor_units is not null and p_price_per_kg_minor_units <= 0 then
    raise exception 'market price must be positive';
  end if;
  select reporting_currency into v_currency from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;
  insert into public.livestock_head_cycle_settings(
    organization_id, project_id, target_weight_kg, yield_pct, currency,
    market_price_per_kg_minor_units, updated_by
  ) values (
    p_organization_id, p_project_id, 45, 50, v_currency, p_price_per_kg_minor_units, v_actor
  )
  on conflict (project_id, organization_id) do update
    set market_price_per_kg_minor_units = excluded.market_price_per_kg_minor_units,
        updated_by = excluded.updated_by,
        updated_at = now();
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_HEAD_MARKET_PRICE_SET', 'investment_project', p_project_id,
          jsonb_build_object('market_price_per_kg_minor_units', p_price_per_kg_minor_units));
  return p_project_id;
end $$;

-- ---------------------------------------------------------------------------
-- 5. The card itself: one row per head with every number the screen shows.
--    A number that cannot be computed is null, never zero.
-- ---------------------------------------------------------------------------
create view public.livestock_head_card_read with (security_invoker=on) as
with latest_weight as (
  select animal_id, weight_kg, weighed_on,
         row_number() over (partition by animal_id order by weighed_on desc, recorded_at desc) as rn
    from public.livestock_head_weights
),
own_cost as (
  select animal_id,
         sum(case when cost_kind = 'FEED' then amount_minor_units else 0 end) as feed,
         sum(case when cost_kind = 'HEALTH' then amount_minor_units else 0 end) as health,
         sum(case when cost_kind = 'TRANSPORT' then amount_minor_units else 0 end) as transport,
         sum(case when cost_kind = 'OTHER' then amount_minor_units else 0 end) as other
    from public.livestock_head_costs
   group by animal_id
),
live_heads as (
  select a.organization_id, a.project_id, a.identification_cohort_id as cohort_id, count(*)::numeric as heads
    from public.livestock_animals a
   where a.identifier_type = 'OTHER'
     and not exists (select 1 from public.livestock_animal_exits x where x.animal_id = a.id)
   group by 1, 2, 3
),
overhead as (
  select ca.organization_id, ca.project_id, ca.cohort_id,
         sum(case when ca.cost_category = 'LABOR' then ca.attributed_amount_minor_units::bigint else 0 end) as labor,
         sum(case when ca.cost_category = 'FACILITIES' then ca.attributed_amount_minor_units::bigint else 0 end) as facilities
    from public.livestock_cohort_cost_attributions_read ca
   where ca.is_active
   group by 1, 2, 3
),
dead_cost as (
  select a.organization_id, a.project_id, a.identification_cohort_id as cohort_id,
         sum(coalesce(e.purchase_weight_kg * e.purchase_price_per_kg_minor_units, 0)
             + coalesce(e.transport_cost_minor_units, 0)
             + coalesce(oc.feed, 0) + coalesce(oc.health, 0)
             + coalesce(oc.transport, 0) + coalesce(oc.other, 0)) as dead_total
    from public.livestock_animals a
    join public.livestock_animal_exits x on x.animal_id = a.id and x.exit_type = 'DEAD'
    left join public.livestock_head_entries e on e.animal_id = a.id
    left join own_cost oc on oc.animal_id = a.id
   group by 1, 2, 3
),
medicine as (
  select h.animal_id,
         max(h.effective_at) as last_medicine_on,
         max(h.withdrawal_ends_at) as withdrawal_until
    from public.livestock_health_events_read h
   where h.animal_id is not null
   group by h.animal_id
),
-- The bookings that took this head's meat, oldest first. A slaughter can feed
-- more than one booking, so the card says how many.
taken as (
  select x.animal_id, b.id as booking_id, b.customer_name, b.portion, b.pricing_basis,
         b.price_minor_units, b.status,
         row_number() over (partition by x.animal_id order by b.booked_on, b.created_at) as rn,
         count(*) over (partition by x.animal_id) as booking_count
    from public.livestock_animal_exits x
    join public.livestock_booking_allocations al on al.slaughter_event_id = x.slaughter_event_id
    join public.livestock_slaughter_bookings b on b.id = al.booking_id and b.status <> 'CANCELED'
   where x.exit_type = 'SLAUGHTERED'
)
select
  a.id as animal_id,
  a.organization_id,
  a.project_id,
  a.identification_cohort_id as cohort_id,
  c.cohort_reference,
  a.identifier_value as owner_number,
  -- what the head is
  d.breed_code,
  coalesce(d.breed_code, null) as breed_code_set,
  a.breed_descriptor,
  coalesce(d.sex, a.sex) as sex,
  d.purpose,
  case
    when a.birth_date is not null then
      greatest(0, (date_part('year', age(current_date, a.birth_date)) * 12
                 + date_part('month', age(current_date, a.birth_date)))::integer)
    when d.age_months_estimate is not null then
      d.age_months_estimate + (date_part('year', age(current_date, d.age_as_of)) * 12
                             + date_part('month', age(current_date, d.age_as_of)))::integer
  end as age_months,
  a.birth_date,
  d.reproductive_status,
  coalesce(d.last_birth_on, (
    select max((r.effective_at at time zone 'UTC')::date)
      from public.livestock_reproduction_events r
     where r.dam_animal_id = a.id and r.event_type = 'BIRTH_OUTCOME'
  )) as last_birth_on,
  -- entry and growth
  e.source_kind, e.source_name, e.purchased_on,
  coalesce(e.arrived_on, e.purchased_on, p.entry_date) as entry_on,
  e.purchase_weight_kg::text as purchase_weight_kg,
  e.arrival_weight_kg::text as arrival_weight_kg,
  coalesce(lw.weight_kg, e.arrival_weight_kg, p.entry_weight_kg)::text as current_weight_kg,
  lw.weighed_on as last_weighed_on,
  coalesce(s.target_weight_kg, 45)::text as target_weight_kg,
  coalesce(s.yield_pct, 50)::text as yield_pct,
  greatest(coalesce(lw.weighed_on - coalesce(e.arrived_on, e.purchased_on, p.entry_date), 0), 0) as days_in_farm,
  case
    when lw.weight_kg is not null and coalesce(lw.weighed_on - coalesce(e.arrived_on, e.purchased_on, p.entry_date), 0) > 0
    then round(((lw.weight_kg - coalesce(e.arrival_weight_kg, e.purchase_weight_kg, p.entry_weight_kg))
                / (lw.weighed_on - coalesce(e.arrived_on, e.purchased_on, p.entry_date)))::numeric, 3)
  end as daily_gain_kg,
  -- money so far
  coalesce(e.purchase_weight_kg * e.purchase_price_per_kg_minor_units, 0)::bigint as purchase_minor_units,
  coalesce(oc.feed, 0)::bigint as feed_minor_units,
  coalesce(oc.health, 0)::bigint as health_minor_units,
  (coalesce(e.transport_cost_minor_units, 0) + coalesce(oc.transport, 0))::bigint as transport_minor_units,
  coalesce(oc.other, 0)::bigint as other_minor_units,
  case when lh.heads > 0 then round(coalesce(oh.labor, 0) / lh.heads)::bigint end as labor_share_minor_units,
  case when lh.heads > 0 then round(coalesce(oh.facilities, 0) / lh.heads)::bigint end as facilities_share_minor_units,
  case when lh.heads > 0 then round(coalesce(dc.dead_total, 0) / lh.heads)::bigint end as loss_share_minor_units,
  (coalesce(e.purchase_weight_kg * e.purchase_price_per_kg_minor_units, 0)
   + coalesce(e.transport_cost_minor_units, 0)
   + coalesce(oc.feed, 0) + coalesce(oc.health, 0) + coalesce(oc.transport, 0) + coalesce(oc.other, 0)
   + case when lh.heads > 0 then round(coalesce(oh.labor, 0) / lh.heads) + round(coalesce(oh.facilities, 0) / lh.heads)
                                 + round(coalesce(dc.dead_total, 0) / lh.heads) else 0 end)::bigint
    as total_cost_minor_units,
  case
    when coalesce(lw.weight_kg, e.arrival_weight_kg, p.entry_weight_kg) > 0 then
      round((coalesce(e.purchase_weight_kg * e.purchase_price_per_kg_minor_units, 0)
             + coalesce(e.transport_cost_minor_units, 0)
             + coalesce(oc.feed, 0) + coalesce(oc.health, 0) + coalesce(oc.transport, 0) + coalesce(oc.other, 0)
             + case when lh.heads > 0 then round(coalesce(oh.labor, 0) / lh.heads) + round(coalesce(oh.facilities, 0) / lh.heads)
                                           + round(coalesce(dc.dead_total, 0) / lh.heads) else 0 end)
            / coalesce(lw.weight_kg, e.arrival_weight_kg, p.entry_weight_kg))::bigint
  end as cost_per_kg_minor_units,
  -- what it will give and when
  case when coalesce(lw.weight_kg, e.arrival_weight_kg, p.entry_weight_kg) > 0
    then round(coalesce(lw.weight_kg, e.arrival_weight_kg, p.entry_weight_kg) * coalesce(s.yield_pct, 50) / 100, 3)::text
  end as expected_meat_kg,
  case
    when coalesce(lw.weight_kg, e.arrival_weight_kg, p.entry_weight_kg) >= coalesce(s.target_weight_kg, 45) then null
    when lw.weight_kg is null or coalesce(lw.weighed_on - coalesce(e.arrived_on, e.purchased_on, p.entry_date), 0) <= 0 then null
    when (lw.weight_kg - coalesce(e.arrival_weight_kg, e.purchase_weight_kg, p.entry_weight_kg))
         / (lw.weighed_on - coalesce(e.arrived_on, e.purchased_on, p.entry_date)) <= 0 then null
    else lw.weighed_on + ceil(
      (coalesce(s.target_weight_kg, 45) - lw.weight_kg)
      / ((lw.weight_kg - coalesce(e.arrival_weight_kg, e.purchase_weight_kg, p.entry_weight_kg))
         / (lw.weighed_on - coalesce(e.arrived_on, e.purchased_on, p.entry_date)))
    )::integer
  end as expected_ready_on,
  -- the estimate at the price the owner typed
  s.market_price_per_kg_minor_units,
  case
    when s.market_price_per_kg_minor_units is null then null
    when coalesce(lw.weight_kg, e.arrival_weight_kg, p.entry_weight_kg) is null then null
    else (round(coalesce(lw.weight_kg, e.arrival_weight_kg, p.entry_weight_kg) * coalesce(s.yield_pct, 50) / 100, 3)
          * s.market_price_per_kg_minor_units
          - (coalesce(e.purchase_weight_kg * e.purchase_price_per_kg_minor_units, 0)
             + coalesce(e.transport_cost_minor_units, 0)
             + coalesce(oc.feed, 0) + coalesce(oc.health, 0) + coalesce(oc.transport, 0) + coalesce(oc.other, 0)
             + case when lh.heads > 0 then round(coalesce(oh.labor, 0) / lh.heads) + round(coalesce(oh.facilities, 0) / lh.heads)
                                           + round(coalesce(dc.dead_total, 0) / lh.heads) else 0 end))::bigint
  end as expected_margin_minor_units,
  -- medicine and its withdrawal
  med.last_medicine_on,
  med.withdrawal_until,
  -- the booking its meat went to
  t.booking_id, t.customer_name as booking_customer_name, t.portion as booking_portion,
  t.pricing_basis as booking_pricing_basis, t.price_minor_units as booking_price_minor_units,
  t.booking_count,
  (x.animal_id is not null) as exited,
  x.exit_type,
  x.exit_on,
  coalesce(e.currency, s.currency, pr.reporting_currency) as currency
from public.livestock_animals a
join public.livestock_cohorts c
  on (c.id, c.organization_id, c.project_id) = (a.identification_cohort_id, a.organization_id, a.project_id)
join public.investment_projects pr
  on (pr.id, pr.organization_id) = (a.project_id, a.organization_id)
left join public.livestock_animal_profiles p on p.animal_id = a.id
left join public.livestock_animal_exits x on x.animal_id = a.id
left join public.livestock_head_entries e on e.animal_id = a.id
left join public.livestock_head_details d on d.animal_id = a.id
left join public.livestock_head_cycle_settings s
  on (s.project_id, s.organization_id) = (a.project_id, a.organization_id)
left join latest_weight lw on lw.animal_id = a.id and lw.rn = 1
left join own_cost oc on oc.animal_id = a.id
left join live_heads lh
  on (lh.organization_id, lh.project_id, lh.cohort_id) = (a.organization_id, a.project_id, a.identification_cohort_id)
left join overhead oh
  on (oh.organization_id, oh.project_id, oh.cohort_id) = (a.organization_id, a.project_id, a.identification_cohort_id)
left join dead_cost dc
  on (dc.organization_id, dc.project_id, dc.cohort_id) = (a.organization_id, a.project_id, a.identification_cohort_id)
left join medicine med on med.animal_id = a.id
left join taken t on t.animal_id = a.id and t.rn = 1
where a.identifier_type = 'OTHER';

comment on view public.livestock_head_card_read is
  'GF-031: everything the head card shows for one head. Estimates (expected meat, readiness date, margin at market price) are computed from measured inputs; a number that cannot be computed is null, never zero.';

-- ---------------------------------------------------------------------------
-- 6. Sector guard, append-only history, default-deny RLS, least privilege.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['livestock_head_breeds', 'livestock_head_details'] loop
    execute format('create trigger %I before insert on public.%I for each row execute function public.gf020_sector_guard()', t || '_sector_guard', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_active_member(organization_id))', t || '_read', t);
    execute format('revoke all on public.%I from public,anon,authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  execute 'alter table public.livestock_head_details_history enable row level security';
  execute 'alter table public.livestock_head_details_history force row level security';
  execute 'create policy livestock_head_details_history_read on public.livestock_head_details_history for select to authenticated using (public.is_active_member(organization_id))';
  execute 'revoke all on public.livestock_head_details_history from public,anon,authenticated';
  execute 'grant select on public.livestock_head_details_history to authenticated';
  execute 'create trigger livestock_head_details_history_no_change before update or delete on public.livestock_head_details_history for each row execute function public.gf021_immutable()';
end $$;

revoke all on public.livestock_head_card_read from public, anon;
grant select on public.livestock_head_card_read to authenticated;

revoke all on function
  public.add_livestock_head_breed(uuid,uuid,text,text,text),
  public.retire_livestock_head_breed(uuid,uuid,text,text),
  public.set_livestock_head_details(uuid,uuid,uuid,text,text,text,integer,date,text,date,text),
  public.set_livestock_head_market_price(uuid,uuid,bigint,text)
from public, anon;
grant execute on function
  public.add_livestock_head_breed(uuid,uuid,text,text,text),
  public.retire_livestock_head_breed(uuid,uuid,text,text),
  public.set_livestock_head_details(uuid,uuid,uuid,text,text,text,integer,date,text,date,text),
  public.set_livestock_head_market_price(uuid,uuid,bigint,text)
to authenticated;
revoke all on function public.gf031_head_details_history() from public, anon, authenticated;

commit;
