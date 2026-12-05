-- A unit means one head, so one allocation row is one unit everywhere.
--
-- Owner decision: the row's units column is 1 on every path (one row comes
-- from one slaughter event), and the event's allocated_units counts the rows,
-- not the sum of the shares. The shares a booking asked for stay where they
-- belong: in its portion and in needed_units. No older migration is edited.

create or replace function public.gf030_allocate_slaughter(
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
  v_target_weight numeric(14,3);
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
      1, v_weight, v_amount, coalesce(v_currency, v_booking.currency)
    );
    v_target_weight := coalesce(v_booking.target_weight_kg, round(v_unit_weight * v_booking.needed_units, 3));
    update public.livestock_slaughter_bookings
       set target_weight_kg = v_target_weight,
           allocated_units = coalesce(allocated_units, 0) + 1,
           allocated_weight_total_kg = coalesce(allocated_weight_total_kg, 0) + v_weight,
           allocated_weight_kg = coalesce(allocated_weight_kg, 0) + v_weight,
           allocated_at = now(),
           slaughter_event_id = coalesce(slaughter_event_id, p_slaughter_event_id),
           status = case when coalesce(allocated_weight_kg, 0) + v_weight >= v_target_weight
                         then 'ALLOCATED' else 'PARTIAL' end
     where id = v_booking.id;
    v_left := v_left - v_take;
  end loop;
  return v_left;
end $$;

create or replace view public.livestock_slaughter_events_read with (security_invoker=on) as
select
  s.id, s.organization_id, s.project_id, s.cohort_id, c.cohort_reference,
  s.effective_at, s.heads, s.total_weight_kg::text as total_weight_kg, s.weight_basis,
  s.capacity_units,
  least(s.capacity_units, al.rows_taken) as allocated_units,
  (s.capacity_units - least(s.capacity_units, al.rows_taken)) as unallocated_units,
  (select count(*) from public.livestock_animal_exits x where x.slaughter_event_id = s.id)::integer as animal_count,
  s.notes,
  round(coalesce(al.allocated_kg, 0), 3)::text as allocated_weight_kg,
  round(s.total_weight_kg - coalesce(al.allocated_kg, 0), 3)::text as available_weight_kg,
  s.live_weight_kg::text as live_weight_kg
from public.livestock_slaughter_events s
join public.livestock_cohorts c
  on (c.id, c.organization_id, c.project_id) = (s.cohort_id, s.organization_id, s.project_id)
cross join lateral (
  select count(a.id)::integer as rows_taken, coalesce(sum(a.weight_kg), 0) as allocated_kg
  from public.livestock_booking_allocations a
  where a.slaughter_event_id = s.id and a.released_at is null
) al;

revoke all on public.livestock_slaughter_events_read from public, anon;
grant select on public.livestock_slaughter_events_read to authenticated;
