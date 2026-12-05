-- Search benchmark: the animals screen before and after the search indexes and
-- the server-side counts.
--
-- Run it against a disposable database that already has the migrations and the
-- test fixtures, after the SQL suite has created project GF020-LS-A:
--
--   bash ./scripts/db-test.sh            # builds the disposable database
--   bash ./scripts/perf/livestock-search-bench.sh
--
-- It seeds 5,000 heads and 5,000 bookings into that fixture project, measures
-- the old query shapes without the new indexes, adds the indexes, measures the
-- old shapes again, then measures the new query shapes. It removes its own rows
-- at the end, so the database stays usable.

\set ON_ERROR_STOP on

select id as bf_project from public.investment_projects where internal_reference = 'GF020-LS-A' \gset
select organization_id as bf_org from public.investment_projects where id = :'bf_project' \gset
select id as bf_cohort from public.livestock_cohorts
  where project_id = :'bf_project' order by cohort_reference limit 1 \gset
select public.org_today(:'bf_project') as bf_today \gset

create or replace function bench_time(p_label text, p_sql text, p_runs integer default 3)
returns void language plpgsql as $$
declare t0 timestamptz; t1 timestamptz; best numeric; i integer; v numeric;
begin
  best := null;
  for i in 1..p_runs loop
    t0 := clock_timestamp();
    execute p_sql;
    t1 := clock_timestamp();
    v := round(extract(epoch from (t1 - t0)) * 1000, 2);
    if best is null or v < best then best := v; end if;
  end loop;
  raise notice '%: % ms (best of %)', rpad(p_label, 46), best, p_runs;
end $$;

-- 1. Seed 5,000 heads and 5,000 bookings. The seed is bulk data, not a farm
--    command, so the per-animal validation triggers are off for these inserts.
set session_replication_role = replica;

insert into public.livestock_animals (
  organization_id, project_id, identification_cohort_id, identifier_type, identifier_value,
  identifier_normalized, sex, identified_at, identified_by, idempotency_key, request_hash)
select :'bf_org', :'bf_project', :'bf_cohort', 'OTHER', 'K' || g, 'K' || g,
       case when g % 2 = 0 then 'MALE' else 'FEMALE' end, now(),
       '00000000-0000-4000-8000-000000000001', 'bench-animal-' || g, repeat('a', 64)
from generate_series(1, 5000) g
on conflict do nothing;

insert into public.livestock_slaughter_bookings (
  organization_id, project_id, customer_name, portion, booked_on, pricing_basis,
  price_minor_units, deposit_minor_units, currency, status, created_by, idempotency_key, request_hash)
select :'bf_org', :'bf_project', 'عميل ' || g,
       (array['QUARTER', 'HALF', 'WHOLE'])[1 + (g % 3)],
       :'bf_today'::date - (g % 40), 'PER_PORTION', 50000, 0, 'EGP', 'OPEN',
       '00000000-0000-4000-8000-000000000001', 'bench-book-' || g, repeat('b', 64)
from generate_series(1, 5000) g
on conflict do nothing;

-- The customer phone arrives with the bookings work. Give the bench rows a
-- phone so the phone search can be measured; the view reads it off the row.
alter table public.livestock_slaughter_bookings add column if not exists customer_phone text;
update public.livestock_slaughter_bookings
   set customer_phone = '010' || lpad((abs(hashtext(id::text)) % 100000000)::text, 8, '0')
 where idempotency_key like 'bench-book-%';

set session_replication_role = origin;

analyze public.livestock_animals;
analyze public.livestock_slaughter_bookings;

select count(*) as bf_animals from public.livestock_animal_register_read where project_id = :'bf_project' \gset
select count(*) as bf_bookings from public.livestock_slaughter_bookings_read where project_id = :'bf_project' \gset
\echo Seeded :bf_animals heads and :bf_bookings bookings in project GF020-LS-A.

-- 2. Before: the shapes the screen runs today, without the new indexes.
drop index if exists public.livestock_animals_number_search_idx;
drop index if exists public.livestock_animals_number_trgm_idx;
drop index if exists public.livestock_animals_cohort_search_idx;
drop index if exists public.livestock_slaughter_bookings_name_trgm_idx;
drop index if exists public.livestock_slaughter_bookings_booked_idx;
drop index if exists public.livestock_slaughter_bookings_status_idx;

\echo '--- before (no search indexes) ---'
select bench_time('animals: number search (old)', format($q$
  select count(*) from (
    select animal_id from public.livestock_animal_register_read
    where project_id = %L and identifier_normalized ilike '%%K4321%%'
    order by owner_number limit 500) s$q$, :'bf_project'));
select bench_time('animals: whole register page (old)', format($q$
  select count(*) from (
    select animal_id from public.livestock_animal_register_read
    where project_id = %L order by owner_number limit 500) s$q$, :'bf_project'));
select bench_time('bookings: every row for the screen (old)', format($q$
  select count(*) from (
    select id from public.livestock_slaughter_bookings_read
    where project_id = %L order by booked_on, created_at limit 1000) s$q$, :'bf_project'));
select bench_time('bookings: name search (old)', format($q$
  select count(*) from (
    select id from public.livestock_slaughter_bookings_read
    where project_id = %L and customer_name ilike '%%عميل 4321%%' limit 1000) s$q$, :'bf_project'));

-- 3. Add the indexes exactly as the migration does.
create index if not exists livestock_animals_number_search_idx
  on public.livestock_animals (organization_id, project_id, identifier_normalized);
create index if not exists livestock_animals_number_trgm_idx
  on public.livestock_animals using gin (identifier_normalized gin_trgm_ops);
create index if not exists livestock_animals_cohort_search_idx
  on public.livestock_animals (organization_id, project_id, identification_cohort_id);
create index if not exists livestock_slaughter_bookings_name_trgm_idx
  on public.livestock_slaughter_bookings using gin (lower(customer_name) gin_trgm_ops);
create index if not exists livestock_slaughter_bookings_booked_idx
  on public.livestock_slaughter_bookings (organization_id, project_id, booked_on desc);
create index if not exists livestock_slaughter_bookings_status_idx
  on public.livestock_slaughter_bookings (organization_id, project_id, status, booked_on desc);
analyze public.livestock_animals;
analyze public.livestock_slaughter_bookings;

\echo '--- after (same old queries, with the indexes) ---'
select bench_time('animals: number search (old)', format($q$
  select count(*) from (
    select animal_id from public.livestock_animal_register_read
    where project_id = %L and identifier_normalized ilike '%%K4321%%'
    order by owner_number limit 500) s$q$, :'bf_project'));
select bench_time('bookings: name search (old)', format($q$
  select count(*) from (
    select id from public.livestock_slaughter_bookings_read
    where project_id = %L and customer_name ilike '%%عميل 4321%%' limit 1000) s$q$, :'bf_project'));

\echo '--- after (the new queries the screen runs) ---'
select bench_time('animals: number search (new)', format($q$
  select count(*) from (
    select animal_id from public.livestock_animal_search_read
    where project_id = %L and identifier_normalized ilike '%%K4321%%'
    order by owner_number limit 50) s$q$, :'bf_project'));
select bench_time('animals: تحت علاج filter (new)', format($q$
  select count(*) from (
    select animal_id from public.livestock_animal_search_read
    where project_id = %L and under_treatment limit 50) s$q$, :'bf_project'));
select bench_time('animals: chip counts (new)', format($q$
  select total_count from public.livestock_animal_summary_read where project_id = %L$q$, :'bf_project'));
select bench_time('bookings: name search (new)', format($q$
  select count(*) from (
    select id from public.livestock_booking_search_read
    where project_id = %L and customer_search_key ilike '%%عميل 4321%%' limit 50) s$q$, :'bf_project'));
select bench_time('bookings: متأخرة filter (new)', format($q$
  select count(*) from (
    select id from public.livestock_booking_search_read
    where project_id = %L and is_late limit 50) s$q$, :'bf_project'));
select bench_time('bookings: phone search (new)', format($q$
  select count(*) from (
    select id from public.livestock_booking_search_read
    where project_id = %L and customer_phone_search ilike '%%4321%%' limit 50) s$q$, :'bf_project'));
select bench_time('bookings: name or phone, one box (new)', format($q$
  select count(*) from (
    select id from public.livestock_booking_search_read
    where project_id = %L
      and (customer_search_key ilike '%%4321%%'
        or customer_phone_search ilike '%%4321%%'
        or customer_phone ilike '%%4321%%')
    limit 50) s$q$, :'bf_project'));
select bench_time('bookings: day counts (new)', format($q$
  select late_count from public.livestock_booking_summary_read where project_id = %L$q$, :'bf_project'));

-- 4. Leave the database as it was found.
set session_replication_role = replica;
delete from public.livestock_slaughter_bookings where idempotency_key like 'bench-book-%';
delete from public.livestock_animals where idempotency_key like 'bench-animal-%';
set session_replication_role = origin;
drop function if exists bench_time(text, text, integer);
\echo 'Seeded rows removed.'
