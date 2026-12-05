-- Delivery is refused by the command, not by the state guard.
--
-- The head cycle guard only allowed DELIVERED from ALLOCATED, so delivering a
-- booking that is still OPEN or PARTIAL raised a raw transition error before
-- the command could say "only an allocated booking can be delivered". The
-- business rule still holds: deliver_livestock_slaughter_booking refuses it.
-- This widens the guard's allowed transitions only; nothing else changes.

create or replace function public.gf030_booking_state_guard() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  if old.status <> new.status then
    if not (
      (old.status = 'OPEN' and new.status in ('PARTIAL', 'ALLOCATED', 'DELIVERED', 'CANCELED'))
      or (old.status = 'PARTIAL' and new.status in ('PARTIAL', 'ALLOCATED', 'DELIVERED', 'CANCELED'))
      or (old.status = 'ALLOCATED' and new.status in ('DELIVERED', 'CANCELED'))
    ) then
      raise exception 'illegal livestock booking transition % -> %', old.status, new.status;
    end if;
  end if;
  if old.allocated_units is not null and new.allocated_units is not null
     and new.allocated_units < old.allocated_units then
    raise exception 'livestock booking received shares cannot decrease';
  end if;
  if new.status = 'DELIVERED' and old.status <> 'DELIVERED'
     and new.slaughter_event_id is null then
    raise exception 'a booking cannot be delivered before a slaughter';
  end if;
  return new;
end $$;
