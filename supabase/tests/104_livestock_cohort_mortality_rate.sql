-- GF-028 — Per-cohort mortality rate basis.
-- Reuses the GF-020 harness and the GF020-LS-A fixture hierarchy created by
-- supabase/tests/58_gf020_livestock_foundation.sql.

select id gf28_project from investment_projects where internal_reference='GF020-LS-A' \gset
select id gf28_site from livestock_sites where project_id=:'gf28_project' and internal_reference='SITE-A' \gset
select id gf28_herd from livestock_herds where project_id=:'gf28_project' and internal_reference='HERD-A' \gset

-- Cohort A: 20 animals entered, 2 recorded deaths.
select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.create_livestock_cohort(
  '10000000-0000-4000-8000-000000000001',%L,%L,%L,'دفعة نفوق GF028-أ',
  'BORN',current_date-30,20,'MIXED',null,null,null,null,'دليل افتتاحي',null,'gf28-cohort-a')
$q$,:'gf28_project',:'gf28_herd',:'gf28_site')) gf28_cohort_a \gset
select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.transition_livestock_cohort(
  '10000000-0000-4000-8000-000000000001',%L,%L,'PLANNED','ACTIVE',
  'تفعيل دفعة النفوق',null,'gf28-cohort-a-active')
$q$,:'gf28_project',:'gf28_cohort_a')) gf28_cohort_a_active \gset

select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.record_livestock_mortality(
  '10000000-0000-4000-8000-000000000001',%L,%L,2,current_date::timestamptz,
  'DISEASE','نفوق اختباري GF028',null,null,'gf28-mortality-a')
$q$,:'gf28_project',:'gf28_cohort_a')) gf28_mortality_a \gset

-- Cohort B: nothing ever entered it and nothing died in it.
select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.create_livestock_cohort(
  '10000000-0000-4000-8000-000000000001',%L,%L,%L,'دفعة نفوق GF028-ب',
  'BORN',current_date-30,0,'MIXED',null,null,null,null,'دليل افتتاحي',null,'gf28-cohort-b')
$q$,:'gf28_project',:'gf28_herd',:'gf28_site')) gf28_cohort_b \gset

-- ---------------------------------------------------------------------------
-- Numerator, denominator and status per cohort.
-- ---------------------------------------------------------------------------
select 1/case when (
 select mortality_quantity=2 and quantity_basis=20 and rate_status='OK'
 from livestock_cohort_mortality_rate_read where cohort_id=:'gf28_cohort_a'
) then 1 else 0 end as numerator_and_basis_are_exposed;

select 1/case when (
 select mortality_quantity=0 and quantity_basis=0 and rate_status='NO_BASIS'
 from livestock_cohort_mortality_rate_read where cohort_id=:'gf28_cohort_b'
) then 1 else 0 end as empty_cohort_blocks_the_division;

-- The denominator is every animal that ever entered the cohort, births included.
select 1/case when not exists (
 select 1 from livestock_cohort_mortality_rate_read
 where quantity_basis <> (opening_headcount + births + split_in + merge_in)
) then 1 else 0 end as basis_is_opening_plus_arrivals;

-- One row per cohort, keyed and scoped like the rollforward it derives from.
select 1/case when not exists (
 select 1 from livestock_cohort_mortality_rate_read r
 left join livestock_cohort_quantity_rollforward f on f.cohort_id=r.cohort_id
 where f.cohort_id is null
) and not exists (
 select 1 from livestock_cohort_mortality_rate_read
 where project_id <> :'gf28_project'
) then 1 else 0 end as view_stays_scoped_to_the_project;

-- ---------------------------------------------------------------------------
-- Least privilege and row-level security inheritance.
-- ---------------------------------------------------------------------------
select 1/case when has_table_privilege('authenticated','public.livestock_cohort_mortality_rate_read','SELECT')
 and not has_table_privilege('anon','public.livestock_cohort_mortality_rate_read','SELECT')
 then 1 else 0 end as rate_view_is_member_readable;

select 1/case when (
 select array_to_string(reloptions,',') from pg_class
 where oid='public.livestock_cohort_mortality_rate_read'::regclass
) like '%security_invoker%'
 then 1 else 0 end as rate_view_inherits_caller_rls;
