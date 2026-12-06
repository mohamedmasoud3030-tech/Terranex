-- The booking search and the booking counts read the booking's own columns.
--
-- 20261220000000 built both read models before the booking table owned the
-- customer's contact details and the promised date, so it read them off the row
-- as JSON (to_jsonb(b) ->> 'customer_phone'): about 11 us per booking, and 55 ms
-- for a phone search over 5,000 bookings. 20261209040000 put customer_phone,
-- customer_address and wanted_on on the table itself, so both views read the
-- columns directly and a trigram index makes the phone search an index scan.
--
-- The columns, their names, their order and their types are unchanged; only how
-- the values are read changes, so every screen that reads these views is
-- unaffected. The lateness rule is the same one: a waiting booking is late when
-- its promised date has passed, or, with no promised date, when it is 7 days
-- old or more.
--
-- The forward-upgrade replay applies this chain to a database where the
-- livestock register was never created (a finance-only install). There the read
-- models have nothing to describe: that is nothing to do, not a failure.
do $dc$
begin
  if to_regclass('public.livestock_slaughter_bookings') is null
     or to_regclass('public.livestock_booking_amendments') is null then
    raise notice 'livestock bookings absent: the booking read models are not replaced';
    return;
  end if;

create or replace view public.livestock_booking_search_read with (security_invoker=on) as
select b.id, b.organization_id, b.project_id, b.customer_name,
       lower(b.customer_name) as customer_search_key,
       b.customer_phone, b.customer_address,
       nullif(
         regexp_replace(
           regexp_replace(
             regexp_replace(coalesce(b.customer_phone, ''), '[^0-9]', '', 'g'),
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
       b.wanted_on,
       -- Late: the customer is still waiting, and either the promised date has
       -- passed or, with no promised date, the booking is 7 days old or more.
       -- The case order keeps the row read off the seven-day rows, which are
       -- the ones a busy farm has most of.
       (b.status in ('OPEN', 'PARTIAL', 'ALLOCATED')
         and case when b.booked_on <= t.today - 7 then true
                  when b.wanted_on is not null then b.wanted_on < t.today
                  else false end) as is_late,
       -- 20261221000000 put amendment_count on this view last, so it stays last
       -- here: a replaced view keeps the columns it had, and drops none.
       (select count(*) from public.livestock_booking_amendments m
         where m.booking_id = b.id)::integer as amendment_count
from public.livestock_slaughter_bookings b
join (
  select o.id as organization_id, public.local_date_at(now(), o.timezone) as today
  from public.organizations o
) t on t.organization_id = b.organization_id;

create or replace view public.livestock_booking_summary_read with (security_invoker=on) as
select b.organization_id, b.project_id,
       count(*)::integer as total_count,
       count(*) filter (where b.booked_on = t.today)::integer as today_count,
       count(*) filter (where b.status = 'OPEN')::integer as waiting_count,
       count(*) filter (where b.status = 'PARTIAL')::integer as partial_count,
       count(*) filter (where b.status = 'ALLOCATED')::integer as ready_count,
       count(*) filter (where b.status = 'DELIVERED')::integer as delivered_count,
       count(*) filter (where b.status = 'CANCELED')::integer as canceled_count,
       count(*) filter (where b.status in ('OPEN', 'PARTIAL', 'ALLOCATED')
                          and case when b.booked_on <= t.today - 7 then true
                                   when b.wanted_on is not null then b.wanted_on < t.today
                                   else false end)::integer as late_count,
       coalesce(sum(greatest(coalesce(b.target_weight_kg, 0) - coalesce(b.allocated_weight_kg, 0), 0))
         filter (where b.status = 'PARTIAL'), 0)::text as needed_weight_kg
from public.livestock_slaughter_bookings b
join (
  select o.id as organization_id, public.local_date_at(now(), o.timezone) as today
  from public.organizations o
) t on t.organization_id = b.organization_id
group by b.organization_id, b.project_id, t.today;
  -- The phone search is a trigram match on the digits-only key, so the index is
  -- on the column the search reads. It is built here, after the column exists.
  create index if not exists livestock_slaughter_bookings_phone_trgm_idx
    on public.livestock_slaughter_bookings using gin (customer_phone gin_trgm_ops);

  revoke all on public.livestock_booking_search_read from public, anon;
  revoke all on public.livestock_booking_summary_read from public, anon;
  grant select on public.livestock_booking_search_read to authenticated;
  grant select on public.livestock_booking_summary_read to authenticated;
end $dc$;
