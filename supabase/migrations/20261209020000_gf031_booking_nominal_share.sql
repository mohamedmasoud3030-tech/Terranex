-- GF-031 — The booking promise is a nominal share, fixed when the booking is
-- made.
--
-- GF-030 promised each booking a share of "the head that first served it": the
-- target weight was derived from the weight of whichever slaughter reached the
-- booking first (v_unit = total_weight / capacity). That made the promise depend
-- on the order in which two simultaneous slaughters committed. The same whole
-- booking was promised 40 kg when a 40 kg head landed first and 60 kg when a
-- 60 kg head landed first.
--
-- Mohamed's rule (Dec 5): a booking's share is the portion's nominal share of a
-- head, so the promise is the portion fraction of the farm's nominal net head
-- weight and never a number that moves with the order of slaughters.
--
-- The promise is fixed once and stays fixed. The head that actually arrives is
-- weighed as it is, and every kilogram it hands over is written row by row in
-- livestock_booking_allocations. The difference between the nominal promise and
-- the real head is a variance recorded in that ledger, not a change to the
-- customer's promise: a booking promised 100 kg stays promised 100 kg whether
-- the head that serves it weighs 40, 60 or 120 kg. A quarter is a quarter of the
-- nominal weight, never a quarter of whichever head landed first.
--
-- What changes here, additive on top of GF-030:
--   * The farm states its nominal net head weight per project
--     (livestock_project_profiles.nominal_head_weight_kg) through
--     set_livestock_project_nominal_head_weight.
--   * When the farm has not stated one, the project's own history is used: the
--     average net carcass weight of the heads already slaughtered there.
--   * create_livestock_slaughter_booking writes the promise once, at booking
--     time: target_weight_kg = portion fraction x nominal head weight.
--   * The distribution loop tops a booking up to that promise and never derives
--     the promise from an event's weight. The only remaining fallback is a
--     booking created before any nominal existed in a project that has never
--     slaughtered; it is documented as a bootstrap and is written once.
--   * Existing open bookings with no target are backfilled from the same rule.
--
-- No journal entry, no revenue recognition and no cash movement is added.

alter table public.livestock_project_profiles
  add column if not exists nominal_head_weight_kg numeric(12,3)
    check (nominal_head_weight_kg is null or nominal_head_weight_kg > 0);

comment on column public.livestock_project_profiles.nominal_head_weight_kg is
  'GF-031: the farm nominal net weight of one head in this project, used to fix a booking promise at booking time.';

alter table public.livestock_slaughter_bookings
  add column if not exists nominal_head_weight_kg numeric(12,3)
    check (nominal_head_weight_kg is null or nominal_head_weight_kg > 0);

-- A quarter is a quarter of a head, a half is half, a whole is the whole head.
create or replace function public.gf031_portion_fraction(p_portion text)
returns numeric language sql immutable set search_path=pg_catalog,public as $$
  select case upper(trim(coalesce(p_portion, '')))
           when 'QUARTER' then 0.25::numeric
           when 'HALF' then 0.5::numeric
           when 'WHOLE' then 1::numeric
         end;
$$;

-- The nominal net weight of one head in a project: what the farm stated, or the
-- average of the heads it has already slaughtered. Null only when neither
-- exists.
create or replace function public.gf031_nominal_head_weight(
  p_organization_id uuid, p_project_id uuid
) returns numeric language sql stable security definer
set search_path=pg_catalog,public as $$
  select coalesce(
    (select p.nominal_head_weight_kg
       from public.livestock_project_profiles p
      where p.organization_id = p_organization_id and p.project_id = p_project_id),
    (select round(sum(e.total_weight_kg) / nullif(sum(e.heads), 0), 3)
       from public.livestock_slaughter_events e
      where e.organization_id = p_organization_id and e.project_id = p_project_id)
  );
$$;

revoke all on function public.gf031_portion_fraction(text) from public, anon;
revoke all on function public.gf031_nominal_head_weight(uuid, uuid) from public, anon;

-- The farm states the nominal head weight for a project.
create function public.set_livestock_project_nominal_head_weight(
  p_organization_id uuid, p_project_id uuid,
  p_nominal_head_weight_kg numeric, p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_profile uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if char_length(v_key) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  if p_nominal_head_weight_kg is null or p_nominal_head_weight_kg <= 0 then
    raise exception 'nominal head weight must be positive';
  end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf031-nominal:' || v_key, 0
  ));
  select id into v_profile from public.livestock_project_profiles
   where organization_id = p_organization_id and project_id = p_project_id
   for update;
  if v_profile is null then
    raise exception 'the livestock project profile must exist before its nominal head weight';
  end if;
  update public.livestock_project_profiles
     set nominal_head_weight_kg = round(p_nominal_head_weight_kg, 3)
   where id = v_profile;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_NOMINAL_HEAD_WEIGHT_SET', 'livestock_project_profile', v_profile,
          jsonb_build_object('project_id', p_project_id,
                             'nominal_head_weight_kg', round(p_nominal_head_weight_kg, 3)));
  return v_profile;
end $$;

revoke all on function public.set_livestock_project_nominal_head_weight(uuid, uuid, numeric, text)
  from public, anon;
grant execute on function public.set_livestock_project_nominal_head_weight(uuid, uuid, numeric, text)
  to authenticated;

-- Bookings carry the promise from the moment they are made.
drop function if exists public.create_livestock_slaughter_booking(
  uuid, uuid, text, text, date, text, bigint, bigint, text, text);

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
  v_nominal numeric(12,3);
  v_target numeric(12,3);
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

  -- The promise: the portion's nominal share of one head, written once here.
  v_nominal := public.gf031_nominal_head_weight(p_organization_id, p_project_id);
  v_target := case when v_nominal is null then null
                   else round(v_nominal * public.gf031_portion_fraction(v_portion), 3) end;

  insert into public.livestock_slaughter_bookings(
    organization_id, project_id, customer_name, portion, booked_on, pricing_basis,
    price_minor_units, deposit_minor_units, currency, notes, created_by,
    idempotency_key, request_hash, nominal_head_weight_kg, target_weight_kg
  ) values (
    p_organization_id, p_project_id, trim(p_customer_name), v_portion, p_booked_on, v_basis,
    p_price_minor_units, v_deposit, v_currency, nullif(trim(p_notes), ''), v_actor, v_key, v_hash,
    v_nominal, v_target
  ) returning id into v_id;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_BOOKING_CREATED', 'livestock_slaughter_booking', v_id,
          jsonb_build_object('project_id', p_project_id, 'portion', v_portion, 'pricing_basis', v_basis,
                             'nominal_head_weight_kg', v_nominal, 'target_weight_kg', v_target));
  return v_id;
end $$;

revoke all on function public.create_livestock_slaughter_booking(
  uuid, uuid, text, text, date, text, bigint, bigint, text, text) from public, anon;
grant execute on function public.create_livestock_slaughter_booking(
  uuid, uuid, text, text, date, text, bigint, bigint, text, text) to authenticated;

-- Open bookings that were made before a nominal existed get the same promise.
update public.livestock_slaughter_bookings b
   set nominal_head_weight_kg = public.gf031_nominal_head_weight(b.organization_id, b.project_id),
       target_weight_kg = round(public.gf031_nominal_head_weight(b.organization_id, b.project_id)
                                * public.gf031_portion_fraction(b.portion), 3)
 where b.status = 'OPEN'
   and b.target_weight_kg is null
   and public.gf031_nominal_head_weight(b.organization_id, b.project_id) is not null;

-- The slaughter command tops a booking up to its promise and never moves it.
drop function if exists public.record_livestock_slaughter(
  uuid, uuid, uuid, integer, timestamptz, numeric, text, text[], text, text, numeric);

create function public.record_livestock_slaughter(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid,
  p_heads integer, p_effective_at timestamptz, p_total_weight_kg numeric,
  p_weight_basis text, p_animal_numbers text[], p_notes text,
  p_idempotency_key text, p_live_weight_kg numeric default null
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_basis text := coalesce(nullif(upper(trim(coalesce(p_weight_basis, ''))), ''), 'CARCASS');
  v_numbers text[];
  v_hash text;
  v_row record;
  v_event uuid;
  v_id uuid;
  v_current integer;
  v_capacity integer;
  v_available numeric(14,3);
  v_unit numeric(14,3);
  v_units integer;
  v_target numeric(12,3);
  v_need numeric(14,3);
  v_give numeric(14,3);
  v_total numeric(14,3);
  v_booking record;
  v_animal record;
  v_allocated integer := 0;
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
    array_to_string(v_numbers, ',') || '|' || coalesce(trim(p_notes), '') || '|' ||
    coalesce(p_live_weight_kg::text, '')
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
  if p_live_weight_kg is not null and p_live_weight_kg <= 0 then
    raise exception 'live slaughter weight must be positive';
  end if;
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
    idempotency_key, request_hash, live_weight_kg
  ) values (
    p_organization_id, p_project_id, p_cohort_id, v_event, p_effective_at, p_heads,
    p_total_weight_kg, v_basis, v_capacity, nullif(trim(p_notes), ''), v_actor,
    v_key, v_hash, p_live_weight_kg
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

  -- Distribution. The weight of this slaughter is the meat on the table. One
  -- share is a quarter of a head, so a share of this event weighs
  -- total_weight / capacity: a booking's share is a fraction of the head that
  -- actually served it, never a fixed number of kilograms. Every booking that
  -- still needs meat takes its need in booking order; a booking that only gets
  -- part of it becomes PARTIAL and keeps waiting for the next slaughter. What
  -- no booking took stays available (livestock_meat_stock_read).
  v_available := p_total_weight_kg;
  v_unit := p_total_weight_kg / v_capacity;
  for v_booking in
    select * from public.livestock_slaughter_bookings
     where organization_id = p_organization_id and project_id = p_project_id
       and status in ('OPEN', 'PARTIAL')
     order by booked_on, created_at, id
     for update
  loop
    exit when v_available <= 0;
    v_units := case v_booking.portion when 'QUARTER' then 1 when 'HALF' then 2 else 4 end;
    -- The promise is the booking's nominal share of one head, fixed when the
    -- booking was made. Which slaughter reaches the booking first only decides
    -- who supplies the kilograms, never how many kilograms were promised.
    v_target := coalesce(
      v_booking.target_weight_kg,
      round(public.gf031_nominal_head_weight(p_organization_id, p_project_id)
            * public.gf031_portion_fraction(v_booking.portion), 3)
    );
    continue when v_target is null;
    v_need := v_target - coalesce(v_booking.allocated_weight_kg, 0);
    continue when v_need <= 0;
    v_give := round(least(v_need, v_available), 3);
    exit when v_give <= 0;
    v_total := coalesce(v_booking.allocated_weight_kg, 0) + v_give;
    update public.livestock_slaughter_bookings
       set target_weight_kg = v_target,
           allocated_weight_kg = v_total,
           status = case when v_total >= v_target then 'ALLOCATED' else 'PARTIAL' end,
           slaughter_event_id = coalesce(slaughter_event_id, v_id),
           allocated_at = coalesce(allocated_at, now())
     where id = v_booking.id;
    insert into public.livestock_booking_allocations(
      organization_id, project_id, booking_id, slaughter_event_id, weight_kg, recorded_by
    ) values (
      p_organization_id, p_project_id, v_booking.id, v_id, v_give, v_actor
    );
    v_allocated := v_allocated + 1;
    v_available := v_available - v_give;
  end loop;

  insert into public.audit_events(
    organization_id, actor_id, event_type, entity_type, entity_id, payload
  ) values (
    p_organization_id, v_actor, 'LIVESTOCK_SLAUGHTER_RECORDED', 'livestock_cohort', p_cohort_id,
    jsonb_build_object('project_id', p_project_id, 'slaughter_event_id', v_id,
                       'heads', p_heads, 'allocated_bookings', v_allocated,
                       'available_weight_kg', round(greatest(v_available, 0), 3))
  );
  return v_id;
end $$;

revoke all on function public.record_livestock_slaughter(
  uuid, uuid, uuid, integer, timestamptz, numeric, text, text[], text, text, numeric) from public, anon;
grant execute on function public.record_livestock_slaughter(
  uuid, uuid, uuid, integer, timestamptz, numeric, text, text[], text, text, numeric) to authenticated;

comment on column public.livestock_slaughter_bookings.target_weight_kg is
  'GF-031: the booking promise, the portion fraction of the nominal net head weight, fixed at booking time and never derived from the slaughter that serves it.';
comment on column public.livestock_slaughter_bookings.nominal_head_weight_kg is
  'GF-031: the nominal net head weight the promise was computed from, kept so the promise can be explained later.';
