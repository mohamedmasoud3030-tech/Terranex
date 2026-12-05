-- Every allocation carries its own number.
--
-- The head cycle branch created livestock_booking_allocations with units and
-- amount_minor_units NOT NULL; the booking workflow inserts weight only, so
-- the two could not run together. Owner decision: no blind allocation. One row
-- is one slaughter event, so it counts one head, and its value follows the
-- booking's own pricing rule (per kilogram: weight times price; per portion:
-- the delivered share of the promised weight times the portion price). The sum
-- of a booking's allocations therefore equals its value, up to rounding.
--
-- This replaces record_livestock_slaughter only; no older migration is edited.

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
    v_target := coalesce(v_booking.target_weight_kg, round(v_unit * v_units, 3));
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
