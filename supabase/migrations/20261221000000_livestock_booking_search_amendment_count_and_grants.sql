-- The booking search read model's missing column, and the two functions the
-- read models call.
--
-- Two gaps the pilot surfaced on a live project:
--
--   1. livestock_booking_search_read carries every column the bookings screen
--      reads except amendment_count. The screen asks for it (search-queries.ts,
--      animals-queries.ts) so the query is refused and the list comes back empty
--      instead of filtered. The booking read model already counts amendments the
--      same way, so this only adds the missing column; every other column keeps
--      its name, order and type.
--
--   2. local_date_at and agriculture_current_cycle_state are called by views
--      that run as the signed-in user (security_invoker=on), but no migration
--      hands authenticated EXECUTE on them, so a signed-in read of any view that
--      calls them is refused. The grants are re-asserted here, guarded, so a
--      replay that lost them repairs itself.
--
-- Everything here is idempotent: create or replace for the view, a to_regprocedure
-- loop for the grants. Nothing is dropped, no existing column changes, and no
-- money is touched.
--
-- The forward-upgrade replay applies this chain to a database where the livestock
-- register was never created (a finance-only install). There the read model has
-- nothing to describe: that is nothing to do, not a failure to report.
do $ba$
begin
  if to_regclass('public.livestock_slaughter_bookings') is null
     or to_regclass('public.livestock_booking_amendments') is null then
    raise notice 'livestock bookings absent: the booking search read model is not replaced';
    return;
  end if;

create or replace view public.livestock_booking_search_read with (security_invoker=on) as
select b.id, b.organization_id, b.project_id, b.customer_name,
       lower(b.customer_name) as customer_search_key,
       to_jsonb(b) ->> 'customer_phone' as customer_phone,
       to_jsonb(b) ->> 'customer_address' as customer_address,
       nullif(
         regexp_replace(
           regexp_replace(
             regexp_replace(coalesce(to_jsonb(b) ->> 'customer_phone', ''), '[^0-9]', '', 'g'),
             '^(00)?20', ''),
           '^0', ''),
         '') as customer_phone_search,
       b.portion, b.booked_on, b.pricing_basis, b.price_minor_units::text as price_minor_units,
       b.deposit_minor_units::text as deposit_minor_units, b.currency, b.status,
       b.slaughter_event_id, b.target_weight_kg::text as target_weight_kg,
       round(greatest(coalesce(b.target_weight_kg, 0) - coalesce(b.allocated_weight_kg, 0), 0), 3)::text
         as remaining_weight_kg,
       (select count(*) from public.livestock_booking_allocations a
         where a.booking_id = b.id and a.released_at is null)::integer as allocated_events,
       b.allocated_weight_kg::text as allocated_weight_kg, b.allocated_at,
       b.delivered_on, b.delivered_weight_kg::text as delivered_weight_kg,
       b.total_minor_units::text as total_minor_units,
       b.remaining_minor_units::text as remaining_minor_units,
       b.canceled_on, b.cancel_reason,
       b.deposit_disposition, b.deposit_disposition_note, b.notes, b.created_at,
       (b.booked_on = t.today) as booked_today,
       -- The promised date, when the booking has one. It arrives with the
       -- bookings work, so it is read off the row like the phone.
       case when (to_jsonb(b) ->> 'wanted_on') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
            then left(to_jsonb(b) ->> 'wanted_on', 10)::date end as wanted_on,
       -- Late: the customer is still waiting, and either the promised date has
       -- passed or, with no promised date, the booking is 7 days old or more.
       -- The case order keeps the row read off the seven-day rows, which are
       -- the ones a busy farm has most of.
       (b.status in ('OPEN', 'PARTIAL', 'ALLOCATED')
         and case when b.booked_on <= t.today - 7 then true
                  when (to_jsonb(b) ->> 'wanted_on') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
                    then left(to_jsonb(b) ->> 'wanted_on', 10)::date < t.today
                  else false end) as is_late,
       -- How many times the booking's terms were amended. The bookings screen
       -- prints it, and the booking read model already counts it the same way.
       (select count(*) from public.livestock_booking_amendments m
         where m.booking_id = b.id)::integer as amendment_count
from public.livestock_slaughter_bookings b
join (
  select o.id as organization_id, public.local_date_at(now(), o.timezone) as today
  from public.organizations o
) t on t.organization_id = b.organization_id;

  revoke all on public.livestock_booking_search_read from public, anon;
  grant select on public.livestock_booking_search_read to authenticated;
end $ba$;

-- ---------------------------------------------------------------------------
-- The functions the read models call, executable by the user who reads them.
--
-- Guarded by the function's own presence: a database that never created one of
-- them is left alone. Grants are idempotent, so re-running this file is a no-op.
-- ---------------------------------------------------------------------------

do $gr$
declare r record;
begin
  for r in
    select p.oid::regprocedure as signature
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('local_date_at', 'agriculture_current_cycle_state')
  loop
    execute format('revoke all on function %s from public, anon', r.signature);
    execute format('grant execute on function %s to authenticated', r.signature);
  end loop;
end $gr$;
