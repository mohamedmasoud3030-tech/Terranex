-- One open booking per customer, date and portion.
--
-- The RPC already dedupes the same logical attempt through its idempotency key.
-- This guard covers the other case: a second attempt after the page was
-- refreshed (new key, same booking), which used to leave two identical
-- bookings for the same customer. A canceled booking releases the slot.

create unique index if not exists livestock_slaughter_bookings_unique_open_slot
  on public.livestock_slaughter_bookings (
    organization_id,
    project_id,
    lower(btrim(customer_name)),
    booked_on,
    portion
  )
  where status <> 'CANCELED';

create function public.gf029_booking_duplicate_guard() returns trigger
language plpgsql
set search_path=pg_catalog,public as $$
declare
  v_existing uuid;
begin
  select id into v_existing
    from public.livestock_slaughter_bookings
   where organization_id = new.organization_id
     and project_id = new.project_id
     and lower(btrim(customer_name)) = lower(btrim(new.customer_name))
     and booked_on = new.booked_on
     and portion = new.portion
     and status <> 'CANCELED'
   limit 1;
  if v_existing is not null then
    raise exception 'duplicate livestock booking';
  end if;
  return new;
end $$;

create trigger livestock_slaughter_bookings_duplicate_guard
  before insert on public.livestock_slaughter_bookings
  for each row execute function public.gf029_booking_duplicate_guard();

comment on function public.gf029_booking_duplicate_guard() is
  'Rejects a second open booking for the same customer, date and portion.';
