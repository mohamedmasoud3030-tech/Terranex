-- ===========================================================================
-- GF-030 — Head cycle (دورة الرأس) for a sheep fattening farm.
--
-- One animal's full cycle, in the order the farm actually works it:
--   purchase & entry -> fattening (feed, weights, treatment) -> readiness
--   (target weight or a waiting booking, and never during a drug withdrawal)
--   -> booking -> slaughter (live weight, yield, fees) -> distribution to
--   bookings in booking order -> delivery -> surplus meat -> head profitability.
--
-- Additive. Nothing here deletes data, changes an existing quantity/cost rule,
-- or posts money. Two existing behaviours are corrected on purpose:
--   * distribution no longer stops at the first booking it cannot fully serve;
--     every waiting booking takes what still fits, and the shortfall stays on
--     the booking as a remainder that the next slaughter continues (PARTIAL).
--   * delivery uses the weight accumulated across every slaughter that served
--     the booking, not only the last slice.
-- Slaughter sales still post no journal entry: revenue recognition stays an
-- open accounting decision (see OPEN_BUSINESS_DECISIONS).
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Per-project cycle settings: target weight and the meat yield ratio.
-- ---------------------------------------------------------------------------
create table public.livestock_head_cycle_settings (
  organization_id uuid not null,
  project_id uuid not null,
  target_weight_kg numeric(10,3) not null default 45 check (target_weight_kg > 0),
  yield_pct numeric(5,2) not null default 50 check (yield_pct > 0 and yield_pct <= 100),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  updated_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now(),
  primary key (project_id, organization_id),
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict
);
comment on table public.livestock_head_cycle_settings is
  'GF-030: per-project head cycle assumptions. Target weight decides readiness; yield_pct turns live weight into expected meat (default 50%).';

create function public.set_livestock_head_cycle_settings(
  p_organization_id uuid, p_project_id uuid,
  p_target_weight_kg numeric, p_yield_pct numeric, p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_currency text;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(p_idempotency_key);
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if p_target_weight_kg is null or p_target_weight_kg <= 0 or p_target_weight_kg > 500 then
    raise exception 'target weight must be between 0 and 500 kg';
  end if;
  if p_yield_pct is null or p_yield_pct <= 0 or p_yield_pct > 100 then
    raise exception 'yield percentage must be between 0 and 100';
  end if;
  select reporting_currency into v_currency from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;
  insert into public.livestock_head_cycle_settings(
    organization_id, project_id, target_weight_kg, yield_pct, currency, updated_by
  ) values (
    p_organization_id, p_project_id, p_target_weight_kg, p_yield_pct, v_currency, v_actor
  )
  on conflict (project_id, organization_id) do update
    set target_weight_kg = excluded.target_weight_kg,
        yield_pct = excluded.yield_pct,
        currency = excluded.currency,
        updated_by = excluded.updated_by,
        updated_at = now();
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_HEAD_CYCLE_SETTINGS_SET', 'investment_project', p_project_id,
          jsonb_build_object('target_weight_kg', p_target_weight_kg, 'yield_pct', p_yield_pct));
  return p_project_id;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Purchase and entry facts for one head.
--    The purchase weight is what the scale said at the market; the arrival
--    weight is what it said when the head reached the farm. Transport shrink
--    is the difference, and it is kept, not hidden.
-- ---------------------------------------------------------------------------
create table public.livestock_head_entries (
  animal_id uuid primary key,
  organization_id uuid not null,
  project_id uuid not null,
  cohort_id uuid not null,
  source_kind text not null check (source_kind in ('MARKET', 'SUPPLIER', 'FARM_BIRTH', 'OTHER')),
  source_name text check (source_name is null or char_length(trim(source_name)) between 2 and 160),
  purchased_on date,
  purchase_weight_kg numeric(10,3) check (purchase_weight_kg is null or purchase_weight_kg > 0),
  purchase_price_per_kg_minor_units bigint
    check (purchase_price_per_kg_minor_units is null or purchase_price_per_kg_minor_units > 0),
  transport_cost_minor_units bigint not null default 0 check (transport_cost_minor_units >= 0),
  arrived_on date,
  arrival_weight_kg numeric(10,3) check (arrival_weight_kg is null or arrival_weight_kg > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  notes text check (notes is null or char_length(trim(notes)) between 2 and 2000),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (organization_id, idempotency_key),
  foreign key (animal_id, organization_id, project_id)
    references public.livestock_animals(id, organization_id, project_id) on delete restrict,
  foreign key (cohort_id, organization_id, project_id)
    references public.livestock_cohorts(id, organization_id, project_id) on delete restrict,
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict,
  -- A bought head has a date, a purchase weight and a price per kilo. A head
  -- born on the farm has none of them.
  constraint livestock_head_entry_purchase_shape check (
    source_kind = 'FARM_BIRTH'
    or (purchased_on is not null and purchase_weight_kg is not null
        and purchase_price_per_kg_minor_units is not null)
  ),
  constraint livestock_head_entry_arrival_shape check (
    arrival_weight_kg is null
    or (arrived_on is not null and purchased_on is not null and arrived_on >= purchased_on)
  ),
  -- A head cannot gain weight on the truck.
  constraint livestock_head_entry_shrink_shape check (
    arrival_weight_kg is null or purchase_weight_kg is null
    or arrival_weight_kg <= purchase_weight_kg * 1.01
  )
);
create index livestock_head_entries_project_idx
  on public.livestock_head_entries(project_id, purchased_on desc);

-- ---------------------------------------------------------------------------
-- 3. Periodic weight per head (the fattening curve the owner actually reads).
-- ---------------------------------------------------------------------------
create table public.livestock_head_weights (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  animal_id uuid not null,
  weighed_on date not null,
  weight_kg numeric(10,3) not null check (weight_kg > 0),
  note text check (note is null or char_length(trim(note)) between 2 and 500),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (organization_id, idempotency_key),
  unique (id, organization_id, project_id),
  foreign key (animal_id, organization_id, project_id)
    references public.livestock_animals(id, organization_id, project_id) on delete restrict,
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict
);
create index livestock_head_weights_animal_idx
  on public.livestock_head_weights(animal_id, weighed_on desc);

-- ---------------------------------------------------------------------------
-- 4. Operating cost carried by one head: feed, treatment, transport, other.
--    This is the farm's own cost memo, not an accounting entry.
-- ---------------------------------------------------------------------------
create table public.livestock_head_costs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  animal_id uuid not null,
  cost_kind text not null check (cost_kind in ('FEED', 'HEALTH', 'TRANSPORT', 'OTHER')),
  amount_minor_units bigint not null check (amount_minor_units > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  effective_on date not null,
  note text check (note is null or char_length(trim(note)) between 2 and 500),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (organization_id, idempotency_key),
  unique (id, organization_id, project_id),
  foreign key (animal_id, organization_id, project_id)
    references public.livestock_animals(id, organization_id, project_id) on delete restrict,
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict
);
create index livestock_head_costs_animal_idx
  on public.livestock_head_costs(animal_id, cost_kind);

-- ---------------------------------------------------------------------------
-- 5. What a slaughter of registered heads records on top of the headcount:
--    live weight in, meat out, and what the slaughterhouse cost.
-- ---------------------------------------------------------------------------
alter table public.livestock_slaughter_events
  add column net_meat_kg numeric(12,3),
  add column yield_pct numeric(5,2),
  add column slaughterhouse_fee_minor_units bigint not null default 0,
  add column slaughter_transport_minor_units bigint not null default 0,
  add column currency text;

alter table public.livestock_slaughter_events
  add constraint livestock_slaughter_net_meat_shape check (
    (net_meat_kg is null and yield_pct is null)
    or (net_meat_kg > 0 and yield_pct > 0 and yield_pct <= 100)
  ),
  add constraint livestock_slaughter_fee_shape check (
    slaughterhouse_fee_minor_units >= 0 and slaughter_transport_minor_units >= 0
  ),
  add constraint livestock_slaughter_currency_shape check (
    currency is null or currency ~ '^[A-Z]{3}$'
  );

-- ---------------------------------------------------------------------------
-- 6. Booking lifecycle: shares asked for, shares received so far, weight
--    received so far. PARTIAL is the state the old flow could not express:
--    the customer took part of his share and is still waiting for the rest.
-- ---------------------------------------------------------------------------
alter table public.livestock_slaughter_bookings
  add column needed_units integer
    generated always as (case portion when 'QUARTER' then 1 when 'HALF' then 2 else 4 end) stored,
  add column allocated_units integer,
  add column allocated_weight_total_kg numeric(12,3) not null default 0,
  add column delivered_units integer;

alter table public.livestock_slaughter_bookings
  drop constraint livestock_slaughter_bookings_status_check,
  drop constraint livestock_booking_status_shape;

alter table public.livestock_slaughter_bookings
  add constraint livestock_slaughter_bookings_status_check
    check (status in ('OPEN', 'PARTIAL', 'ALLOCATED', 'DELIVERED', 'CANCELED')),
  add constraint livestock_booking_status_shape check (
    case status
      when 'OPEN' then delivered_on is null and canceled_on is null
        and coalesce(allocated_units, 0) = 0
      when 'PARTIAL' then delivered_on is null and canceled_on is null
        and allocated_units > 0 and allocated_units < needed_units
      when 'ALLOCATED' then delivered_on is null and canceled_on is null
        and slaughter_event_id is not null and allocated_weight_kg is not null
        and (allocated_units is null or allocated_units = needed_units)
      when 'DELIVERED' then delivered_on is not null
        and total_minor_units is not null and remaining_minor_units is not null
      else canceled_on is not null and delivered_on is null
    end
  ),
  add constraint livestock_booking_allocated_units_shape check (
    allocated_units is null or (allocated_units > 0 and allocated_units <= needed_units)
  );

comment on column public.livestock_slaughter_bookings.allocated_units is
  'GF-030: shares actually received across all slaughters. NULL on bookings allocated by the pre-GF-030 first-come path.';
comment on column public.livestock_slaughter_bookings.allocated_weight_total_kg is
  'GF-030: meat weight received across all slaughters; delivery defaults to it.';

-- ---------------------------------------------------------------------------
-- 7. One row per (booking, slaughter): what that slaughter gave that booking.
-- ---------------------------------------------------------------------------
create table public.livestock_booking_allocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  booking_id uuid not null,
  slaughter_event_id uuid not null,
  units integer not null check (units > 0),
  weight_kg numeric(12,3) not null check (weight_kg > 0),
  amount_minor_units bigint not null check (amount_minor_units >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  -- The booking workflow owns release: an allocation can be released back to
  -- the head, and a release always names why. Both columns live here so the
  -- table has one shape whichever migration reads it first.
  allocated_at timestamptz not null default now(),
  released_at timestamptz,
  release_reason text check (release_reason is null or char_length(trim(release_reason)) between 2 and 500),
  recorded_by uuid references auth.users(id) on delete restrict,
  check ((released_at is null) = (release_reason is null)),
  unique (booking_id, slaughter_event_id),
  unique (id, organization_id, project_id),
  foreign key (booking_id, organization_id, project_id)
    references public.livestock_slaughter_bookings(id, organization_id, project_id) on delete restrict,
  foreign key (slaughter_event_id, organization_id, project_id)
    references public.livestock_slaughter_events(id, organization_id, project_id) on delete restrict
);
create index livestock_booking_allocations_event_idx
  on public.livestock_booking_allocations(slaughter_event_id, released_at);
create index livestock_booking_allocations_booking_idx
  on public.livestock_booking_allocations(booking_id, released_at);

-- ---------------------------------------------------------------------------
-- 8. Meat that no booking took: sold later, on its own record.
-- ---------------------------------------------------------------------------
create table public.livestock_surplus_sales (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  slaughter_event_id uuid not null,
  weight_kg numeric(12,3) not null check (weight_kg > 0),
  price_per_kg_minor_units bigint not null check (price_per_kg_minor_units > 0),
  amount_minor_units bigint not null check (amount_minor_units > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  buyer_name text not null check (char_length(trim(buyer_name)) between 2 and 160),
  sold_on date not null,
  notes text check (notes is null or char_length(trim(notes)) between 2 and 500),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (organization_id, idempotency_key),
  unique (id, organization_id, project_id),
  foreign key (slaughter_event_id, organization_id, project_id)
    references public.livestock_slaughter_events(id, organization_id, project_id) on delete restrict
);
create index livestock_surplus_sales_event_idx
  on public.livestock_surplus_sales(slaughter_event_id);

-- ---------------------------------------------------------------------------
-- 9. Rules that must hold no matter which path writes.
-- ---------------------------------------------------------------------------

-- The drug withdrawal window still running for a head (its own treatment, or
-- a treatment recorded for the whole batch it stands in).
create function public.gf030_withdrawal_until(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid, p_animal_id uuid
) returns timestamptz language sql stable set search_path=pg_catalog,public as $$
  select max(h.withdrawal_ends_at)
  from public.livestock_health_events h
  where h.organization_id = p_organization_id
    and h.project_id = p_project_id
    and h.withdrawal_ends_at is not null
    and (h.animal_id = p_animal_id or (h.animal_id is null and h.cohort_id = p_cohort_id))
$$;

-- A booking moves forward through its states and never backwards; a delivered
-- booking can only exist behind a slaughter that actually happened.
create function public.gf030_booking_state_guard() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  if old.status <> new.status then
    if not (
      (old.status = 'OPEN' and new.status in ('PARTIAL', 'ALLOCATED', 'CANCELED'))
      or (old.status = 'PARTIAL' and new.status in ('PARTIAL', 'ALLOCATED', 'CANCELED'))
      or (old.status = 'ALLOCATED' and new.status in ('DELIVERED', 'CANCELED'))
    ) then
      raise exception 'illegal livestock booking transition % -> %', old.status, new.status;
    end if;
  end if;
  if old.allocated_units is not null and new.allocated_units is not null
     and new.allocated_units < old.allocated_units then
    raise exception 'livestock booking received shares cannot decrease';
  end if;
  if new.status = 'DELIVERED' and old.status <> 'DELIVERED'
     and new.slaughter_event_id is null then
    raise exception 'a booking cannot be delivered before a slaughter';
  end if;
  return new;
end $$;
create trigger livestock_booking_state_guard
  before update on public.livestock_slaughter_bookings
  for each row execute function public.gf030_booking_state_guard();

-- ---------------------------------------------------------------------------
-- 10. Distribution: every waiting booking takes what still fits, in booking
--     order, and keeps the shortfall for the next slaughter. The only thing
--     that stops the loop is meat running out.
-- ---------------------------------------------------------------------------
create function public.gf030_allocate_slaughter(
  p_organization_id uuid, p_project_id uuid, p_slaughter_event_id uuid,
  p_net_meat_kg numeric, p_capacity_units integer
) returns integer language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_unit_weight numeric;
  v_left integer := p_capacity_units;
  v_booking record;
  v_needed integer;
  v_take integer;
  v_weight numeric;
  v_amount bigint;
  v_currency text;
begin
  if p_capacity_units is null or p_capacity_units <= 0 then
    raise exception 'slaughter capacity must be positive';
  end if;
  v_unit_weight := round(p_net_meat_kg / p_capacity_units, 3);
  select currency into v_currency from public.livestock_slaughter_events where id = p_slaughter_event_id;

  for v_booking in
    select * from public.livestock_slaughter_bookings
     where organization_id = p_organization_id and project_id = p_project_id
       and status in ('OPEN', 'PARTIAL')
     order by booked_on, created_at, id
     for update
  loop
    exit when v_left <= 0;
    v_needed := v_booking.needed_units - coalesce(v_booking.allocated_units, 0);
    continue when v_needed <= 0;
    v_take := least(v_needed, v_left);
    v_weight := round(v_unit_weight * v_take, 3);
    if v_booking.pricing_basis = 'PER_KG' then
      v_amount := round(v_booking.price_minor_units::numeric * v_weight)::bigint;
    else
      v_amount := round(v_booking.price_minor_units::numeric * v_take / v_booking.needed_units)::bigint;
    end if;
    insert into public.livestock_booking_allocations(
      organization_id, project_id, booking_id, slaughter_event_id,
      units, weight_kg, amount_minor_units, currency
    ) values (
      p_organization_id, p_project_id, v_booking.id, p_slaughter_event_id,
      v_take, v_weight, v_amount, coalesce(v_currency, v_booking.currency)
    );
    update public.livestock_slaughter_bookings
       set allocated_units = coalesce(allocated_units, 0) + v_take,
           allocated_weight_total_kg = allocated_weight_total_kg + v_weight,
           allocated_weight_kg = v_weight,
           allocated_at = now(),
           slaughter_event_id = coalesce(slaughter_event_id, p_slaughter_event_id),
           status = case when coalesce(allocated_units, 0) + v_take = needed_units
                         then 'ALLOCATED' else 'PARTIAL' end
     where id = v_booking.id;
    v_left := v_left - v_take;
  end loop;
  return v_left;
end $$;

-- ---------------------------------------------------------------------------
-- 11. Commands.
-- ---------------------------------------------------------------------------

-- Purchase and entry in one step: the head is registered under the owner's
-- number and its purchase facts are recorded. A head already in the register
-- keeps its identity and gains the facts.
create function public.record_livestock_head_entry(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid,
  p_owner_number text, p_sex text, p_source_kind text, p_source_name text,
  p_purchased_on date, p_purchase_weight_kg numeric, p_price_per_kg_minor_units bigint,
  p_transport_cost_minor_units bigint, p_arrived_on date, p_arrival_weight_kg numeric,
  p_notes text, p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_kind text := upper(trim(coalesce(p_source_kind, 'MARKET')));
  v_number text := public.gf023_normalize_identifier(p_owner_number);
  v_currency text;
  v_hash text;
  v_row public.livestock_head_entries%rowtype;
  v_animal uuid;
  v_animal_cohort uuid;
  v_exited uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(v_key);
  perform public.gf020_require_project(p_organization_id, p_project_id);
  perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);
  if char_length(v_number) = 0 then raise exception 'head number required'; end if;
  if v_kind not in ('MARKET', 'SUPPLIER', 'FARM_BIRTH', 'OTHER') then
    raise exception 'invalid head source';
  end if;
  if v_kind <> 'FARM_BIRTH' then
    if p_purchased_on is null then raise exception 'purchase date required'; end if;
    if p_purchase_weight_kg is null or p_purchase_weight_kg <= 0 then
      raise exception 'purchase weight must be positive';
    end if;
    if p_price_per_kg_minor_units is null or p_price_per_kg_minor_units <= 0 then
      raise exception 'purchase price per kilo must be positive';
    end if;
  end if;
  if coalesce(p_transport_cost_minor_units, 0) < 0 then
    raise exception 'transport cost cannot be negative';
  end if;
  if p_arrival_weight_kg is not null then
    if p_arrived_on is null then raise exception 'arrival date required with arrival weight'; end if;
    if p_arrival_weight_kg <= 0 then raise exception 'arrival weight must be positive'; end if;
    if p_purchased_on is not null and p_arrived_on < p_purchased_on then
      raise exception 'arrival date cannot precede the purchase date';
    end if;
    if p_purchase_weight_kg is not null and p_arrival_weight_kg > p_purchase_weight_kg * 1.01 then
      raise exception 'arrival weight (%) cannot exceed the purchase weight (%): a head does not gain weight on the truck',
        p_arrival_weight_kg, p_purchase_weight_kg;
    end if;
  end if;

  select reporting_currency into v_currency from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;

  select a.id, a.identification_cohort_id, x.animal_id
    into v_animal, v_animal_cohort, v_exited
    from public.livestock_animals a
    left join public.livestock_animal_exits x on x.animal_id = a.id
   where a.organization_id = p_organization_id and a.project_id = p_project_id
     and a.identifier_type = 'OTHER' and a.identifier_normalized = v_number;

  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_cohort_id::text || '|' || v_number || '|' ||
    v_kind || '|' || coalesce(trim(p_source_name), '') || '|' ||
    coalesce(p_purchased_on::text, '') || '|' || coalesce(p_purchase_weight_kg::text, '') || '|' ||
    coalesce(p_price_per_kg_minor_units::text, '') || '|' ||
    coalesce(p_transport_cost_minor_units::text, '0') || '|' ||
    coalesce(p_arrived_on::text, '') || '|' || coalesce(p_arrival_weight_kg::text, '') || '|' ||
    coalesce(trim(p_notes), '')
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf030-entry:' || v_key, 0
  ));
  select * into v_row from public.livestock_head_entries
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.animal_id;
  end if;
  if v_animal is not null then
    if v_exited is not null then raise exception 'this head already left the farm'; end if;
    if v_animal_cohort <> p_cohort_id then raise exception 'this head belongs to a different batch'; end if;
    if exists (select 1 from public.livestock_head_entries e where e.animal_id = v_animal) then
      raise exception 'this head already has purchase facts';
    end if;
  else
    v_animal := public.identify_livestock_animal(
      p_organization_id, p_project_id, p_cohort_id, 'OTHER', p_owner_number,
      coalesce(nullif(upper(trim(coalesce(p_sex, ''))), ''), 'UNKNOWN'),
      null, null, coalesce(p_purchased_on, current_date)::timestamp at time zone 'UTC',
      null, nullif(trim(p_notes), ''), v_key
    );
  end if;

  insert into public.livestock_head_entries(
    animal_id, organization_id, project_id, cohort_id, source_kind, source_name,
    purchased_on, purchase_weight_kg, purchase_price_per_kg_minor_units,
    transport_cost_minor_units, arrived_on, arrival_weight_kg, currency, notes,
    recorded_by, idempotency_key, request_hash
  ) values (
    v_animal, p_organization_id, p_project_id, p_cohort_id, v_kind,
    nullif(trim(p_source_name), ''), p_purchased_on, p_purchase_weight_kg,
    p_price_per_kg_minor_units, coalesce(p_transport_cost_minor_units, 0),
    p_arrived_on, p_arrival_weight_kg, v_currency, nullif(trim(p_notes), ''),
    v_actor, v_key, v_hash
  );
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_HEAD_ENTERED', 'livestock_animal', v_animal,
          jsonb_build_object('project_id', p_project_id, 'source_kind', v_kind,
                             'purchase_weight_kg', p_purchase_weight_kg,
                             'arrival_weight_kg', p_arrival_weight_kg));
  return v_animal;
end $$;

-- A periodic weight for one head. An exited head cannot be weighed.
create function public.record_livestock_head_weight(
  p_organization_id uuid, p_project_id uuid, p_animal_id uuid,
  p_weighed_on date, p_weight_kg numeric, p_note text, p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_hash text;
  v_row public.livestock_head_weights%rowtype;
  v_id uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(v_key);
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if p_weighed_on is null then raise exception 'weigh date required'; end if;
  if p_weight_kg is null or p_weight_kg <= 0 then raise exception 'weight must be positive'; end if;
  if not exists (
    select 1 from public.livestock_animals a
    where a.id = p_animal_id and a.organization_id = p_organization_id and a.project_id = p_project_id
  ) then raise exception 'head not found'; end if;
  if exists (select 1 from public.livestock_animal_exits x where x.animal_id = p_animal_id) then
    raise exception 'this head already left the farm';
  end if;
  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_animal_id::text || '|' || coalesce(p_weighed_on::text, '') || '|' ||
    coalesce(p_weight_kg::text, '') || '|' || coalesce(trim(p_note), '')
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf030-weight:' || v_key, 0
  ));
  select * into v_row from public.livestock_head_weights
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;
  insert into public.livestock_head_weights(
    organization_id, project_id, animal_id, weighed_on, weight_kg, note,
    recorded_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, p_animal_id, p_weighed_on, p_weight_kg,
    nullif(trim(p_note), ''), v_actor, v_key, v_hash
  ) returning id into v_id;
  return v_id;
end $$;

-- An operating cost carried by one head.
create function public.record_livestock_head_cost(
  p_organization_id uuid, p_project_id uuid, p_animal_id uuid,
  p_cost_kind text, p_amount_minor_units bigint, p_effective_on date,
  p_note text, p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_kind text := upper(trim(coalesce(p_cost_kind, '')));
  v_hash text;
  v_row public.livestock_head_costs%rowtype;
  v_currency text;
  v_id uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(v_key);
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if v_kind not in ('FEED', 'HEALTH', 'TRANSPORT', 'OTHER') then raise exception 'invalid head cost kind'; end if;
  if p_amount_minor_units is null or p_amount_minor_units <= 0 then
    raise exception 'cost amount must be positive';
  end if;
  if p_effective_on is null then raise exception 'cost date required'; end if;
  if not exists (
    select 1 from public.livestock_animals a
    where a.id = p_animal_id and a.organization_id = p_organization_id and a.project_id = p_project_id
  ) then raise exception 'head not found'; end if;
  select reporting_currency into v_currency from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;
  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_animal_id::text || '|' || v_kind || '|' ||
    coalesce(p_amount_minor_units::text, '') || '|' || coalesce(p_effective_on::text, '') || '|' ||
    coalesce(trim(p_note), '')
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf030-cost:' || v_key, 0
  ));
  select * into v_row from public.livestock_head_costs
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;
  insert into public.livestock_head_costs(
    organization_id, project_id, animal_id, cost_kind, amount_minor_units,
    currency, effective_on, note, recorded_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, p_animal_id, v_kind, p_amount_minor_units,
    v_currency, p_effective_on, nullif(trim(p_note), ''), v_actor, v_key, v_hash
  ) returning id into v_id;
  return v_id;
end $$;

-- Slaughter of registered heads, with what it cost and what it produced, and
-- the distribution that follows. Refuses a head under withdrawal, a head that
-- already left the farm, and a head that is not in the named batch.
create function public.record_livestock_head_slaughter(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid,
  p_effective_at timestamptz, p_animal_numbers text[],
  p_live_weight_kg numeric, p_yield_pct numeric,
  p_slaughterhouse_fee_minor_units bigint, p_slaughter_transport_minor_units bigint,
  p_notes text, p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_numbers text[];
  v_heads integer;
  v_hash text;
  v_row public.livestock_slaughter_events%rowtype;
  v_quantity_event uuid;
  v_id uuid;
  v_current integer;
  v_yield numeric;
  v_net_meat numeric;
  v_currency text;
  v_left integer;
  v_animal record;
  v_withdrawal timestamptz;
  v_cohort_withdrawal timestamptz;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(v_key);
  perform public.gf020_require_project(p_organization_id, p_project_id);
  perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);
  if p_effective_at is null then raise exception 'slaughter time required'; end if;
  if p_live_weight_kg is null or p_live_weight_kg <= 0 then
    raise exception 'live weight must be positive';
  end if;
  if coalesce(p_slaughterhouse_fee_minor_units, 0) < 0
     or coalesce(p_slaughter_transport_minor_units, 0) < 0 then
    raise exception 'slaughter cost cannot be negative';
  end if;

  select coalesce(array_agg(public.gf023_normalize_identifier(n) order by public.gf023_normalize_identifier(n)), '{}')
    into v_numbers
    from unnest(coalesce(p_animal_numbers, '{}')) n
   where char_length(trim(n)) > 0;
  v_heads := cardinality(v_numbers);
  if v_heads = 0 then raise exception 'name the heads being slaughtered'; end if;
  if v_heads <> (select count(distinct x) from unnest(v_numbers) x) then
    raise exception 'duplicate head number in slaughter';
  end if;

  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_cohort_id::text || '|HEAD-SLAUGHTER|' ||
    coalesce(p_effective_at::text, '') || '|' || array_to_string(v_numbers, ',') || '|' ||
    coalesce(p_live_weight_kg::text, '') || '|' || coalesce(p_yield_pct::text, '') || '|' ||
    coalesce(p_slaughterhouse_fee_minor_units::text, '0') || '|' ||
    coalesce(p_slaughter_transport_minor_units::text, '0') || '|' ||
    coalesce(trim(p_notes), '')
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf030-slaughter:' || v_key, 0
  ));
  select * into v_row from public.livestock_slaughter_events
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;

  perform public.gf022_lock_cohort_quantity(p_cohort_id);
  v_current := public.livestock_cohort_quantity_as_of(p_cohort_id, p_effective_at);
  if v_heads > v_current then
    raise exception 'livestock quantity exceeds the current derived quantity (% available)', v_current;
  end if;

  -- Every named head must be here, in this batch, still on the farm, and past
  -- its drug withdrawal.
  v_cohort_withdrawal := public.gf030_withdrawal_until(
    p_organization_id, p_project_id, p_cohort_id, null
  );
  for v_animal in
    select a.id, a.identifier_value, m.cohort_id, x.animal_id as exited
      from unnest(v_numbers) n
      left join public.livestock_animals a
        on a.organization_id = p_organization_id and a.project_id = p_project_id
       and a.identifier_type = 'OTHER' and a.identifier_normalized = n
      left join public.livestock_animal_memberships m on m.animal_id = a.id
      left join public.livestock_animal_exits x on x.animal_id = a.id
  loop
    if v_animal.id is null then raise exception 'head number not found in the register'; end if;
    if v_animal.cohort_id <> p_cohort_id then raise exception 'head % belongs to a different batch', v_animal.identifier_value; end if;
    if v_animal.exited is not null then raise exception 'head % already left the farm', v_animal.identifier_value; end if;
    v_withdrawal := public.gf030_withdrawal_until(p_organization_id, p_project_id, p_cohort_id, v_animal.id);
    if v_withdrawal is not null and v_withdrawal > p_effective_at then
      raise exception 'head % is under drug withdrawal until %', v_animal.identifier_value, v_withdrawal::date;
    end if;
  end loop;
  if v_cohort_withdrawal is not null and v_cohort_withdrawal > p_effective_at then
    raise exception 'this batch is under drug withdrawal until %', v_cohort_withdrawal::date;
  end if;

  select coalesce(p_yield_pct, s.yield_pct, 50), coalesce(s.currency, p.reporting_currency)
    into v_yield, v_currency
    from public.investment_projects p
    left join public.livestock_head_cycle_settings s
      on s.project_id = p.id and s.organization_id = p.organization_id
   where p.id = p_project_id and p.organization_id = p_organization_id;
  if v_yield is null or v_yield <= 0 or v_yield > 100 then
    raise exception 'yield percentage must be between 0 and 100';
  end if;
  v_net_meat := round(p_live_weight_kg * v_yield / 100, 3);
  if v_net_meat <= 0 then raise exception 'net meat must be positive'; end if;

  insert into public.livestock_quantity_events(
    organization_id, project_id, cohort_id, event_type, quantity, effective_at,
    notes, recorded_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, p_cohort_id, 'SLAUGHTER', v_heads, p_effective_at,
    nullif(trim(p_notes), ''), v_actor, 'slaughter-' || v_key, v_hash
  ) returning id into v_quantity_event;

  insert into public.livestock_slaughter_events(
    organization_id, project_id, cohort_id, quantity_event_id, effective_at, heads,
    total_weight_kg, weight_basis, capacity_units, net_meat_kg, yield_pct,
    slaughterhouse_fee_minor_units, slaughter_transport_minor_units, currency,
    notes, recorded_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, p_cohort_id, v_quantity_event, p_effective_at, v_heads,
    p_live_weight_kg, 'LIVE', v_heads * 4, v_net_meat, v_yield,
    coalesce(p_slaughterhouse_fee_minor_units, 0), coalesce(p_slaughter_transport_minor_units, 0),
    v_currency, nullif(trim(p_notes), ''), v_actor, v_key, v_hash
  ) returning id into v_id;

  for v_animal in
    select a.id from unnest(v_numbers) n
      join public.livestock_animals a
        on a.organization_id = p_organization_id and a.project_id = p_project_id
       and a.identifier_type = 'OTHER' and a.identifier_normalized = n
  loop
    insert into public.livestock_animal_exits(
      animal_id, organization_id, project_id, exit_type, exit_on, slaughter_event_id, recorded_by
    ) values (
      v_animal.id, p_organization_id, p_project_id, 'SLAUGHTERED',
      (p_effective_at at time zone 'UTC')::date, v_id, v_actor
    );
  end loop;

  v_left := public.gf030_allocate_slaughter(
    p_organization_id, p_project_id, v_id, v_net_meat, v_heads * 4
  );

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_HEAD_SLAUGHTER_RECORDED', 'livestock_slaughter_event', v_id,
          jsonb_build_object('project_id', p_project_id, 'heads', v_heads,
                             'live_weight_kg', p_live_weight_kg, 'net_meat_kg', v_net_meat,
                             'yield_pct', v_yield, 'unallocated_units', v_left));
  return v_id;
end $$;

-- Sell meat that no booking took. Records the sale only: no journal entry.
create function public.sell_livestock_surplus(
  p_organization_id uuid, p_project_id uuid, p_slaughter_event_id uuid,
  p_weight_kg numeric, p_price_per_kg_minor_units bigint, p_buyer_name text,
  p_sold_on date, p_notes text, p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_hash text;
  v_row public.livestock_surplus_sales%rowtype;
  v_event public.livestock_slaughter_events%rowtype;
  v_booked numeric;
  v_sold numeric;
  v_available numeric;
  v_amount bigint;
  v_id uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(v_key);
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if p_weight_kg is null or p_weight_kg <= 0 then raise exception 'sale weight must be positive'; end if;
  if p_price_per_kg_minor_units is null or p_price_per_kg_minor_units <= 0 then
    raise exception 'price per kilo must be positive';
  end if;
  if char_length(trim(coalesce(p_buyer_name, ''))) not between 2 and 160 then
    raise exception 'buyer name required';
  end if;
  if p_sold_on is null then raise exception 'sale date required'; end if;
  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_slaughter_event_id::text || '|' ||
    coalesce(p_weight_kg::text, '') || '|' || coalesce(p_price_per_kg_minor_units::text, '') || '|' ||
    trim(coalesce(p_buyer_name, '')) || '|' || coalesce(p_sold_on::text, '') || '|' ||
    coalesce(trim(p_notes), '')
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf030-surplus:' || v_key, 0
  ));
  select * into v_row from public.livestock_surplus_sales
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;

  select * into v_event from public.livestock_slaughter_events
   where id = p_slaughter_event_id and organization_id = p_organization_id
     and project_id = p_project_id
   for update;
  if not found then raise exception 'slaughter event not found'; end if;
  if v_event.net_meat_kg is null then raise exception 'this slaughter has no recorded meat'; end if;

  select coalesce(sum(a.weight_kg), 0) into v_booked
    from public.livestock_booking_allocations a
    join public.livestock_slaughter_bookings b on b.id = a.booking_id
   where a.slaughter_event_id = p_slaughter_event_id and b.status <> 'CANCELED';
  select coalesce(sum(s.weight_kg), 0) into v_sold
    from public.livestock_surplus_sales s
   where s.slaughter_event_id = p_slaughter_event_id;
  v_available := v_event.net_meat_kg - v_booked - v_sold;
  if p_weight_kg > v_available then
    raise exception 'only % kg of meat is free to sell on this slaughter', round(v_available, 3);
  end if;
  v_amount := round(p_weight_kg * p_price_per_kg_minor_units)::bigint;
  if v_amount <= 0 then raise exception 'sale amount must be positive'; end if;

  insert into public.livestock_surplus_sales(
    organization_id, project_id, slaughter_event_id, weight_kg,
    price_per_kg_minor_units, amount_minor_units, currency, buyer_name, sold_on,
    notes, recorded_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, p_slaughter_event_id, p_weight_kg,
    p_price_per_kg_minor_units, v_amount, v_event.currency, trim(p_buyer_name), p_sold_on,
    nullif(trim(p_notes), ''), v_actor, v_key, v_hash
  ) returning id into v_id;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_SURPLUS_SOLD', 'livestock_surplus_sale', v_id,
          jsonb_build_object('project_id', p_project_id, 'slaughter_event_id', p_slaughter_event_id,
                             'weight_kg', p_weight_kg, 'amount_minor_units', v_amount));
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- 12. The existing slaughter command now uses the same distribution rule, and
--     delivery defaults to the weight the booking received across slaughters.
--     Bodies are the deployed ones with only those two changes.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_livestock_slaughter(p_organization_id uuid, p_project_id uuid, p_cohort_id uuid, p_heads integer, p_effective_at timestamp with time zone, p_total_weight_kg numeric, p_weight_basis text, p_animal_numbers text[], p_notes text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_basis text := upper(trim(coalesce(p_weight_basis, '')));
  v_numbers text[];
  v_hash text;
  v_row record;
  v_event uuid;
  v_id uuid;
  v_current integer;
  v_capacity integer;
  v_left integer;
  v_units integer;
  v_booking record;
  v_found integer;
  v_animal record;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if char_length(v_key) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;

  select coalesce(array_agg(public.gf023_normalize_identifier(n) order by public.gf023_normalize_identifier(n)), '{}')
    into v_numbers
    from unnest(coalesce(p_animal_numbers, '{}')) n
   where char_length(trim(n)) > 0;

  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_cohort_id::text || '|SLAUGHTER|' ||
    coalesce(p_heads::text, '') || '|' || coalesce(p_effective_at::text, '') || '|' ||
    coalesce(p_total_weight_kg::text, '') || '|' || v_basis || '|' ||
    array_to_string(v_numbers, ',') || '|' || coalesce(trim(p_notes), '')
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf029-slaughter:' || v_key, 0
  ));
  select * into v_row from public.livestock_slaughter_events
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;

  perform public.gf020_require_project(p_organization_id, p_project_id);
  perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);
  if p_heads is null or p_heads <= 0 then raise exception 'invalid livestock quantity'; end if;
  if p_effective_at is null then raise exception 'invalid livestock event effective time'; end if;
  if p_total_weight_kg is null or p_total_weight_kg <= 0 then
    raise exception 'slaughter weight is required';
  end if;
  if v_basis not in ('LIVE', 'CARCASS') then raise exception 'invalid slaughter weight basis'; end if;
  if cardinality(v_numbers) > 0 then
    if cardinality(v_numbers) <> (select count(distinct x) from unnest(v_numbers) x) then
      raise exception 'duplicate animal number in slaughter';
    end if;
    if cardinality(v_numbers) <> p_heads then
      raise exception 'slaughter animal numbers must match the number of heads';
    end if;
  end if;

  perform public.gf022_lock_cohort_quantity(p_cohort_id);
  v_current := public.livestock_cohort_quantity_as_of(p_cohort_id, p_effective_at);
  if p_heads > v_current then
    raise exception 'livestock quantity exceeds the current derived quantity (% available)', v_current;
  end if;

  insert into public.livestock_quantity_events(
    organization_id, project_id, cohort_id, event_type, quantity, effective_at,
    notes, recorded_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, p_cohort_id, 'SLAUGHTER', p_heads, p_effective_at,
    nullif(trim(p_notes), ''), v_actor, 'slaughter-' || v_key, v_hash
  ) returning id into v_event;

  v_capacity := p_heads * 4;
  insert into public.livestock_slaughter_events(
    organization_id, project_id, cohort_id, quantity_event_id, effective_at, heads,
    total_weight_kg, weight_basis, capacity_units, notes, recorded_by,
    idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, p_cohort_id, v_event, p_effective_at, p_heads,
    p_total_weight_kg, v_basis, v_capacity, nullif(trim(p_notes), ''), v_actor, v_key, v_hash
  ) returning id into v_id;

  -- Animals leave the register as SLAUGHTERED. Each must be an active animal
  -- of this cohort.
  for v_animal in
    select a.id, a.identifier_normalized, m.cohort_id, x.animal_id as exited
      from unnest(v_numbers) n
      left join public.livestock_animals a
        on a.organization_id = p_organization_id and a.project_id = p_project_id
       and a.identifier_type = 'OTHER' and a.identifier_normalized = n
      left join public.livestock_animal_memberships m on m.animal_id = a.id
      left join public.livestock_animal_exits x on x.animal_id = a.id
  loop
    if v_animal.id is null then raise exception 'slaughter animal number not found'; end if;
    if v_animal.cohort_id <> p_cohort_id then
      raise exception 'slaughter animal belongs to a different batch';
    end if;
    if v_animal.exited is not null then raise exception 'slaughter animal already left the farm'; end if;
    insert into public.livestock_animal_exits(
      animal_id, organization_id, project_id, exit_type, exit_on, slaughter_event_id, recorded_by
    ) values (
      v_animal.id, p_organization_id, p_project_id, 'SLAUGHTERED',
      (p_effective_at at time zone 'UTC')::date, v_id, v_actor
    );
  end loop;

  -- Allocation: every waiting booking takes what still fits, in booking order
  -- (GF-030). A booking that cannot be fully served becomes PARTIAL and keeps
  -- the shortfall for the next slaughter instead of blocking the queue.
  v_left := public.gf030_allocate_slaughter(
    p_organization_id, p_project_id, v_id, p_total_weight_kg, v_capacity
  );

  insert into public.audit_events(
    organization_id, actor_id, event_type, entity_type, entity_id, payload
  ) values (
    p_organization_id, v_actor, 'LIVESTOCK_SLAUGHTER_RECORDED', 'livestock_cohort', p_cohort_id,
    jsonb_build_object('project_id', p_project_id, 'slaughter_event_id', v_id,
                       'heads', p_heads, 'unallocated_units', v_left)
  );
  return v_id;
end $function$;


CREATE OR REPLACE FUNCTION public.deliver_livestock_slaughter_booking(p_organization_id uuid, p_project_id uuid, p_booking_id uuid, p_delivered_on date, p_delivered_weight_kg numeric, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_row record;
  v_weight numeric;
  v_total bigint;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if char_length(v_key) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  if p_delivered_on is null then raise exception 'delivery date required'; end if;
  select * into v_row from public.livestock_slaughter_bookings
   where id = p_booking_id and organization_id = p_organization_id and project_id = p_project_id
   for update;
  if not found then raise exception 'livestock slaughter booking not found'; end if;
  if v_row.status = 'DELIVERED' and v_row.delivery_idempotency_key = v_key then return v_row.id; end if;
  if v_row.status <> 'ALLOCATED' then
    raise exception 'only an allocated booking can be delivered (status %)', v_row.status;
  end if;
  -- The delivered weight defaults to everything the booking received across
  -- every slaughter that served it (GF-030), not only the last slice.
  v_weight := coalesce(p_delivered_weight_kg,
    case when v_row.allocated_weight_total_kg > 0 then v_row.allocated_weight_total_kg
         else v_row.allocated_weight_kg end);
  if v_weight is null or v_weight <= 0 then raise exception 'delivered weight must be positive'; end if;
  if v_row.pricing_basis = 'PER_KG' then
    v_total := round(v_row.price_minor_units::numeric * v_weight)::bigint;
  else
    v_total := v_row.price_minor_units;
  end if;
  if v_total <= 0 then raise exception 'delivery total must be positive'; end if;
  if v_row.deposit_minor_units > v_total then raise exception 'booking deposit exceeds the delivery total'; end if;
  update public.livestock_slaughter_bookings
     set status = 'DELIVERED', delivered_on = p_delivered_on, delivered_weight_kg = v_weight,
         total_minor_units = v_total, remaining_minor_units = v_total - v_row.deposit_minor_units,
         delivery_idempotency_key = v_key
   where id = v_row.id;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_BOOKING_DELIVERED', 'livestock_slaughter_booking', v_row.id,
          jsonb_build_object('project_id', p_project_id, 'total_minor_units', v_total,
                             'deposit_minor_units', v_row.deposit_minor_units));
  return v_row.id;
end $function$;


-- ---------------------------------------------------------------------------
-- 13. Read models.
-- ---------------------------------------------------------------------------

-- One row per head still on the farm: what it weighs, what it has cost, and
-- whether it may be slaughtered today.
create view public.livestock_head_readiness_read with (security_invoker=on) as
with latest_weight as (
  select animal_id, weight_kg, weighed_on,
         row_number() over (partition by animal_id order by weighed_on desc, recorded_at desc) as rn
    from public.livestock_head_weights
),
costs as (
  select animal_id, sum(amount_minor_units) as amount_minor_units
    from public.livestock_head_costs group by animal_id
)
select
  a.id as animal_id,
  a.organization_id,
  a.project_id,
  a.identification_cohort_id as cohort_id,
  c.cohort_reference,
  a.identifier_value as owner_number,
  e.source_kind,
  e.source_name,
  e.purchased_on,
  e.purchase_weight_kg::text as purchase_weight_kg,
  e.arrival_weight_kg::text as arrival_weight_kg,
  coalesce(lw.weight_kg, e.arrival_weight_kg, p.entry_weight_kg)::text as current_weight_kg,
  lw.weighed_on as last_weighed_on,
  coalesce(s.target_weight_kg, 45)::text as target_weight_kg,
  coalesce(s.yield_pct, 50)::text as yield_pct,
  wd.withdrawal_until,
  coalesce(cs.amount_minor_units, 0)::text as cost_so_far_minor_units,
  coalesce(e.currency, s.currency, pr.reporting_currency) as currency,
  (coalesce(pr.reporting_currency, 'EGP')) as reporting_currency,
  case
    when x.animal_id is not null then 'EXITED'
    when wd.withdrawal_until is not null and wd.withdrawal_until > now() then 'WITHDRAWAL'
    when coalesce(lw.weight_kg, e.arrival_weight_kg, p.entry_weight_kg) >= coalesce(s.target_weight_kg, 45) then 'READY'
    else 'GROWING'
  end as readiness
from public.livestock_animals a
join public.livestock_cohorts c
  on (c.id, c.organization_id, c.project_id) = (a.identification_cohort_id, a.organization_id, a.project_id)
join public.investment_projects pr
  on (pr.id, pr.organization_id) = (a.project_id, a.organization_id)
left join public.livestock_animal_profiles p on p.animal_id = a.id
left join public.livestock_animal_exits x on x.animal_id = a.id
left join public.livestock_head_entries e on e.animal_id = a.id
left join public.livestock_head_cycle_settings s
  on (s.project_id, s.organization_id) = (a.project_id, a.organization_id)
left join latest_weight lw on lw.animal_id = a.id and lw.rn = 1
left join costs cs on cs.animal_id = a.id
left join lateral (
  select public.gf030_withdrawal_until(a.organization_id, a.project_id, a.identification_cohort_id, a.id) as withdrawal_until
) wd on true
where a.identifier_type = 'OTHER';

-- What one slaughtered head actually earned and cost.
create view public.livestock_head_profitability_read with (security_invoker=on) as
with slaughtered as (
  select a.id as animal_id, a.organization_id, a.project_id,
         a.identifier_value as owner_number, a.identification_cohort_id as cohort_id,
         x.exit_on, x.slaughter_event_id, s.heads, s.net_meat_kg, s.currency,
         coalesce(s.slaughterhouse_fee_minor_units, 0)
           + coalesce(s.slaughter_transport_minor_units, 0) as event_slaughter_cost_minor_units
    from public.livestock_animals a
    join public.livestock_animal_exits x
      on x.animal_id = a.id and x.exit_type = 'SLAUGHTERED'
    join public.livestock_slaughter_events s on s.id = x.slaughter_event_id
   where a.identifier_type = 'OTHER'
),
event_revenue as (
  select al.slaughter_event_id, sum(al.amount_minor_units) as amount_minor_units
    from public.livestock_booking_allocations al
    join public.livestock_slaughter_bookings b on b.id = al.booking_id
   where b.status <> 'CANCELED'
   group by al.slaughter_event_id
),
event_surplus as (
  select ss.slaughter_event_id, sum(ss.amount_minor_units) as amount_minor_units
    from public.livestock_surplus_sales ss
   group by ss.slaughter_event_id
),
head_costs as (
  select animal_id,
         sum(case when cost_kind = 'FEED' then amount_minor_units else 0 end) as feed_minor_units,
         sum(case when cost_kind = 'HEALTH' then amount_minor_units else 0 end) as health_minor_units,
         sum(case when cost_kind = 'TRANSPORT' then amount_minor_units else 0 end) as transport_minor_units,
         sum(case when cost_kind = 'OTHER' then amount_minor_units else 0 end) as other_minor_units
    from public.livestock_head_costs
   group by animal_id
),
computed as (
  select sl.*,
         round(sl.net_meat_kg / sl.heads, 3) as head_net_meat_kg,
         coalesce(round(e.purchase_price_per_kg_minor_units * e.purchase_weight_kg)::bigint, 0) as purchase_minor_units,
         coalesce(e.transport_cost_minor_units, 0) as entry_transport_minor_units,
         coalesce(hc.feed_minor_units, 0) as feed_minor_units,
         coalesce(hc.health_minor_units, 0) as health_minor_units,
         coalesce(hc.transport_minor_units, 0) as other_transport_minor_units,
         coalesce(hc.other_minor_units, 0) as other_minor_units,
         round(sl.event_slaughter_cost_minor_units::numeric / sl.heads)::bigint as slaughter_minor_units,
         round((coalesce(er.amount_minor_units, 0) + coalesce(es.amount_minor_units, 0))::numeric / sl.heads)::bigint
           as revenue_minor_units
    from slaughtered sl
    left join public.livestock_head_entries e on e.animal_id = sl.animal_id
    left join head_costs hc on hc.animal_id = sl.animal_id
    left join event_revenue er on er.slaughter_event_id = sl.slaughter_event_id
    left join event_surplus es on es.slaughter_event_id = sl.slaughter_event_id
)
select
  animal_id, organization_id, project_id, owner_number, cohort_id, exit_on,
  slaughter_event_id, heads,
  head_net_meat_kg::text as head_net_meat_kg,
  purchase_minor_units::text as purchase_minor_units,
  entry_transport_minor_units::text as entry_transport_minor_units,
  feed_minor_units::text as feed_minor_units,
  health_minor_units::text as health_minor_units,
  other_transport_minor_units::text as other_transport_minor_units,
  other_minor_units::text as other_minor_units,
  slaughter_minor_units::text as slaughter_minor_units,
  (purchase_minor_units + entry_transport_minor_units + feed_minor_units + health_minor_units
    + other_transport_minor_units + other_minor_units + slaughter_minor_units)::text as total_cost_minor_units,
  revenue_minor_units::text as revenue_minor_units,
  (revenue_minor_units - (purchase_minor_units + entry_transport_minor_units + feed_minor_units
    + health_minor_units + other_transport_minor_units + other_minor_units + slaughter_minor_units))::text
    as margin_minor_units,
  round((purchase_minor_units + entry_transport_minor_units + feed_minor_units + health_minor_units
    + other_transport_minor_units + other_minor_units + slaughter_minor_units)::numeric
    / nullif(head_net_meat_kg, 0), 0)::bigint::text as cost_per_kg_minor_units,
  round(revenue_minor_units::numeric / nullif(head_net_meat_kg, 0), 0)::bigint::text as sale_price_per_kg_minor_units,
  currency
from computed;

-- Meat no booking took, per slaughter, with what has already been sold.
create view public.livestock_meat_surplus_read with (security_invoker=on) as
with booked as (
  select al.slaughter_event_id, sum(al.weight_kg) as weight_kg
    from public.livestock_booking_allocations al
    join public.livestock_slaughter_bookings b on b.id = al.booking_id
   where b.status <> 'CANCELED'
   group by al.slaughter_event_id
),
sold as (
  select ss.slaughter_event_id, sum(ss.weight_kg) as weight_kg, sum(ss.amount_minor_units) as amount_minor_units
    from public.livestock_surplus_sales ss
   group by ss.slaughter_event_id
)
select
  s.id as slaughter_event_id, s.organization_id, s.project_id, s.effective_at, s.heads,
  s.net_meat_kg::text as net_meat_kg,
  coalesce(b.weight_kg, 0)::text as booked_weight_kg,
  coalesce(sd.weight_kg, 0)::text as sold_weight_kg,
  (s.net_meat_kg - coalesce(b.weight_kg, 0) - coalesce(sd.weight_kg, 0))::text as available_weight_kg,
  coalesce(sd.amount_minor_units, 0)::text as surplus_revenue_minor_units,
  s.currency
from public.livestock_slaughter_events s
left join booked b on b.slaughter_event_id = s.id
left join sold sd on sd.slaughter_event_id = s.id
where s.net_meat_kg is not null;

-- The numbers at the top of the cycle screen.
create view public.livestock_head_cycle_read with (security_invoker=on) as
select
  p.id as project_id,
  p.organization_id,
  p.reporting_currency as currency,
  (select count(*) from public.livestock_head_readiness_read r
    where r.project_id = p.id and r.readiness <> 'EXITED')::integer as heads_in_farm,
  (select count(*) from public.livestock_head_readiness_read r
    where r.project_id = p.id and r.readiness = 'READY')::integer as heads_ready,
  (select count(*) from public.livestock_head_readiness_read r
    where r.project_id = p.id and r.readiness = 'WITHDRAWAL')::integer as heads_in_withdrawal,
  (select coalesce(sum(b.needed_units - coalesce(b.allocated_units, 0)), 0)
     from public.livestock_slaughter_bookings b
    where b.project_id = p.id and b.status in ('OPEN', 'PARTIAL'))::integer as waiting_units,
  (select count(*) from public.livestock_slaughter_bookings b
    where b.project_id = p.id and b.status in ('OPEN', 'PARTIAL'))::integer as bookings_waiting,
  (select count(*) from public.livestock_slaughter_bookings b
    where b.project_id = p.id and b.status = 'ALLOCATED')::integer as bookings_ready,
  (select count(*) from public.livestock_slaughter_bookings b
    where b.project_id = p.id and b.status = 'DELIVERED')::integer as bookings_delivered,
  (select coalesce(sum(m.available_weight_kg::numeric), 0)
     from public.livestock_meat_surplus_read m where m.project_id = p.id)::text as surplus_available_kg,
  (select coalesce(sum(h.margin_minor_units::numeric), 0)
     from public.livestock_head_profitability_read h where h.project_id = p.id)::text as margin_minor_units,
  (select coalesce(sum(h.revenue_minor_units::numeric), 0)
     from public.livestock_head_profitability_read h where h.project_id = p.id)::text as revenue_minor_units
from public.investment_projects p
where p.sector = 'LIVESTOCK';

-- ---------------------------------------------------------------------------
-- 14. Sector guard, append-only records, default-deny RLS, least privilege.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'livestock_head_cycle_settings', 'livestock_head_entries', 'livestock_head_weights',
    'livestock_head_costs', 'livestock_booking_allocations', 'livestock_surplus_sales'
  ] loop
    execute format('create trigger %I before insert on public.%I for each row execute function public.gf020_sector_guard()', t || '_sector_guard', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_active_member(organization_id))', t || '_read', t);
    execute format('revoke all on public.%I from public,anon,authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array[
    'livestock_head_entries', 'livestock_head_weights', 'livestock_head_costs',
    'livestock_booking_allocations', 'livestock_surplus_sales'
  ] loop
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.gf021_immutable()', t || '_no_change', t);
  end loop;
end $$;

revoke all on
  public.livestock_head_readiness_read, public.livestock_head_profitability_read,
  public.livestock_meat_surplus_read, public.livestock_head_cycle_read
from public, anon;
grant select on
  public.livestock_head_readiness_read, public.livestock_head_profitability_read,
  public.livestock_meat_surplus_read, public.livestock_head_cycle_read
to authenticated;

revoke all on function
  public.gf030_booking_state_guard(), public.gf030_allocate_slaughter(uuid,uuid,uuid,numeric,integer)
from public, anon, authenticated;
revoke all on function
  public.gf030_withdrawal_until(uuid,uuid,uuid,uuid)
from public, anon;
grant execute on function
  public.gf030_withdrawal_until(uuid,uuid,uuid,uuid)
to authenticated;

revoke all on function
  public.set_livestock_head_cycle_settings(uuid,uuid,numeric,numeric,text),
  public.record_livestock_head_entry(uuid,uuid,uuid,text,text,text,text,date,numeric,bigint,bigint,date,numeric,text,text),
  public.record_livestock_head_weight(uuid,uuid,uuid,date,numeric,text,text),
  public.record_livestock_head_cost(uuid,uuid,uuid,text,bigint,date,text,text),
  public.record_livestock_head_slaughter(uuid,uuid,uuid,timestamptz,text[],numeric,numeric,bigint,bigint,text,text),
  public.sell_livestock_surplus(uuid,uuid,uuid,numeric,bigint,text,date,text,text)
from public, anon;
grant execute on function
  public.set_livestock_head_cycle_settings(uuid,uuid,numeric,numeric,text),
  public.record_livestock_head_entry(uuid,uuid,uuid,text,text,text,text,date,numeric,bigint,bigint,date,numeric,text,text),
  public.record_livestock_head_weight(uuid,uuid,uuid,date,numeric,text,text),
  public.record_livestock_head_cost(uuid,uuid,uuid,text,bigint,date,text,text),
  public.record_livestock_head_slaughter(uuid,uuid,uuid,timestamptz,text[],numeric,numeric,bigint,bigint,text,text),
  public.sell_livestock_surplus(uuid,uuid,uuid,numeric,bigint,text,date,text,text)
to authenticated;

comment on view public.livestock_head_readiness_read is
  'GF-030: one row per registered head with its weight, cost so far, and whether a drug withdrawal still blocks slaughter.';
comment on view public.livestock_head_profitability_read is
  'GF-030: what each slaughtered head cost (purchase, transport, feed, treatment, slaughter) against what its share sold for.';
comment on view public.livestock_meat_surplus_read is
  'GF-030: meat no booking took, per slaughter, less what has been sold.';

-- The booking read model now carries the shares asked for and received.
create or replace view public.livestock_slaughter_bookings_read with (security_invoker=on) as
select
  b.id, b.organization_id, b.project_id, b.customer_name, b.portion, b.booked_on,
  b.pricing_basis, b.price_minor_units::text as price_minor_units,
  b.deposit_minor_units::text as deposit_minor_units, b.currency, b.status,
  b.slaughter_event_id, b.allocated_weight_kg::text as allocated_weight_kg, b.allocated_at,
  b.delivered_on, b.delivered_weight_kg::text as delivered_weight_kg,
  b.total_minor_units::text as total_minor_units,
  b.remaining_minor_units::text as remaining_minor_units,
  b.canceled_on, b.cancel_reason, b.notes, b.created_at,
  b.needed_units, b.allocated_units, b.allocated_weight_total_kg::text as allocated_weight_total_kg,
  b.delivered_units
from public.livestock_slaughter_bookings b;

-- What a slaughter gave to bookings is now counted from the allocations
-- themselves: a booking can receive shares from more than one slaughter, so
-- its portion is no longer a proxy for what one event distributed.
create or replace view public.livestock_slaughter_events_read with (security_invoker=on) as
select
  s.id, s.organization_id, s.project_id, s.cohort_id, c.cohort_reference,
  s.effective_at, s.heads, s.total_weight_kg::text as total_weight_kg, s.weight_basis,
  s.capacity_units, al.units as allocated_units, (s.capacity_units - al.units) as unallocated_units,
  (select count(*) from public.livestock_animal_exits x where x.slaughter_event_id = s.id)::integer as animal_count,
  s.notes
from public.livestock_slaughter_events s
join public.livestock_cohorts c
  on (c.id, c.organization_id, c.project_id) = (s.cohort_id, s.organization_id, s.project_id)
cross join lateral (
  select coalesce(sum(a.units), 0)::integer as units
  from public.livestock_booking_allocations a
  join public.livestock_slaughter_bookings b on b.id = a.booking_id
  where a.slaughter_event_id = s.id and b.status <> 'CANCELED'
) al;
