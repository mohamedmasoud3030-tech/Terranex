-- GF-031 meets GF-030b: one promise rule, and bookings that carry contact details.
--
-- Two branches each replaced the two commands that decide a booking's promise:
--
--   * GF-031 (20261209020000) made the promise the portion's nominal share of a
--     head, fixed at booking time, so two simultaneous slaughters can no longer
--     promise the same whole booking 40 kg or 60 kg depending on which one
--     committed first.
--   * GF-030b (20261209040000) widened the booking with the customer phone,
--     address and wanted date, and 20261214000000 gave every allocation its own
--     units and amount.
--
-- Each branch's version of the command knew only its own rule, and the later
-- migrations run last, so the promise rule was the one that got overwritten:
-- create_livestock_slaughter_booking stopped writing a promise at all, and
-- record_livestock_slaughter fell back to deriving it from the event's weight.
-- Both commands are redefined here, at the end of the chain, with both rules.
--
-- No older migration is edited. No journal entry, revenue or cash movement is
-- added.



-- Open bookings made before a nominal existed get the same promise, once.
update public.livestock_slaughter_bookings b
   set nominal_head_weight_kg = public.gf031_nominal_head_weight(b.organization_id, b.project_id),
       target_weight_kg = round(public.gf031_nominal_head_weight(b.organization_id, b.project_id)
                                * public.gf031_portion_fraction(b.portion), 3)
 where b.status = 'OPEN'
   and b.target_weight_kg is null
   and public.gf031_nominal_head_weight(b.organization_id, b.project_id) is not null;

create or replace function public.create_livestock_slaughter_booking(
  p_organization_id uuid, p_project_id uuid, p_customer_name text, p_portion text,
  p_booked_on date, p_pricing_basis text, p_price_minor_units bigint,
  p_deposit_minor_units bigint, p_notes text, p_idempotency_key text,
  p_customer_phone text default null, p_customer_address text default null,
  p_wanted_on date default null
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_portion text := upper(trim(coalesce(p_portion, '')));
  v_basis text := upper(trim(coalesce(p_pricing_basis, '')));
  v_deposit bigint := coalesce(p_deposit_minor_units, 0);
  v_phone text := public.gf030_normalize_customer_phone(p_customer_phone);
  v_address text := nullif(trim(coalesce(p_customer_address, '')), '');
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
    v_deposit::text || '|' || coalesce(trim(p_notes), '') || '|' ||
    coalesce(v_phone, '') || '|' || coalesce(v_address, '') || '|' || coalesce(p_wanted_on::text, '')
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
  if v_phone is null and nullif(trim(coalesce(p_customer_phone, '')), '') is not null then
    raise exception 'invalid booking customer phone';
  end if;
  if v_address is not null and char_length(v_address) not between 2 and 300 then
    raise exception 'invalid booking customer address';
  end if;
  if p_wanted_on is not null and p_wanted_on < p_booked_on then
    raise exception 'booking wanted date precedes the booking date';
  end if;
  select reporting_currency into v_currency from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;

  -- GF-031: the promise is the portion's nominal share of one head, written once
  -- here and never derived from whichever slaughter reaches the booking first.
  v_nominal := public.gf031_nominal_head_weight(p_organization_id, p_project_id);
  v_target := case when v_nominal is null then null
                   else round(v_nominal * public.gf031_portion_fraction(v_portion), 3) end;

  insert into public.livestock_slaughter_bookings(
    organization_id, project_id, customer_name, portion, booked_on, pricing_basis,
    price_minor_units, deposit_minor_units, currency, notes, created_by,
    idempotency_key, request_hash, customer_phone, customer_address, wanted_on,
    nominal_head_weight_kg, target_weight_kg
  ) values (
    p_organization_id, p_project_id, trim(p_customer_name), v_portion, p_booked_on, v_basis,
    p_price_minor_units, v_deposit, v_currency, nullif(trim(p_notes), ''), v_actor, v_key, v_hash,
    v_phone, v_address, p_wanted_on, v_nominal, v_target
  ) returning id into v_id;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_BOOKING_CREATED', 'livestock_slaughter_booking', v_id,
          jsonb_build_object('project_id', p_project_id, 'portion', v_portion, 'pricing_basis', v_basis,
                             'has_phone', v_phone is not null, 'has_address', v_address is not null,
                             'nominal_head_weight_kg', v_nominal, 'target_weight_kg', v_target));
  return v_id;
end $$;

create or replace function public.record_livestock_slaughter(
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
  v_amount bigint;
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
    -- GF-031: the promise is the booking's nominal share of one head, fixed when
    -- the booking was made. Which slaughter reaches the booking first only
    -- decides who supplies the kilograms, never how many were promised.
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
           -- The recorded allocation, kept beside the promise: one row is one
           -- head, and the weight is what actually left.
           allocated_units = coalesce(allocated_units, 0) + 1,
           allocated_weight_total_kg = coalesce(allocated_weight_total_kg, 0) + v_give,
           status = case when v_total >= v_target then 'ALLOCATED' else 'PARTIAL' end,
           slaughter_event_id = coalesce(slaughter_event_id, v_id),
           allocated_at = coalesce(allocated_at, now())
     where id = v_booking.id;
    -- Every allocation carries a number: one row comes from one slaughter
    -- event, so it counts one head, and its value follows the booking's own
    -- pricing rule, never a second formula.
    v_amount := case
      when v_booking.pricing_basis = 'PER_KG'
        then round(v_booking.price_minor_units::numeric * v_give)::bigint
      else round(v_booking.price_minor_units::numeric * v_give / nullif(v_target, 0))::bigint
    end;
    if v_amount is null or v_amount <= 0 then
      raise exception 'allocation amount must be a positive number';
    end if;
    insert into public.livestock_booking_allocations(
      organization_id, project_id, booking_id, slaughter_event_id,
      units, weight_kg, amount_minor_units, currency, recorded_by
    ) values (
      p_organization_id, p_project_id, v_booking.id, v_id,
      1, v_give, v_amount, v_booking.currency, v_actor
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

create or replace function public.amend_livestock_slaughter_booking(
  p_organization_id uuid, p_project_id uuid, p_booking_id uuid,
  p_portion text default null, p_pricing_basis text default null,
  p_price_minor_units bigint default null, p_deposit_minor_units bigint default null,
  p_wanted_on date default null, p_clear_wanted_on boolean default false,
  p_customer_phone text default null, p_customer_address text default null,
  p_reason text default null, p_idempotency_key text default null
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_row public.livestock_slaughter_bookings;
  v_portion text;
  v_basis text;
  v_price bigint;
  v_deposit bigint;
  v_wanted date;
  v_phone text;
  v_address text;
  v_changed text[] := '{}';
  v_before jsonb;
  v_after jsonb;
  v_hash text;
  v_log record;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if char_length(v_key) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 2 and 500 then
    raise exception 'booking amendment reason required';
  end if;

  select * into v_row from public.livestock_slaughter_bookings
   where id = p_booking_id and organization_id = p_organization_id and project_id = p_project_id
   for update;
  if not found then raise exception 'livestock slaughter booking not found'; end if;

  v_hash := public.gf020_hash(
    p_booking_id::text || '|' || coalesce(p_portion, '') || '|' || coalesce(p_pricing_basis, '') || '|' ||
    coalesce(p_price_minor_units::text, '') || '|' || coalesce(p_deposit_minor_units::text, '') || '|' ||
    coalesce(p_wanted_on::text, '') || '|' || coalesce(p_clear_wanted_on, false)::text || '|' ||
    coalesce(p_customer_phone, '') || '|' || coalesce(p_customer_address, '') || '|' ||
    trim(coalesce(p_reason, ''))
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf030-amend:' || v_key, 0
  ));
  select * into v_log from public.livestock_booking_amendments
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_log.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_log.booking_id;
  end if;

  -- Only a booking with nothing allocated to it can be corrected. A booking
  -- that already took meat is frozen: cancel is the only way out, and cancel
  -- records the deposit decision and puts the meat back on the shelf.
  if v_row.status <> 'OPEN' then
    raise exception 'a livestock booking can only be amended while nothing is allocated to it (status %)', v_row.status;
  end if;
  if exists (select 1 from public.livestock_booking_allocations a where a.booking_id = v_row.id) then
    raise exception 'a livestock booking that took meat cannot be amended; cancel it instead';
  end if;

  v_portion := nullif(upper(trim(coalesce(p_portion, ''))), '');
  if v_portion is not null and v_portion not in ('QUARTER', 'HALF', 'WHOLE') then
    raise exception 'invalid booking portion';
  end if;
  v_basis := nullif(upper(trim(coalesce(p_pricing_basis, ''))), '');
  if v_basis is not null and v_basis not in ('PER_PORTION', 'PER_KG') then
    raise exception 'invalid booking pricing basis';
  end if;

  v_portion := coalesce(v_portion, v_row.portion);
  v_basis := coalesce(v_basis, v_row.pricing_basis);
  v_price := coalesce(p_price_minor_units, v_row.price_minor_units);
  v_deposit := coalesce(p_deposit_minor_units, v_row.deposit_minor_units);
  if v_price is null or v_price <= 0 then raise exception 'booking price must be positive'; end if;
  if v_deposit < 0 then raise exception 'booking deposit cannot be negative'; end if;
  if v_basis = 'PER_PORTION' and v_deposit > v_price then
    raise exception 'booking deposit exceeds the booking price';
  end if;

  v_wanted := case
    when coalesce(p_clear_wanted_on, false) then null
    else coalesce(p_wanted_on, v_row.wanted_on)
  end;
  if v_wanted is not null and v_wanted < v_row.booked_on then
    raise exception 'booking wanted date precedes the booking date';
  end if;

  v_phone := case
    when p_customer_phone is null then v_row.customer_phone
    when trim(p_customer_phone) = '' then null
    else public.gf030_normalize_customer_phone(p_customer_phone)
  end;
  if v_phone is null and nullif(trim(coalesce(p_customer_phone, '')), '') is not null then
    raise exception 'invalid booking customer phone';
  end if;
  v_address := case
    when p_customer_address is null then v_row.customer_address
    when trim(p_customer_address) = '' then null
    else trim(p_customer_address)
  end;
  if v_address is not null and char_length(v_address) not between 2 and 300 then
    raise exception 'invalid booking customer address';
  end if;

  v_before := jsonb_build_object(
    'portion', v_row.portion, 'pricing_basis', v_row.pricing_basis,
    'price_minor_units', v_row.price_minor_units::text,
    'deposit_minor_units', v_row.deposit_minor_units::text,
    'wanted_on', v_row.wanted_on, 'customer_phone', v_row.customer_phone,
    'customer_address', v_row.customer_address
  );
  v_after := jsonb_build_object(
    'portion', v_portion, 'pricing_basis', v_basis,
    'price_minor_units', v_price::text, 'deposit_minor_units', v_deposit::text,
    'wanted_on', v_wanted, 'customer_phone', v_phone, 'customer_address', v_address
  );

  if v_before = v_after then
    return v_row.id;
  end if;

  select coalesce(array_agg(e.key order by e.key), '{}')
    into v_changed
    from jsonb_each(v_after) e
   where e.value is distinct from (v_before -> e.key);

  -- The guard reads this flag; it is local to the transaction and turned off
  -- again immediately, so no other statement can ride on it.
  perform set_config('gf030.amend', 'on', true);
  update public.livestock_slaughter_bookings
     set portion = v_portion, pricing_basis = v_basis, price_minor_units = v_price,
         deposit_minor_units = v_deposit, wanted_on = v_wanted,
         customer_phone = v_phone, customer_address = v_address
   where id = v_row.id;

  -- GF-031: the promise is the portion's share of the nominal head weight, so a
  -- booking that changes its portion re-fixes its promise here. The guards above
  -- already refuse an amendment once the booking took meat, so nothing that was
  -- allocated is ever re-promised.
  if v_row.portion <> v_portion then
    update public.livestock_slaughter_bookings b
       set nominal_head_weight_kg = public.gf031_nominal_head_weight(p_organization_id, p_project_id),
           target_weight_kg = case
             when public.gf031_nominal_head_weight(p_organization_id, p_project_id) is null then null
             else round(public.gf031_nominal_head_weight(p_organization_id, p_project_id)
                        * public.gf031_portion_fraction(v_portion), 3)
           end
     where b.id = v_row.id;
  end if;
  perform set_config('gf030.amend', 'off', true);

  insert into public.livestock_booking_amendments(
    organization_id, project_id, booking_id, changed_fields, before_values, after_values,
    reason, amended_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, v_row.id, v_changed, v_before, v_after,
    trim(p_reason), v_actor, v_key, v_hash
  );

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_BOOKING_AMENDED', 'livestock_slaughter_booking', v_row.id,
          jsonb_build_object('project_id', p_project_id, 'changed_fields', v_changed,
                             'before', v_before, 'after', v_after));
  return v_row.id;
end $$;
