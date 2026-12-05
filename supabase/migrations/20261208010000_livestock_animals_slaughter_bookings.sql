-- GF-029 — Individual animal register, slaughter, and slaughter bookings.
--
-- Additive. Nothing here changes quantity, cost, revenue or cash logic that
-- already exists:
--   * SLAUGHTER is a new quantity event class (direction -1). It reduces the
--     cohort headcount through the same ledger as every other class. It is NOT
--     MORTALITY, so the mortality numerator, the mortality-rate view and the
--     rate basis are untouched by slaughter.
--   * The animal register extends GF-023 identification with entry facts and
--     an exit record. Status is derived, never stored on the animal.
--   * A slaughter booking is a customer's reservation of a quarter, half or
--     whole animal. It records a delivery amount and a deposit. It posts no
--     journal entry: revenue recognition for slaughter sales is an open
--     accounting decision and is deliberately not decided here.

-- ---------------------------------------------------------------------------
-- 1. SLAUGHTER quantity class.
-- ---------------------------------------------------------------------------
insert into public.livestock_quantity_event_types(
  code, direction, label_ar, introduced_in, requires_operation, requires_cause, requires_disposal
) values ('SLAUGHTER', -1, 'ذبح', 'GF-029', false, false, false)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Animal register: entry facts and exits.
-- ---------------------------------------------------------------------------
create table public.livestock_animal_profiles (
  animal_id uuid primary key,
  organization_id uuid not null,
  project_id uuid not null,
  entry_date date not null,
  entry_weight_kg numeric(10,3) check (entry_weight_kg is null or entry_weight_kg > 0),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  foreign key (animal_id, organization_id, project_id)
    references public.livestock_animals(id, organization_id, project_id) on delete restrict
);

create table public.livestock_slaughter_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  cohort_id uuid not null,
  quantity_event_id uuid not null,
  effective_at timestamptz not null,
  heads integer not null check (heads > 0),
  total_weight_kg numeric(12,3) not null check (total_weight_kg > 0),
  weight_basis text not null check (weight_basis in ('LIVE', 'CARCASS')),
  capacity_units integer not null check (capacity_units > 0),
  notes text check (notes is null or char_length(trim(notes)) between 2 and 2000),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (id, organization_id, project_id),
  unique (organization_id, idempotency_key),
  unique (quantity_event_id),
  foreign key (cohort_id, organization_id, project_id)
    references public.livestock_cohorts(id, organization_id, project_id) on delete restrict,
  foreign key (quantity_event_id) references public.livestock_quantity_events(id) on delete restrict,
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict
);
create index livestock_slaughter_events_project_idx
  on public.livestock_slaughter_events(project_id, effective_at desc);

create table public.livestock_animal_exits (
  animal_id uuid primary key,
  organization_id uuid not null,
  project_id uuid not null,
  exit_type text not null check (exit_type in ('SLAUGHTERED', 'SOLD', 'DEAD')),
  exit_on date not null,
  slaughter_event_id uuid,
  note text check (note is null or char_length(trim(note)) between 2 and 500),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  foreign key (animal_id, organization_id, project_id)
    references public.livestock_animals(id, organization_id, project_id) on delete restrict,
  foreign key (slaughter_event_id, organization_id, project_id)
    references public.livestock_slaughter_events(id, organization_id, project_id) on delete restrict,
  check ((exit_type = 'SLAUGHTERED') = (slaughter_event_id is not null))
);
create index livestock_animal_exits_slaughter_idx
  on public.livestock_animal_exits(slaughter_event_id);

-- ---------------------------------------------------------------------------
-- 3. Slaughter bookings.
-- ---------------------------------------------------------------------------
create table public.livestock_slaughter_bookings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  customer_name text not null check (char_length(trim(customer_name)) between 2 and 160),
  portion text not null check (portion in ('QUARTER', 'HALF', 'WHOLE')),
  booked_on date not null,
  pricing_basis text not null check (pricing_basis in ('PER_PORTION', 'PER_KG')),
  price_minor_units bigint not null check (price_minor_units > 0),
  deposit_minor_units bigint not null default 0 check (deposit_minor_units >= 0),
  currency text not null check (char_length(currency) = 3),
  status text not null default 'OPEN' check (status in ('OPEN', 'ALLOCATED', 'DELIVERED', 'CANCELED')),
  slaughter_event_id uuid,
  allocated_weight_kg numeric(12,3) check (allocated_weight_kg is null or allocated_weight_kg > 0),
  allocated_at timestamptz,
  delivered_on date,
  delivered_weight_kg numeric(12,3) check (delivered_weight_kg is null or delivered_weight_kg > 0),
  total_minor_units bigint check (total_minor_units is null or total_minor_units > 0),
  remaining_minor_units bigint check (remaining_minor_units is null or remaining_minor_units >= 0),
  delivery_idempotency_key text,
  canceled_on date,
  cancel_reason text check (cancel_reason is null or char_length(trim(cancel_reason)) between 2 and 500),
  notes text check (notes is null or char_length(trim(notes)) between 2 and 2000),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (id, organization_id, project_id),
  unique (organization_id, idempotency_key),
  foreign key (slaughter_event_id, organization_id, project_id)
    references public.livestock_slaughter_events(id, organization_id, project_id) on delete restrict,
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict,
  constraint livestock_booking_status_shape check (
    case status
      when 'OPEN' then slaughter_event_id is null and delivered_on is null
      when 'ALLOCATED' then slaughter_event_id is not null and allocated_weight_kg is not null and delivered_on is null
      when 'DELIVERED' then slaughter_event_id is not null and delivered_on is not null
        and total_minor_units is not null and remaining_minor_units is not null
      else canceled_on is not null and delivered_on is null
    end
  ),
  constraint livestock_booking_deposit_within_total check (
    total_minor_units is null or deposit_minor_units <= total_minor_units
  )
);
create index livestock_slaughter_bookings_project_idx
  on public.livestock_slaughter_bookings(project_id, status, booked_on, created_at);

-- Booking terms never change after creation; only the lifecycle columns do.
create function public.gf029_booking_terms_guard() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'livestock slaughter bookings cannot be deleted';
  end if;
  if (new.organization_id, new.project_id, new.customer_name, new.portion, new.booked_on,
      new.pricing_basis, new.price_minor_units, new.deposit_minor_units, new.currency,
      new.idempotency_key, new.request_hash, new.created_by)
     is distinct from
     (old.organization_id, old.project_id, old.customer_name, old.portion, old.booked_on,
      old.pricing_basis, old.price_minor_units, old.deposit_minor_units, old.currency,
      old.idempotency_key, old.request_hash, old.created_by) then
    raise exception 'livestock slaughter booking terms are immutable';
  end if;
  if old.status in ('DELIVERED', 'CANCELED') then
    raise exception 'a closed livestock slaughter booking cannot change';
  end if;
  return new;
end $$;
create trigger livestock_slaughter_bookings_terms_guard
  before update or delete on public.livestock_slaughter_bookings
  for each row execute function public.gf029_booking_terms_guard();

do $$
declare t text;
begin
  foreach t in array array[
    'livestock_animal_profiles', 'livestock_slaughter_events',
    'livestock_animal_exits', 'livestock_slaughter_bookings'
  ] loop
    execute format('create trigger %I before insert on public.%I for each row execute function public.gf020_sector_guard()', t || '_sector_guard', t);
  end loop;
  foreach t in array array['livestock_animal_profiles', 'livestock_slaughter_events', 'livestock_animal_exits'] loop
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.gf021_immutable()', t || '_no_change', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Commands.
-- ---------------------------------------------------------------------------

-- Register one animal by the owner's own number.
create function public.register_livestock_animal(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid,
  p_owner_number text, p_sex text, p_entry_date date, p_entry_weight_kg numeric,
  p_notes text, p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
  v_sex text := coalesce(nullif(upper(trim(coalesce(p_sex, ''))), ''), 'UNKNOWN');
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if p_entry_date is null then raise exception 'livestock animal entry date required'; end if;
  if p_entry_weight_kg is not null and p_entry_weight_kg <= 0 then
    raise exception 'livestock animal entry weight must be positive';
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
    animal_id, organization_id, project_id, entry_date, entry_weight_kg, recorded_by
  ) values (
    v_id, p_organization_id, p_project_id, p_entry_date, p_entry_weight_kg, v_actor
  ) on conflict (animal_id) do nothing;
  return v_id;
end $$;

-- Slaughter: one command = the headcount decrease, the animals' exit, and the
-- first-come-first-served allocation to open bookings.
create function public.record_livestock_slaughter(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid,
  p_heads integer, p_effective_at timestamptz, p_total_weight_kg numeric,
  p_weight_basis text, p_animal_numbers text[], p_notes text,
  p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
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

  -- Allocation: open bookings in booking order, strictly first come first
  -- served. The first booking that no longer fits stops the allocation.
  v_left := v_capacity;
  for v_booking in
    select * from public.livestock_slaughter_bookings
     where organization_id = p_organization_id and project_id = p_project_id and status = 'OPEN'
     order by booked_on, created_at, id
     for update
  loop
    v_units := case v_booking.portion when 'QUARTER' then 1 when 'HALF' then 2 else 4 end;
    exit when v_units > v_left;
    update public.livestock_slaughter_bookings
       set status = 'ALLOCATED', slaughter_event_id = v_id,
           allocated_weight_kg = round(p_total_weight_kg * v_units / v_capacity, 3),
           allocated_at = now()
     where id = v_booking.id;
    v_left := v_left - v_units;
  end loop;

  insert into public.audit_events(
    organization_id, actor_id, event_type, entity_type, entity_id, payload
  ) values (
    p_organization_id, v_actor, 'LIVESTOCK_SLAUGHTER_RECORDED', 'livestock_cohort', p_cohort_id,
    jsonb_build_object('project_id', p_project_id, 'slaughter_event_id', v_id,
                       'heads', p_heads, 'unallocated_units', v_left)
  );
  return v_id;
end $$;

-- A slaughter event is the only writer of SLAUGHTER quantity rows.
create function public.gf029_slaughter_quantity_guard() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  if new.event_type = 'SLAUGHTER' and left(new.idempotency_key, 10) <> 'slaughter-' then
    raise exception 'slaughter quantity must be recorded through a slaughter event';
  end if;
  return new;
end $$;
create trigger livestock_quantity_events_slaughter_guard
  before insert on public.livestock_quantity_events
  for each row execute function public.gf029_slaughter_quantity_guard();

-- Mark animals sold or dead. DEAD also records the mortality (one head per
-- animal) atomically; SOLD tags the animals after the sale was recorded
-- through the sale command and changes no quantity.
create function public.mark_livestock_animals_exit(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid,
  p_animal_numbers text[], p_exit_type text, p_exit_on date,
  p_cause_category text, p_idempotency_key text
) returns integer language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_type text := upper(trim(coalesce(p_exit_type, '')));
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_numbers text[];
  v_count integer;
  v_animal record;
  v_done integer := 0;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if char_length(v_key) not between 8 and 100 then raise exception 'invalid idempotency key'; end if;
  if v_type not in ('SOLD', 'DEAD') then raise exception 'invalid livestock animal exit type'; end if;
  if p_exit_on is null then raise exception 'livestock animal exit date required'; end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);
  select coalesce(array_agg(distinct public.gf023_normalize_identifier(n)), '{}') into v_numbers
    from unnest(coalesce(p_animal_numbers, '{}')) n where char_length(trim(n)) > 0;
  v_count := cardinality(v_numbers);
  if v_count = 0 then raise exception 'livestock animal numbers required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':gf029-exit:' || v_key, 0));

  -- Replay: the same key already tagged these animals.
  if exists (
    select 1 from public.livestock_animal_exits x
     where x.organization_id = p_organization_id and x.note = 'key:' || v_key
  ) then
    return (select count(*)::integer from public.livestock_animal_exits x
             where x.organization_id = p_organization_id and x.note = 'key:' || v_key);
  end if;

  for v_animal in
    select a.id, m.cohort_id, x.animal_id as exited
      from unnest(v_numbers) n
      left join public.livestock_animals a
        on a.organization_id = p_organization_id and a.project_id = p_project_id
       and a.identifier_type = 'OTHER' and a.identifier_normalized = n
      left join public.livestock_animal_memberships m on m.animal_id = a.id
      left join public.livestock_animal_exits x on x.animal_id = a.id
  loop
    if v_animal.id is null then raise exception 'livestock animal number not found'; end if;
    if v_animal.cohort_id <> p_cohort_id then raise exception 'livestock animal belongs to a different batch'; end if;
    if v_animal.exited is not null then raise exception 'livestock animal already left the farm'; end if;
    insert into public.livestock_animal_exits(
      animal_id, organization_id, project_id, exit_type, exit_on, note, recorded_by
    ) values (
      v_animal.id, p_organization_id, p_project_id, v_type, p_exit_on, 'key:' || v_key, v_actor
    );
    v_done := v_done + 1;
  end loop;

  if v_type = 'DEAD' then
    perform public.record_livestock_mortality(
      p_organization_id, p_project_id, p_cohort_id, v_done,
      least(now(), (p_exit_on::timestamp at time zone 'UTC') + interval '12 hours'),
      coalesce(nullif(trim(p_cause_category), ''), 'UNKNOWN'), null, null,
      'تسجيل نفوق من سجل الحيوانات', 'animal-dead-' || v_key
    );
  end if;
  return v_done;
end $$;

create function public.create_livestock_slaughter_booking(
  p_organization_id uuid, p_project_id uuid, p_customer_name text, p_portion text,
  p_booked_on date, p_pricing_basis text, p_price_minor_units bigint,
  p_deposit_minor_units bigint, p_notes text, p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_portion text := upper(trim(coalesce(p_portion, '')));
  v_basis text := upper(trim(coalesce(p_pricing_basis, '')));
  v_deposit bigint := coalesce(p_deposit_minor_units, 0);
  v_hash text;
  v_row record;
  v_id uuid;
  v_currency text;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if char_length(v_key) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  v_hash := public.gf020_hash(
    p_project_id::text || '|' || trim(coalesce(p_customer_name, '')) || '|' || v_portion || '|' ||
    coalesce(p_booked_on::text, '') || '|' || v_basis || '|' || coalesce(p_price_minor_units::text, '') || '|' ||
    v_deposit::text || '|' || coalesce(trim(p_notes), '')
  );
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':gf029-booking:' || v_key, 0));
  select * into v_row from public.livestock_slaughter_bookings
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;

  perform public.gf020_require_project(p_organization_id, p_project_id);
  if char_length(trim(coalesce(p_customer_name, ''))) not between 2 and 160 then
    raise exception 'booking customer name required';
  end if;
  if v_portion not in ('QUARTER', 'HALF', 'WHOLE') then raise exception 'invalid booking portion'; end if;
  if v_basis not in ('PER_PORTION', 'PER_KG') then raise exception 'invalid booking pricing basis'; end if;
  if p_booked_on is null then raise exception 'booking date required'; end if;
  if p_price_minor_units is null or p_price_minor_units <= 0 then raise exception 'booking price must be positive'; end if;
  if v_deposit < 0 then raise exception 'booking deposit cannot be negative'; end if;
  if v_basis = 'PER_PORTION' and v_deposit > p_price_minor_units then
    raise exception 'booking deposit exceeds the booking price';
  end if;
  select reporting_currency into v_currency from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;

  insert into public.livestock_slaughter_bookings(
    organization_id, project_id, customer_name, portion, booked_on, pricing_basis,
    price_minor_units, deposit_minor_units, currency, notes, created_by,
    idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, trim(p_customer_name), v_portion, p_booked_on, v_basis,
    p_price_minor_units, v_deposit, v_currency, nullif(trim(p_notes), ''), v_actor, v_key, v_hash
  ) returning id into v_id;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_BOOKING_CREATED', 'livestock_slaughter_booking', v_id,
          jsonb_build_object('project_id', p_project_id, 'portion', v_portion, 'pricing_basis', v_basis));
  return v_id;
end $$;

create function public.cancel_livestock_slaughter_booking(
  p_organization_id uuid, p_project_id uuid, p_booking_id uuid, p_reason text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_row record;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  select * into v_row from public.livestock_slaughter_bookings
   where id = p_booking_id and organization_id = p_organization_id and project_id = p_project_id
   for update;
  if not found then raise exception 'livestock slaughter booking not found'; end if;
  if v_row.status = 'CANCELED' then return v_row.id; end if;
  if v_row.status = 'DELIVERED' then raise exception 'a delivered booking cannot be canceled'; end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 2 and 500 then
    raise exception 'booking cancel reason required';
  end if;
  update public.livestock_slaughter_bookings
     set status = 'CANCELED', canceled_on = current_date, cancel_reason = trim(p_reason)
   where id = v_row.id;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_BOOKING_CANCELED', 'livestock_slaughter_booking', v_row.id,
          jsonb_build_object('project_id', p_project_id, 'was', v_row.status));
  return v_row.id;
end $$;

-- Delivery fixes the amount: the portion price, or price per kg times the
-- delivered weight (default: the allocated weight). The deposit is deducted.
-- No journal entry is posted.
create function public.deliver_livestock_slaughter_booking(
  p_organization_id uuid, p_project_id uuid, p_booking_id uuid,
  p_delivered_on date, p_delivered_weight_kg numeric, p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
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
  v_weight := coalesce(p_delivered_weight_kg, v_row.allocated_weight_kg);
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
end $$;

-- ---------------------------------------------------------------------------
-- 5. Read models.
-- ---------------------------------------------------------------------------
create view public.livestock_animal_register_read with (security_invoker=on) as
select
  a.id as animal_id, a.organization_id, a.project_id,
  a.identification_cohort_id as cohort_id, c.cohort_reference,
  h.species, a.identifier_value as owner_number, a.identifier_normalized, a.sex,
  p.entry_date, p.entry_weight_kg::text as entry_weight_kg,
  coalesce(x.exit_type, 'ACTIVE') as status,
  x.exit_on, x.slaughter_event_id
from public.livestock_animals a
join public.livestock_cohorts c
  on (c.id, c.organization_id, c.project_id) = (a.identification_cohort_id, a.organization_id, a.project_id)
join public.livestock_herds h
  on (h.id, h.organization_id, h.project_id) = (c.herd_id, c.organization_id, c.project_id)
left join public.livestock_animal_profiles p on p.animal_id = a.id
left join public.livestock_animal_exits x on x.animal_id = a.id
where a.identifier_type = 'OTHER';

create view public.livestock_slaughter_events_read with (security_invoker=on) as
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
  select coalesce(sum(case b.portion when 'QUARTER' then 1 when 'HALF' then 2 else 4 end), 0)::integer as units
  from public.livestock_slaughter_bookings b
  where b.slaughter_event_id = s.id and b.status <> 'CANCELED'
) al;

create view public.livestock_slaughter_bookings_read with (security_invoker=on) as
select
  b.id, b.organization_id, b.project_id, b.customer_name, b.portion, b.booked_on,
  b.pricing_basis, b.price_minor_units::text as price_minor_units,
  b.deposit_minor_units::text as deposit_minor_units, b.currency, b.status,
  b.slaughter_event_id, b.allocated_weight_kg::text as allocated_weight_kg, b.allocated_at,
  b.delivered_on, b.delivered_weight_kg::text as delivered_weight_kg,
  b.total_minor_units::text as total_minor_units,
  b.remaining_minor_units::text as remaining_minor_units,
  b.canceled_on, b.cancel_reason, b.notes, b.created_at
from public.livestock_slaughter_bookings b;

-- Slaughter per cohort, separate from mortality. Mortality views are untouched.
create view public.livestock_cohort_slaughter_read with (security_invoker=on) as
select
  c.id as cohort_id, c.organization_id, c.project_id, c.cohort_reference,
  coalesce(sum(q.quantity) filter (where q.event_type = 'SLAUGHTER' and q.effective_at <= current_timestamp), 0)::integer
    as slaughtered_quantity
from public.livestock_cohorts c
left join public.livestock_quantity_events q on q.cohort_id = c.id
group by c.id, c.organization_id, c.project_id, c.cohort_reference;

-- ---------------------------------------------------------------------------
-- 6. Default-deny RLS and least-privilege grants.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'livestock_animal_profiles', 'livestock_slaughter_events',
    'livestock_animal_exits', 'livestock_slaughter_bookings'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_active_member(organization_id))', t || '_read', t);
    execute format('revoke all on public.%I from public,anon,authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

revoke all on
  public.livestock_animal_register_read, public.livestock_slaughter_events_read,
  public.livestock_slaughter_bookings_read, public.livestock_cohort_slaughter_read
from public, anon;
grant select on
  public.livestock_animal_register_read, public.livestock_slaughter_events_read,
  public.livestock_slaughter_bookings_read, public.livestock_cohort_slaughter_read
to authenticated;

revoke all on function
  public.gf029_booking_terms_guard(), public.gf029_slaughter_quantity_guard()
from public, anon, authenticated;

revoke all on function
  public.register_livestock_animal(uuid,uuid,uuid,text,text,date,numeric,text,text),
  public.record_livestock_slaughter(uuid,uuid,uuid,integer,timestamptz,numeric,text,text[],text,text),
  public.mark_livestock_animals_exit(uuid,uuid,uuid,text[],text,date,text,text),
  public.create_livestock_slaughter_booking(uuid,uuid,text,text,date,text,bigint,bigint,text,text),
  public.cancel_livestock_slaughter_booking(uuid,uuid,uuid,text),
  public.deliver_livestock_slaughter_booking(uuid,uuid,uuid,date,numeric,text)
from public, anon;
grant execute on function
  public.register_livestock_animal(uuid,uuid,uuid,text,text,date,numeric,text,text),
  public.record_livestock_slaughter(uuid,uuid,uuid,integer,timestamptz,numeric,text,text[],text,text),
  public.mark_livestock_animals_exit(uuid,uuid,uuid,text[],text,date,text,text),
  public.create_livestock_slaughter_booking(uuid,uuid,text,text,date,text,bigint,bigint,text,text),
  public.cancel_livestock_slaughter_booking(uuid,uuid,uuid,text),
  public.deliver_livestock_slaughter_booking(uuid,uuid,uuid,date,numeric,text)
to authenticated;

comment on table public.livestock_slaughter_bookings is
  'GF-029: customer reservation of a quarter, half or whole animal. Delivery records the amount and deposit; no journal entry is posted.';
comment on view public.livestock_cohort_slaughter_read is
  'GF-029: slaughter per cohort, separate from mortality. Mortality rate never includes slaughter.';
