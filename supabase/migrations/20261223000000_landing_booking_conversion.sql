-- Turning a landing request into a real booking, once, and recording that it happened.
--
-- The public landing page saves requests in public.landing_bookings through the
-- restricted landing_writer role, and list_landing_bookings lets a member read
-- the pending ones. Nothing could mark one as handled, so a request the owner
-- had already booked stayed in the inbox for ever and was booked twice by
-- accident.
--
-- This adds the three columns that record the conversion and one function that
-- sets them. The function is the only app write path to that table; the landing
-- keeps its insert-only role and nothing public is opened.

-- The forward-upgrade replay applies this chain to a database that never had a
-- landing page (a finance-only install). There the request table has nothing to
-- record a conversion on: that is nothing to do, not a failure to report.
do $lc$
begin
  if to_regclass('public.landing_bookings') is null then
    raise notice 'landing bookings absent: the conversion columns are not added';
    return;
  end if;

  alter table public.landing_bookings
    add column if not exists converted_booking_id uuid,
    add column if not exists converted_at timestamptz,
    add column if not exists converted_by uuid;
end $lc$;

create or replace function public.mark_landing_booking_converted(
  p_organization_id uuid, p_project_id uuid,
  p_landing_booking_id uuid, p_booking_id uuid
) returns void
language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_status text;
  v_existing uuid;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);

  select l.status, l.converted_booking_id into v_status, v_existing
  from public.landing_bookings l
  where l.id = p_landing_booking_id
  for update;
  if not found then raise exception 'landing booking not found'; end if;

  -- Idempotent for the same booking, refused for a different one: a request
  -- becomes exactly one booking, and a retry after a dropped response is safe.
  if v_status = 'converted' then
    if v_existing is not distinct from p_booking_id then return; end if;
    raise exception 'landing booking already converted to another booking';
  end if;

  if not exists (
    select 1 from public.livestock_slaughter_bookings b
    where b.id = p_booking_id
      and b.organization_id = p_organization_id
      and b.project_id = p_project_id
  ) then
    raise exception 'booking not found in project';
  end if;

  update public.landing_bookings
     set status = 'converted',
         converted_booking_id = p_booking_id,
         converted_at = now(),
         converted_by = auth.uid()
   where id = p_landing_booking_id;
end $$;

revoke all on function public.mark_landing_booking_converted(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.mark_landing_booking_converted(uuid, uuid, uuid, uuid) to authenticated;

comment on function public.mark_landing_booking_converted(uuid, uuid, uuid, uuid) is
  'Marks a landing booking request as converted to one real booking. Idempotent for the same booking, refused for a second one.';
