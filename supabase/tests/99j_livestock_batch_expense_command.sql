-- The pilot's one-step expense command (record_livestock_batch_expense).
--
-- The money screens read livestock_batch_expenses_read, which only counts a
-- cost that has a posted journal line AND a cohort attribution. This test is
-- the standing proof that one call from the sheet does all of it: a balanced
-- journal entry, the attribution, the read model moving by the same amount,
-- and an idempotent replay that posts nothing twice. It runs on its own
-- project so no other suite's figures move.

create or replace function be_run(p_user uuid, p_sql text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', false);
  execute p_sql into v; reset role; return v;
end $$;

create or replace function be_catch(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', false);
  begin execute p_sql; exception when others then v := sqlerrm; reset role; return v; end;
  reset role; return 'NO_EXCEPTION';
end $$;

-- A project of its own, so the expense figures asserted here are the only ones
-- on it.
insert into public.investment_projects(id, organization_id, name)
values ('20000000-0000-4000-8000-0000000000e1',
        '10000000-0000-4000-8000-000000000001',
        'مشروع مصروف الدفعة')
on conflict (id) do nothing;

select id as be_project, reporting_currency as be_currency
  from public.investment_projects
 where id = '20000000-0000-4000-8000-0000000000e1' \gset

select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_site(
    %L, %L, 'موقع مصروف الدفعة', 'BE-SITE', 'FARM', null, null, 'be-site')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project')) as be_site \gset

select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_herd(
    %L, %L, %L, 'قطيع مصروف الدفعة', 'BE-HERD', 'SHEEP', 'FATTENING', null, 'be-herd')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_site')) as be_herd \gset

select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_cohort(
    %L, %L, %L, 'دفعة مصروف', 'PURCHASED', date '2026-08-01', 5, 'MIXED', null,
    null, null, null, null, null, 'be-cohort')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_herd')) as be_cohort \gset

select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.transition_livestock_cohort(
    %L, %L, %L, 'PLANNED', 'ACTIVE', 'تفعيل للاختبار', null, 'be-activate')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort')) as be_active \gset

select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_project_cash_account(
    %L, %L, 'خزنة مصروف الدفعة', %L)$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_currency')) as be_cash \gset

-- 1. The expense itself: 1,500.00 in minor units, feed, dated in the past.
select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_expense(
    %L, %L, %L, 150000, 'FEED', date '2026-09-10', 'علف شهر سبتمبر', 'be-expense-1')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort')) as be_expense \gset

select 1/case when (
  select count(*) = 1 and sum(amount_minor_units) = 150000 and min(cost_category) = 'FEED'
  from public.livestock_batch_expenses_read
  where cohort_id = :'be_cohort'
) then 1 else 0 end as be_expense_reaches_the_money_read_model;

select 1/case when (
  select sum(debit_minor_units) = 150000 and sum(credit_minor_units) = 150000
  from public.journal_lines where batch_id = :'be_expense'
) then 1 else 0 end as be_journal_entry_is_balanced;

select 1/case when (
  select source_type = 'LIVESTOCK_BATCH_EXPENSE' and source_id = :'be_cohort'
  from public.journal_batches where id = :'be_expense'
) then 1 else 0 end as be_batch_is_the_pilot_expense_type;

select 1/case when (
  select count(*) = 1
  from public.livestock_cohort_cost_attributions a
  join public.journal_lines jl on jl.id = a.source_journal_line_id
  where a.cohort_id = :'be_cohort' and jl.batch_id = :'be_expense'
    and a.reversal_of_attribution_id is null
) then 1 else 0 end as be_cost_is_attributed_to_the_cohort;

select 1/case when (
  select expenses_minor_units = 150000
  from public.livestock_batch_money_read where cohort_id = :'be_cohort'
) then 1 else 0 end as be_batch_money_moves_by_the_same_amount;

-- 2. Replaying the same key posts nothing twice.
select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_expense(
    %L, %L, %L, 150000, 'FEED', date '2026-09-10', 'علف شهر سبتمبر', 'be-expense-1')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort')) as be_replay \gset
select 1/case when :'be_replay' = :'be_expense' then 1 else 0 end as be_replay_returns_the_same_entry;
select 1/case when (
  select count(*) = 1 from public.journal_batches
  where source_id = :'be_cohort' and source_type = 'LIVESTOCK_BATCH_EXPENSE'
) then 1 else 0 end as be_replay_posts_no_second_entry;

-- 3. Refusals the sheet has to explain in Arabic.
select 1/case when be_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_expense(
    %L, %L, %L, 0, 'FEED', date '2026-09-10', 'صفر', 'be-expense-zero')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort'))
  like '%amount must be greater than zero%'
then 1 else 0 end as be_zero_amount_refused;

select 1/case when be_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_expense(
    %L, %L, %L, 1000, 'FEED', current_date + 1, 'مستقبل', 'be-expense-future')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort'))
  like '%date cannot be in the future%'
then 1 else 0 end as be_future_date_refused;

select 1/case when be_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_expense(
    %L, %L, %L, 1000, 'GROCERIES', date '2026-09-10', 'تصنيف غلط', 'be-expense-category')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort'))
  like '%category must be one of%'
then 1 else 0 end as be_unknown_category_refused;

select 1/case when be_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_expense(
    %L, %L, %L, 1000, 'FEED', date '2026-09-10', 'خ', 'be-expense-memo')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort'))
  like '%description of 3 to 500%'
then 1 else 0 end as be_short_memo_refused;

-- 4. Refusals leave nothing behind.
select 1/case when (
  select count(*) = 1 from public.journal_batches
  where source_id = :'be_cohort' and source_type = 'LIVESTOCK_BATCH_EXPENSE'
) then 1 else 0 end as be_refusals_post_nothing;

-- 5. Not reachable by anon, reachable by a member.
select 1/case when not has_function_privilege('anon',
  'public.record_livestock_batch_expense(uuid,uuid,uuid,bigint,text,date,text,text)', 'execute')
  and has_function_privilege('authenticated',
  'public.record_livestock_batch_expense(uuid,uuid,uuid,bigint,text,date,text,text)', 'execute')
then 1 else 0 end as be_expense_is_member_only;
