-- One shape for livestock_slaughter_bookings_read, now that three branches
-- have each replaced it.
--
--   1. the head cycle branch renamed the promise columns to units
--      (needed_units / allocated_units / allocated_weight_total_kg /
--      delivered_units);
--   2. the booking workflow kept the weight columns and added the deposit and
--      allocation-count columns;
--   3. the booking amendment branch added the customer contact details, the
--      wanted date and the amendment count.
--
-- The consolidation migration (20261213000000) merged the first two. It was
-- written before the amendment branch existed, so it dropped the contact
-- columns, and every reader of them failed. None of the three sets replaces
-- another: the promise in kilograms never shrinks to what one head gave, the
-- units say what the allocation recorded, and the contact details are what the
-- customer told us when the booking was taken. So the view exposes all of them.
--
-- The view is dropped and recreated here, at the end of the chain, rather than
-- editing any migration that has already been applied.

drop view if exists public.livestock_slaughter_bookings_read;

create view public.livestock_slaughter_bookings_read with (security_invoker=on) as
select
  b.id, b.organization_id, b.project_id, b.customer_name, b.portion, b.booked_on,
  b.pricing_basis, b.price_minor_units::text as price_minor_units,
  b.deposit_minor_units::text as deposit_minor_units, b.currency, b.status,
  b.slaughter_event_id, b.allocated_weight_kg::text as allocated_weight_kg, b.allocated_at,
  b.delivered_on, b.delivered_weight_kg::text as delivered_weight_kg,
  b.total_minor_units::text as total_minor_units,
  b.remaining_minor_units::text as remaining_minor_units,
  b.canceled_on, b.cancel_reason, b.notes, b.created_at,
  -- The customer's promise, in kilograms.
  b.target_weight_kg::text as target_weight_kg,
  round(greatest(coalesce(b.target_weight_kg, 0) - coalesce(b.allocated_weight_kg, 0), 0), 3)::text
    as remaining_weight_kg,
  -- What the allocation recorded, in shares and real weight.
  b.needed_units, b.allocated_units,
  b.allocated_weight_total_kg::text as allocated_weight_total_kg,
  b.delivered_units,
  -- Deposit handling and how many allocations are still held.
  b.deposit_disposition, b.deposit_disposition_note,
  (select count(*) from public.livestock_booking_allocations a
    where a.booking_id = b.id and a.released_at is null)::integer as allocated_events,
  -- The contact details and the wanted date from the amendment branch.
  b.customer_phone, b.customer_address, b.wanted_on,
  (select count(*) from public.livestock_booking_amendments m
    where m.booking_id = b.id)::integer as amendment_count
from public.livestock_slaughter_bookings b;

revoke all on public.livestock_slaughter_bookings_read from public, anon;
grant select on public.livestock_slaughter_bookings_read to authenticated;
