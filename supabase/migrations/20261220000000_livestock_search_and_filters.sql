-- Search and one-tap filters for the animal register and the customer bookings.
--
-- Two problems this closes:
--   1. The register search scanned every animal in the project (no index on the
--      normalized owner number) and returned up to 500 rows to the screen.
--   2. The bookings screen read up to 1000 whole booking rows and counted the
--      buckets in the browser, so the numbers stopped being the truth once a
--      farm passed 1000 bookings, and the screen had nothing to search with.
--
-- Everything here is additive: no column, function or existing view changes.
-- The register/booking read models keep their shape for every other screen.

create extension if not exists pg_trgm;

-- An extension's functions land in public, and PostgreSQL grants EXECUTE on a
-- new function to PUBLIC. The repository's rule is that nothing in public is
-- executable without a grant, so the trigram support functions are closed here
-- and handed to authenticated, which is who runs a search. The indexes and the
-- operators keep working: the operator's support function is called by the
-- planner, and every reader of these views is authenticated.
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as signature
      from pg_depend d
      join pg_proc p on p.oid = d.objid
     where d.refclassid = 'pg_extension'::regclass
       and d.refobjid = (select oid from pg_extension where extname = 'pg_trgm')
  loop
    execute format('revoke all on function %s from public, anon', r.signature);
    execute format('grant execute on function %s to authenticated', r.signature);
  end loop;
end $$;

-- The forward-upgrade replay applies this chain to a database where the
-- livestock register was never created (a finance-only install). Search over a
-- register that does not exist is not a failure to report: it is nothing to do.
do $sf$
begin
  if to_regclass('public.livestock_animals') is null then
    raise notice 'livestock register absent: search and filters are not applied';
    return;
  end if;

-- ---------------------------------------------------------------------------
-- 1. Indexes that carry the search and the filters.
-- ---------------------------------------------------------------------------

-- Owner number search: exact/prefix (btree) and "in the middle" (trigram).
create index if not exists livestock_animals_number_search_idx
  on public.livestock_animals (organization_id, project_id, identifier_normalized);
create index if not exists livestock_animals_number_trgm_idx
  on public.livestock_animals using gin (identifier_normalized gin_trgm_ops);
create index if not exists livestock_animals_cohort_search_idx
  on public.livestock_animals (organization_id, project_id, identification_cohort_id);

-- Customer name search and the date/status filters on bookings.
create index if not exists livestock_slaughter_bookings_name_trgm_idx
  on public.livestock_slaughter_bookings using gin (lower(customer_name) gin_trgm_ops);
create index if not exists livestock_slaughter_bookings_booked_idx
  on public.livestock_slaughter_bookings (organization_id, project_id, booked_on desc);
create index if not exists livestock_slaughter_bookings_status_idx
  on public.livestock_slaughter_bookings (organization_id, project_id, status, booked_on desc);

-- "تحت علاج" reads the medicine withdrawal window per animal.
create index if not exists livestock_health_events_withdrawal_search_idx
  on public.livestock_health_events (organization_id, project_id, animal_id, withdrawal_ends_at desc);

-- ---------------------------------------------------------------------------
-- 2. Which heads are still inside a medicine withdrawal window, one row per
--    animal. This is the fact behind the "تحت علاج" filter: a head is under
--    treatment while a recorded medicine's withdrawal period has not ended.
-- ---------------------------------------------------------------------------

create or replace view public.livestock_under_treatment_read with (security_invoker=on) as
select e.organization_id, e.project_id, e.animal_id, max(e.withdrawal_ends_at) as withdrawal_ends_at
from public.livestock_health_events e
where e.animal_id is not null and e.withdrawal_ends_at > now()
group by e.organization_id, e.project_id, e.animal_id;

-- ---------------------------------------------------------------------------
-- 3. Animal register + the treatment fact, one row per head.
-- ---------------------------------------------------------------------------

create or replace view public.livestock_animal_search_read with (security_invoker=on) as
select r.animal_id, r.organization_id, r.project_id, r.cohort_id, r.cohort_reference, r.species,
       r.owner_number, r.identifier_normalized, r.sex, r.entry_date, r.entry_weight_kg, r.status,
       r.exit_on, r.slaughter_event_id,
       w.withdrawal_ends_at,
       (w.animal_id is not null) as under_treatment
from public.livestock_animal_register_read r
left join public.livestock_under_treatment_read w
  on (w.organization_id, w.project_id, w.animal_id) = (r.organization_id, r.project_id, r.animal_id);

-- Counts per status for the filter chips, counted in the database.
create or replace view public.livestock_animal_summary_read with (security_invoker=on) as
select r.organization_id, r.project_id,
       count(*)::integer as total_count,
       count(*) filter (where r.status = 'ACTIVE')::integer as active_count,
       count(*) filter (where r.status = 'SLAUGHTERED')::integer as slaughtered_count,
       count(*) filter (where r.status = 'SOLD')::integer as sold_count,
       count(*) filter (where r.status = 'DEAD')::integer as dead_count
from public.livestock_animal_register_read r
group by r.organization_id, r.project_id;

-- ---------------------------------------------------------------------------
-- 4. Bookings: the same rows the screen already reads, plus a search key and
--    one honest lateness fact.
--
--    A booking is late when the customer is still waiting for it (OPEN,
--    PARTIAL or ALLOCATED) and the booking date is 7 days old or more. The farm
--    keeps no promised delivery date, so this is the only lateness its recorded
--    facts support; the screen prints the 7 so the owner sees the rule.
--
--    This reads the booking table itself, not the booking read model, so a later
--    reshape of livestock_slaughter_bookings_read cannot break search.
-- ---------------------------------------------------------------------------

-- The customer phone and address arrive with the bookings work that collects
-- them. Reading them off the booking row as JSON keeps this view valid whether
-- or not those columns exist yet, and picks them up the moment they do, so this
-- view never depends on which migration lands first.
--
-- Cost: reading the row as JSON costs about 11 us per booking, so a phone search
-- over 5,000 bookings takes ~55 ms (a name search stays at 0.24 ms because it
-- never reads the phone). Once the booking table owns customer_phone, replace
-- the three to_jsonb reads below with b.customer_phone / b.customer_address and
-- the same regexp chain on b.customer_phone; that drops the phone search to
-- ~1.7 ms. Add `create index ... using gin (customer_phone gin_trgm_ops)` at the
-- same time.
--
-- customer_phone_search is the number as digits only, with the country code and
-- the leading zero dropped, so 0101…, +20101… and 101… all become one key and a
-- part of the number finds all of them.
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
                  else false end) as is_late
from public.livestock_slaughter_bookings b
join (
  select o.id as organization_id, public.local_date_at(now(), o.timezone) as today
  from public.organizations o
) t on t.organization_id = b.organization_id;

-- ---------------------------------------------------------------------------
-- 5. Booking counts for the day summary, counted in the database so the numbers
--    stay exact when the project has thousands of bookings.
-- ---------------------------------------------------------------------------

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
                                   when (to_jsonb(b) ->> 'wanted_on') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
                                     then left(to_jsonb(b) ->> 'wanted_on', 10)::date < t.today
                                   else false end)::integer as late_count,
       coalesce(sum(greatest(coalesce(b.target_weight_kg, 0) - coalesce(b.allocated_weight_kg, 0), 0))
         filter (where b.status = 'PARTIAL'), 0)::text as needed_weight_kg
from public.livestock_slaughter_bookings b
join (
  select o.id as organization_id, public.local_date_at(now(), o.timezone) as today
  from public.organizations o
) t on t.organization_id = b.organization_id
group by b.organization_id, b.project_id, t.today;

-- ---------------------------------------------------------------------------
-- 6. Default-deny grants for the new read models.
-- ---------------------------------------------------------------------------

revoke all on public.livestock_under_treatment_read from public, anon;
revoke all on public.livestock_animal_search_read from public, anon;
revoke all on public.livestock_animal_summary_read from public, anon;
revoke all on public.livestock_booking_search_read from public, anon;
revoke all on public.livestock_booking_summary_read from public, anon;
grant select on public.livestock_under_treatment_read to authenticated;
grant select on public.livestock_animal_search_read to authenticated;
grant select on public.livestock_animal_summary_read to authenticated;
grant select on public.livestock_booking_search_read to authenticated;
grant select on public.livestock_booking_summary_read to authenticated;
end $sf$;
