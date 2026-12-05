-- One shape for livestock_slaughter_bookings_read.
--
-- Two unmerged branches each replaced this view: the head cycle branch renamed
-- the promise columns to units (needed_units / allocated_units /
-- allocated_weight_total_kg / delivered_units), and the booking workflow kept
-- the weight columns (target_weight_kg / remaining_weight_kg) and added the
-- deposit and allocation-count columns. PostgreSQL refuses to rename a view
-- column through create or replace, so the second branch failed to apply at
-- all once the first was in place.
--
-- The two sets are not alternatives. target_weight_kg is what the customer was
-- promised in kilograms and never shrinks to what one head gave; allocated
-- units and allocated weight are what the allocation actually recorded. So the
-- view exposes both, and every reader keeps working.
--
-- The view is dropped and recreated here, in a new migration, rather than
-- editing either older migration.

drop view if exists public.livestock_slaughter_bookings_read;

create view public.livestock_slaughter_bookings_read with (security_invoker = true) as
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
    where a.booking_id = b.id and a.released_at is null)::integer as allocated_events
from public.livestock_slaughter_bookings b;

revoke all on public.livestock_slaughter_bookings_read from public, anon;
grant select on public.livestock_slaughter_bookings_read to authenticated;
