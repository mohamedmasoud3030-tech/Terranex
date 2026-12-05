-- GF-030 — Realistic slaughter-to-booking workflow.
--
-- The first version allocated whole shares first-come-first-served and stopped
-- at the first booking that did not fit. That is not how the farm works: the
-- butcher slaughters the heads he has, gives every booking its share in booking
-- order, and a booking that only got part of its share keeps waiting for the
-- next slaughter. A head can also cover bookings that were made on different
-- days.
--
-- What changes here, all additive on top of GF-029:
--   * Booking lifecycle becomes OPEN -> PARTIAL -> ALLOCATED -> DELIVERED, with
--     CANCELED reachable from any open state. PARTIAL is a booking that has
--     part of its share and still needs more; ALLOCATED is a booking whose
--     whole share is on hand and is ready for the customer.
--   * Every allocation is written as a row in livestock_booking_allocations,
--     so the meat that left the scale can always be traced to the booking it
--     went to, and back when a booking is canceled.
--   * Meat that no booking took stays on the books as available stock
--     (livestock_meat_stock_read) instead of disappearing with the event.
--   * The booking's share is a fraction of the head that actually served it:
--     a half is half the net weight of the head being slaughtered, not a fixed
--     number of kilograms. The share of the head that first served the booking
--     is stored as target_weight_kg and is what a split booking is topped up
--     to, so a customer is never promised more than one animal's share.
--     The actual kilograms handed over are recorded per booking and per
--     slaughter in livestock_booking_allocations.
--   * A canceled booking records what happens to the deposit as a decision,
--     with no money movement of any kind.
--   * Slaughter keeps the weight after slaughter as the distribution weight and
--     stores the live weight separately when the farm knows it.
--   * A transition guard refuses any move that is not in the lifecycle, so a
--     delivery before slaughter, or a booking that goes backwards, is refused
--     by the database and not only by the screen.
--
-- No journal entry, no revenue recognition and no cash movement is added here.
-- Mohamed decided (Dec 5) that a slaughter sale collection is revenue. That
-- recognition belongs to the accounting command that owns the money path; this
-- workflow only fixes the delivery amount and the remaining balance, so the two
-- can never post twice for the same delivery.

-- ---------------------------------------------------------------------------
-- 1. Booking lifecycle: PARTIAL, the share target, and the deposit decision.
-- ---------------------------------------------------------------------------
alter table public.livestock_slaughter_bookings
  drop constraint if exists livestock_slaughter_bookings_status_check;
alter table public.livestock_slaughter_bookings
  drop constraint if exists livestock_booking_status_shape;

alter table public.livestock_slaughter_bookings
  add column if not exists target_weight_kg numeric(12,3)
    check (target_weight_kg is null or target_weight_kg > 0),
  add column if not exists deposit_disposition text default 'KEPT_BY_FARM'
    check (deposit_disposition is null or deposit_disposition in ('RETURN_TO_CUSTOMER', 'KEPT_BY_FARM', 'UNDECIDED')),
  add column if not exists deposit_disposition_note text
    check (deposit_disposition_note is null or char_length(trim(deposit_disposition_note)) between 2 and 500);

-- Existing allocations already carry the weight that was handed to the
-- booking; that is its share.
update public.livestock_slaughter_bookings
   set target_weight_kg = allocated_weight_kg
 where status = 'ALLOCATED' and target_weight_kg is null and allocated_weight_kg is not null;

alter table public.livestock_slaughter_bookings
  add constraint livestock_slaughter_bookings_status_check
    check (status in ('OPEN', 'PARTIAL', 'ALLOCATED', 'DELIVERED', 'CANCELED')),
  add constraint livestock_booking_status_shape check (
    case status
      when 'OPEN' then slaughter_event_id is null and delivered_on is null and allocated_weight_kg is null
      when 'PARTIAL' then slaughter_event_id is not null and delivered_on is null
        and allocated_weight_kg is not null and target_weight_kg is not null
        and allocated_weight_kg < target_weight_kg
      when 'ALLOCATED' then slaughter_event_id is not null and delivered_on is null
        and allocated_weight_kg is not null and target_weight_kg is not null
        and allocated_weight_kg >= target_weight_kg
      when 'DELIVERED' then slaughter_event_id is not null and delivered_on is not null
        and total_minor_units is not null and remaining_minor_units is not null
      else canceled_on is not null and delivered_on is null
    end
  );

-- ---------------------------------------------------------------------------
-- 2. The allocation ledger: what each slaughter gave each booking.
-- ---------------------------------------------------------------------------
create table if not exists public.livestock_booking_allocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  booking_id uuid not null,
  slaughter_event_id uuid not null,
  weight_kg numeric(12,3) not null check (weight_kg > 0),
  allocated_at timestamptz not null default now(),
  released_at timestamptz,
  release_reason text check (release_reason is null or char_length(trim(release_reason)) between 2 and 500),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  unique (booking_id, slaughter_event_id),
  check ((released_at is null) = (release_reason is null)),
  foreign key (booking_id, organization_id, project_id)
    references public.livestock_slaughter_bookings(id, organization_id, project_id) on delete restrict,
  foreign key (slaughter_event_id, organization_id, project_id)
    references public.livestock_slaughter_events(id, organization_id, project_id) on delete restrict
);
create index if not exists livestock_booking_allocations_event_idx
  on public.livestock_booking_allocations(slaughter_event_id, released_at);
create index if not exists livestock_booking_allocations_booking_idx
  on public.livestock_booking_allocations(booking_id, released_at);

alter table public.livestock_booking_allocations enable row level security;
alter table public.livestock_booking_allocations force row level security;
drop policy if exists livestock_booking_allocations_read on public.livestock_booking_allocations;
create policy livestock_booking_allocations_read on public.livestock_booking_allocations
  for select to authenticated using (public.is_active_member(organization_id));
revoke all on public.livestock_booking_allocations from public, anon, authenticated;
grant select on public.livestock_booking_allocations to authenticated;

-- An allocation row is written once. It is never edited; a cancel stamps the
-- release, so the history of what the booking took stays readable.
create or replace function public.gf030_allocation_immutable() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'livestock booking allocations cannot be deleted';
  end if;
  if (new.organization_id, new.project_id, new.booking_id, new.slaughter_event_id,
      new.weight_kg, new.recorded_by)
     is distinct from
     (old.organization_id, old.project_id, old.booking_id, old.slaughter_event_id,
      old.weight_kg, old.recorded_by) then
    raise exception 'livestock booking allocations are immutable';
  end if;
  if old.released_at is not null and new.released_at is distinct from old.released_at then
    raise exception 'a released livestock allocation cannot be released twice';
  end if;
  return new;
end $$;
drop trigger if exists livestock_booking_allocations_no_change on public.livestock_booking_allocations;
create trigger livestock_booking_allocations_no_change
  before update or delete on public.livestock_booking_allocations
  for each row execute function public.gf030_allocation_immutable();

-- ---------------------------------------------------------------------------
-- 3. Slaughter: carcass weight is the distribution weight, live weight is kept
--    separately when the farm knows it.
-- ---------------------------------------------------------------------------
alter table public.livestock_slaughter_events
  add column if not exists live_weight_kg numeric(12,3)
    check (live_weight_kg is null or live_weight_kg > 0);

-- ---------------------------------------------------------------------------
-- 4. The transition guard: only the lifecycle's moves are possible.
-- ---------------------------------------------------------------------------
create or replace function public.gf030_booking_transition_guard() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  if old.status = new.status then
    if new.allocated_weight_kg is not null and old.allocated_weight_kg is not null
       and new.allocated_weight_kg < old.allocated_weight_kg then
      raise exception 'a livestock booking allocation cannot shrink';
    end if;
    return new;
  end if;
  if not (
    (old.status = 'OPEN' and new.status in ('PARTIAL', 'ALLOCATED', 'CANCELED'))
    or (old.status = 'PARTIAL' and new.status in ('ALLOCATED', 'CANCELED'))
    or (old.status = 'ALLOCATED' and new.status in ('DELIVERED', 'CANCELED'))
  ) then
    raise exception 'livestock booking cannot move from % to %', old.status, new.status;
  end if;
  if new.status in ('PARTIAL', 'ALLOCATED') and new.slaughter_event_id is null then
    raise exception 'a livestock booking cannot be allocated without a slaughter';
  end if;
  if new.status = 'ALLOCATED'
     and (new.target_weight_kg is null or new.allocated_weight_kg < new.target_weight_kg) then
    raise exception 'a livestock booking is ready only when its whole share is allocated';
  end if;
  if new.status = 'PARTIAL'
     and (new.target_weight_kg is null or new.allocated_weight_kg >= new.target_weight_kg) then
    raise exception 'a partial livestock booking must still be short of its share';
  end if;
  if new.status = 'DELIVERED' and new.delivered_on is null then
    raise exception 'a livestock delivery needs a delivery date';
  end if;
  if new.status = 'CANCELED' and new.canceled_on is null then
    raise exception 'a canceled livestock booking needs a cancel date';
  end if;
  return new;
end $$;
drop trigger if exists livestock_slaughter_bookings_transition_guard on public.livestock_slaughter_bookings;
create trigger livestock_slaughter_bookings_transition_guard
  before update on public.livestock_slaughter_bookings
  for each row execute function public.gf030_booking_transition_guard();

-- ---------------------------------------------------------------------------
-- 5. Slaughter command: distribute by weight, in booking order, to every
--    booking that still needs meat, and leave the rest as available stock.
-- ---------------------------------------------------------------------------
drop function if exists public.record_livestock_slaughter(
  uuid, uuid, uuid, integer, timestamptz, numeric, text, text[], text, text);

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
    v_target := coalesce(v_booking.target_weight_kg, round(v_unit * v_units, 3));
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

-- ---------------------------------------------------------------------------
-- 6. Cancel: the booking closes, its meat goes back to available stock, and the
--    deposit's fate is recorded as a decision. No money moves.
-- ---------------------------------------------------------------------------
drop function if exists public.cancel_livestock_slaughter_booking(uuid, uuid, uuid, text);

create function public.cancel_livestock_slaughter_booking(
  p_organization_id uuid, p_project_id uuid, p_booking_id uuid, p_reason text,
  p_deposit_disposition text default 'KEPT_BY_FARM',
  p_deposit_disposition_note text default null
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_row record;
  v_disposition text := coalesce(nullif(upper(trim(coalesce(p_deposit_disposition, ''))), ''), 'KEPT_BY_FARM');
  v_released numeric(14,3);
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
  if v_disposition not in ('RETURN_TO_CUSTOMER', 'KEPT_BY_FARM', 'UNDECIDED') then
    raise exception 'invalid deposit disposition';
  end if;
  -- The default is the farm keeps the deposit; the owner can pick another
  -- outcome for this booking, and either way nothing moves but the record.

  -- Meat that was handed to this booking returns to the available stock.
  with released as (
    update public.livestock_booking_allocations
       set released_at = now(), release_reason = 'canceled booking'
     where booking_id = v_row.id and released_at is null
    returning weight_kg
  )
  select coalesce(sum(weight_kg), 0) into v_released from released;

  update public.livestock_slaughter_bookings
     set status = 'CANCELED', canceled_on = current_date, cancel_reason = trim(p_reason),
         deposit_disposition = v_disposition,
         deposit_disposition_note = nullif(trim(p_deposit_disposition_note), '')
   where id = v_row.id;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_BOOKING_CANCELED', 'livestock_slaughter_booking', v_row.id,
          jsonb_build_object('project_id', p_project_id, 'was', v_row.status,
                             'deposit_minor_units', v_row.deposit_minor_units,
                             'deposit_disposition', v_disposition,
                             'released_weight_kg', v_released));
  return v_row.id;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Read models.
-- ---------------------------------------------------------------------------
create or replace view public.livestock_slaughter_events_read with (security_invoker=on) as
select
  s.id, s.organization_id, s.project_id, s.cohort_id, c.cohort_reference,
  s.effective_at, s.heads, s.total_weight_kg::text as total_weight_kg, s.weight_basis,
  s.capacity_units,
  least(s.capacity_units, greatest(round(coalesce(al.allocated_kg, 0) / (s.total_weight_kg / s.capacity_units)), 0))::integer
    as allocated_units,
  (s.capacity_units - least(s.capacity_units,
    greatest(round(coalesce(al.allocated_kg, 0) / (s.total_weight_kg / s.capacity_units)), 0)))::integer
    as unallocated_units,
  (select count(*) from public.livestock_animal_exits x where x.slaughter_event_id = s.id)::integer as animal_count,
  s.notes,
  round(coalesce(al.allocated_kg, 0), 3)::text as allocated_weight_kg,
  round(s.total_weight_kg - coalesce(al.allocated_kg, 0), 3)::text as available_weight_kg,
  s.live_weight_kg::text as live_weight_kg
from public.livestock_slaughter_events s
join public.livestock_cohorts c
  on (c.id, c.organization_id, c.project_id) = (s.cohort_id, s.organization_id, s.project_id)
cross join lateral (
  select coalesce(sum(a.weight_kg), 0) as allocated_kg
  from public.livestock_booking_allocations a
  where a.slaughter_event_id = s.id and a.released_at is null
) al;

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
  b.target_weight_kg::text as target_weight_kg,
  round(greatest(coalesce(b.target_weight_kg, 0) - coalesce(b.allocated_weight_kg, 0), 0), 3)::text
    as remaining_weight_kg,
  b.deposit_disposition, b.deposit_disposition_note,
  (select count(*) from public.livestock_booking_allocations a
    where a.booking_id = b.id and a.released_at is null)::integer as allocated_events
from public.livestock_slaughter_bookings b;

-- Meat on the books: what was slaughtered, what bookings hold, what is still
-- available to sell.
create or replace view public.livestock_meat_stock_read with (security_invoker=on) as
select
  s.organization_id,
  s.project_id,
  round(sum(s.total_weight_kg), 3)::text as slaughtered_weight_kg,
  round(sum(coalesce(al.allocated_kg, 0)), 3)::text as booked_weight_kg,
  round(sum(s.total_weight_kg) - sum(coalesce(al.allocated_kg, 0)), 3)::text as available_weight_kg,
  round(sum(coalesce(al.released_kg, 0)), 3)::text as released_weight_kg
from public.livestock_slaughter_events s
cross join lateral (
  select
    sum(a.weight_kg) filter (where a.released_at is null) as allocated_kg,
    sum(a.weight_kg) filter (where a.released_at is not null) as released_kg
  from public.livestock_booking_allocations a
  where a.slaughter_event_id = s.id
) al
group by s.organization_id, s.project_id;

-- ---------------------------------------------------------------------------
-- 8. Grants. Same rule as GF-029: default deny, members read, commands through
--    the RPCs only.
-- ---------------------------------------------------------------------------
revoke all on
  public.livestock_slaughter_events_read, public.livestock_slaughter_bookings_read,
  public.livestock_meat_stock_read
from public, anon;
grant select on
  public.livestock_slaughter_events_read, public.livestock_slaughter_bookings_read,
  public.livestock_meat_stock_read
to authenticated;

revoke all on function public.gf030_allocation_immutable(), public.gf030_booking_transition_guard()
from public, anon, authenticated;

revoke all on function
  public.record_livestock_slaughter(uuid,uuid,uuid,integer,timestamptz,numeric,text,text[],text,text,numeric),
  public.cancel_livestock_slaughter_booking(uuid,uuid,uuid,text,text,text)
from public, anon;
grant execute on function
  public.record_livestock_slaughter(uuid,uuid,uuid,integer,timestamptz,numeric,text,text[],text,text,numeric),
  public.cancel_livestock_slaughter_booking(uuid,uuid,uuid,text,text,text)
to authenticated;

comment on table public.livestock_booking_allocations is
  'GF-030: each slaughter allocation to each booking, in kg. Released rows stay readable; the stock view ignores them.';
comment on column public.livestock_slaughter_bookings.target_weight_kg is
  'GF-030: the booking share, taken from the net weight of the head that first served it (portion fraction of that head).';
comment on column public.livestock_slaughter_bookings.deposit_disposition is
  'GF-030: what the farm decided about the deposit on cancel. Default is the farm keeps it; a record only, no money moves.';
comment on view public.livestock_meat_stock_read is
  'GF-030: meat that no booking holds stays available to sell instead of disappearing with the slaughter.';
