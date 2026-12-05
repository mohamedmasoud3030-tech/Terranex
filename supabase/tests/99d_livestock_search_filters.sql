-- Search and one-tap filters: the animal register, the bookings, and the counts
-- behind them. Everything asserted here is what the screen reads.

create or replace function sf_run(p_user uuid,p_sql text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into v; reset role; return v;
end $$;

select id as sf_project from public.investment_projects where internal_reference='GF020-LS-A' \gset
select id as sf_herd from public.livestock_herds where internal_reference='HERD-A' and project_id=:'sf_project' \gset
select id as sf_site from public.livestock_sites where internal_reference='SITE-A' and project_id=:'sf_project' \gset
select public.org_today(:'sf_project') as sf_today \gset

select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة بحث', 'PURCHASED', date '2026-09-01', 10, 'MIXED', null,
    null, null, null, null, null, 'sf-cohort')$q$, :'sf_project', :'sf_herd', :'sf_site')) as sf_cohort \gset
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.transition_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'PLANNED', 'ACTIVE',
    'تفعيل', null, 'sf-activate')$q$, :'sf_project', :'sf_cohort')) as sf_active \gset

-- Three heads: two plain, one inside a medicine withdrawal window.
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'SF-201', 'MALE', date '2026-09-01', 30, null, 'sf-animal-1')$q$, :'sf_project', :'sf_cohort')) as sf_a1 \gset
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'SF-202', 'FEMALE', date '2026-09-01', 28, null, 'sf-animal-2')$q$, :'sf_project', :'sf_cohort')) as sf_a2 \gset
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'SF-203', null, date '2026-09-02', null, null, 'sf-animal-3')$q$, :'sf_project', :'sf_cohort')) as sf_a3 \gset

select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_medicine_product('10000000-0000-4000-8000-000000000001', %L,
    'SF-MED-1', 'أوكسي تتراسيكلين', 'MEDICINE', 'oxytetracycline', 21, null, 'sf-med-0001')$q$, :'sf_project')) as sf_med \gset
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_health_event('10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'TREATMENT', 'INFECTIOUS', 'التهاب رئوي', %L, 5, 'ML', 'INJECTION', now(),
    'د. سامي', null, null, 'sf-health-1')$q$, :'sf_project', :'sf_cohort', :'sf_a2', :'sf_med')) as sf_health \gset

-- Two bookings: one made today, one that has been waiting ten days.
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'عميل بحث جديد', 'QUARTER', %L, 'PER_PORTION', 50000, 10000, null, 'sf-book-today')$q$,
    :'sf_project', :'sf_today')) as sf_b_today \gset
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'عميل بحث قديم', 'HALF', %L, 'PER_KG', 10000, 0, null, 'sf-book-late')$q$,
    :'sf_project', public.org_today(:'sf_project') - 10)) as sf_b_late \gset

-- 1. A number typed the way a person types it finds the head.
select 1/case when (select count(*) from public.livestock_animal_search_read
  where project_id=:'sf_project' and identifier_normalized ilike '%SF201%')=1 then 1 else 0 end as sf_finds_number;
select 1/case when (select count(*) from public.livestock_animal_search_read
  where project_id=:'sf_project' and identifier_normalized ilike '%201%')=1 then 1 else 0 end as sf_finds_number_fragment;

-- 2. "تحت علاج" is the animal inside a medicine withdrawal window, not a guess.
select 1/case when (select under_treatment from public.livestock_animal_search_read
  where animal_id=:'sf_a2') then 1 else 0 end as sf_treated_head_flagged;
select 1/case when not (select under_treatment from public.livestock_animal_search_read
  where animal_id=:'sf_a1') then 1 else 0 end as sf_plain_head_not_flagged;
-- Scoped to the three heads this file registered: the project is shared with
-- the other suites in the same database, and one of them leaves a head inside a
-- withdrawal window too.
select 1/case when (select count(*)=1 from public.livestock_under_treatment_read
  where animal_id in (:'sf_a1', :'sf_a2', :'sf_a3')) then 1 else 0 end as sf_one_treated_head;
select 1/case when (select withdrawal_ends_at > now() from public.livestock_animal_search_read
  where animal_id=:'sf_a2') then 1 else 0 end as sf_withdrawal_still_running;

-- 3. Status counts for the chips come from the database.
select 1/case when (select total_count>=3 and active_count>=3 from public.livestock_animal_summary_read
  where project_id=:'sf_project') then 1 else 0 end as sf_animal_summary_counts;

-- 4. Bookings: the name search, the today flag and the lateness fact.
select 1/case when (select count(*)=2 from public.livestock_booking_search_read
  where project_id=:'sf_project' and customer_search_key like '%عميل بحث%') then 1 else 0 end as sf_finds_customer;
select 1/case when (select booked_today from public.livestock_booking_search_read
  where id=:'sf_b_today') then 1 else 0 end as sf_today_flag;
select 1/case when (select is_late from public.livestock_booking_search_read
  where id=:'sf_b_late') then 1 else 0 end as sf_late_flag;
select 1/case when not (select is_late from public.livestock_booking_search_read
  where id=:'sf_b_today') then 1 else 0 end as sf_today_not_late;

-- 5. A delivered or canceled booking is never late, however old it is.
select 1/case when not (select is_late from public.livestock_booking_search_read
  where status='CANCELED' and project_id=:'sf_project' limit 1) then 1 else 0 end as sf_closed_not_late;

-- 6. The summary the screen prints its numbers from.
select 1/case when (select waiting_count>=2 and late_count>=1 and total_count>=2
  from public.livestock_booking_summary_read where project_id=:'sf_project') then 1 else 0 end as sf_booking_summary;

-- 7. The indexes and the default-deny grants exist.
select 1/case when (select count(*)=6 from pg_indexes where indexname in (
  'livestock_animals_number_search_idx','livestock_animals_number_trgm_idx',
  'livestock_animals_cohort_search_idx','livestock_slaughter_bookings_name_trgm_idx',
  'livestock_slaughter_bookings_booked_idx','livestock_slaughter_bookings_status_idx')) then 1 else 0 end as sf_indexes_present;
select 1/case when not has_table_privilege('anon','public.livestock_animal_search_read','select')
  and not has_table_privilege('anon','public.livestock_booking_search_read','select')
  and not has_table_privilege('anon','public.livestock_booking_summary_read','select')
  and not has_table_privilege('anon','public.livestock_under_treatment_read','select')
  and has_table_privilege('authenticated','public.livestock_animal_search_read','select')
  and has_table_privilege('authenticated','public.livestock_booking_summary_read','select')
then 1 else 0 end as sf_grants_authenticated_only;

-- 8. The customer phone and the promised date arrive with the bookings work.
--    The amend command is the only path that sets them (booking terms are
--    immutable otherwise), and the view reads them off the booking row, so a
--    value set after this view already exists is searchable straight away.
begin;
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.amend_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    null, null, null, null, null, false, '+20 101 234 5678', null,
    'بحث برقم العميل', 'sf-amend-phone')$q$, :'sf_project', :'sf_b_today')) as sf_amend_phone \gset
select 1/case when (select customer_phone_search from public.livestock_booking_search_read
  where id=:'sf_b_today') = '1012345678' then 1 else 0 end as sf_phone_normalized;
select 1/case when (select count(*) from public.livestock_booking_search_read
  where id=:'sf_b_today' and customer_phone_search ilike '%101%') = 1 then 1 else 0 end as sf_phone_fragment;
-- The row keeps the number the way the farm dials it, so the screen can print
-- it back and a person can read it; the search key is the bare digits.
select 1/case when (select customer_phone from public.livestock_booking_search_read
  where id=:'sf_b_today') = '01012345678' then 1 else 0 end as sf_phone_as_typed;

-- The promised date, once the booking has one, is what makes it late. Without
-- one the seven-day rule stands. A wanted date cannot precede the booking date,
-- so this booking was taken three days ago: inside the seven-day window, and
-- late only because the customer's own date has passed.
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'عميل بحث متوسط', 'QUARTER', public.org_today(%L) - 3, 'PER_PORTION', 30000, 0, null, 'sf-book-mid')$q$,
  :'sf_project', :'sf_project')) as sf_b_mid \gset
select 1/case when not (select is_late from public.livestock_booking_search_read
  where id=:'sf_b_mid') then 1 else 0 end as sf_inside_window_not_late;
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.amend_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    null, null, null, null, public.org_today(%L) - 1, false, null, null,
    'العميل طلب تاريخ فات', 'sf-amend-wanted-late')$q$,
  :'sf_project', :'sf_b_mid', :'sf_project')) as sf_amend_late \gset
select 1/case when (select is_late and wanted_on::date = public.org_today(:'sf_project') - 1
  from public.livestock_booking_search_read where id=:'sf_b_mid') then 1 else 0 end as sf_wanted_passed_is_late;
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.amend_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    null, null, null, null, public.org_today(%L) + 3, false, null, null,
    'العميل طلب تاريخ جاي', 'sf-amend-wanted-ahead')$q$,
  :'sf_project', :'sf_b_mid', :'sf_project')) as sf_amend_ahead \gset
select 1/case when not (select is_late from public.livestock_booking_search_read
  where id=:'sf_b_mid') then 1 else 0 end as sf_wanted_ahead_not_late;
select 1/case when (select late_count >= 1 from public.livestock_booking_summary_read
  where project_id=:'sf_project') then 1 else 0 end as sf_summary_counts_late;
rollback;

-- 9. Leave no open booking behind for the suites that run after this one.
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.cancel_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    'تنظيف اختبار البحث', 'RETURN_TO_CUSTOMER', null)$q$, :'sf_project', :'sf_b_today')) as sf_c1 \gset
select sf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.cancel_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    'تنظيف اختبار البحث', 'RETURN_TO_CUSTOMER', null)$q$, :'sf_project', :'sf_b_late')) as sf_c2 \gset
select 1/case when (select count(*)=0 from public.livestock_booking_search_read
  where project_id=:'sf_project' and customer_search_key like '%عميل بحث%'
    and status in ('OPEN','PARTIAL','ALLOCATED')) then 1 else 0 end as sf_no_open_bookings_left;
