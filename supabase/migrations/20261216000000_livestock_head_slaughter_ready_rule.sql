-- Ready means the whole promise on the head cycle allocation path too.
--
-- gf030_allocate_slaughter marked a booking ALLOCATED as soon as it took its
-- share of whichever head went first. The owner decision is the other rule:
-- ALLOCATED only when the promised kilograms are covered, anything less stays
-- PARTIAL. This replaces that one function; no older migration is edited.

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
  v_currency text,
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
      v_take, v_weight, v_amount, coalesce(v_currency, v_booking.currency)
    );
    v_target_weight := coalesce(v_booking.target_weight_kg, round(v_unit_weight * v_booking.needed_units, 3));
    update public.livestock_slaughter_bookings
       set target_weight_kg = v_target_weight,
           allocated_units = coalesce(allocated_units, 0) + v_take,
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
