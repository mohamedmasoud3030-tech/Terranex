-- «سجّل مصروف على الدفعة» — one command that leaves one number behind.
-- Builds its own livestock project so the cash box is exactly one: the shared
-- GF020 fixture already carries boxes from earlier suites, and the command
-- rightly refuses to guess between them.

create or replace function be_run(p_user uuid, p_sql text) returns uuid language plpgsql as $$
declare r uuid;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into r; reset role; return r;
end $$;

create or replace function be_catch(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  begin execute p_sql; exception when others then v:=sqlerrm; reset role; return v; end;
  reset role; return 'NO_EXCEPTION';
end $$;

-- Least privilege: the owner's own session may run the command, anon may not.
select 1/case when not has_function_privilege('anon',
    'public.record_livestock_batch_expense(uuid,uuid,uuid,bigint,text,date,text,text)','execute')
  and has_function_privilege('authenticated',
    'public.record_livestock_batch_expense(uuid,uuid,uuid,bigint,text,date,text,text)','execute')
then 1 else 0 end as be_grants_least_privilege;

-- A project, herd, site, active cohort and one cash box of its own.
select be_run('00000000-0000-4000-8000-000000000001', $q$
  select public.create_investment_project(
    '10000000-0000-4000-8000-000000000001', 'مشروع مصروف الدفعة',
    'BE-LS-EXP', 'synthetic batch expense project', 'LIVESTOCK')$q$) as be_project \gset
select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_profile(
    '10000000-0000-4000-8000-000000000001', %L, 'ملف مصروف الدفعة', 'be-profile-1')$q$,
  :'be_project')) as be_profile \gset
select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_site(
    '10000000-0000-4000-8000-000000000001', %L, 'مزرعة مصروف الدفعة',
    'BE-SITE', 'FARM', 'الجيزة', null, 'be-site-1')$q$, :'be_project')) as be_site \gset
select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_herd(
    '10000000-0000-4000-8000-000000000001', %L, 'قطيع مصروف الدفعة',
    'BE-HERD', 'CATTLE', 'MEAT', 'بلدي', 'be-herd-1')$q$, :'be_project')) as be_herd \gset
select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة مصروف', 'PURCHASED', date '2026-11-01', 20, 'MALE', 'بلدي',
    '180', 'KG', 'ESTIMATED', 'محضر استلام اصطناعي', null, 'be-cohort-1')$q$,
  :'be_project', :'be_herd', :'be_site')) as be_cohort \gset
select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.transition_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'PLANNED', 'ACTIVE',
    'تفعيل', null, 'be-activate-1')$q$, :'be_project', :'be_cohort')) as be_active \gset
select reporting_currency as be_currency from public.investment_projects where id=:'be_project' \gset
select be_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_project_cash_account(
    '10000000-0000-4000-8000-000000000001', %L, 'خزنة الدفعة', %L)$q$,
  :'be_project', :'be_currency')) as be_cash \gset

-- Nothing on this batch before the entry.
select coalesce(sum(amount_minor_units),0) as be_before from public.livestock_batch_expenses_read
  where cohort_id=:'be_cohort' \gset

-- One expense: journal entry + attribution in one command.
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
select public.record_livestock_batch_expense('10000000-0000-4000-8000-000000000001', :'be_project',
  :'be_cohort', 15000, 'FEED', current_date, 'علف اختبار', 'be-expense-1') as be_attribution \gset
reset role;

-- The number the owner typed is the number the money screen reads.
select 1/case when (select coalesce(sum(amount_minor_units),0) from public.livestock_batch_expenses_read
  where cohort_id=:'be_cohort') = :'be_before'::bigint + 15000 then 1 else 0 end as be_expense_in_read;
select 1/case when (select count(*) from public.livestock_cohort_cost_attributions a
  join public.journal_lines jl on jl.id=a.source_journal_line_id
  join public.journal_batches jb on jb.id=jl.batch_id
  where jb.source_type='LIVESTOCK_BATCH_EXPENSE' and a.cohort_id=:'be_cohort') = 1
then 1 else 0 end as be_one_attribution;

-- The entry is balanced and the cash leg names the box the money left.
select 1/case when (
  select count(*)=2 and sum(debit_minor_units)=15000 and sum(credit_minor_units)=15000
     and count(cash_account_id)=1
     and count(*) filter (where account_id=(select id from public.semantic_accounts where role='PROJECT_EXPENSE'))=1
  from public.journal_lines jl
  join public.journal_batches jb on jb.id=jl.batch_id
  where jb.organization_id='10000000-0000-4000-8000-000000000001'
    and jb.source_type='LIVESTOCK_BATCH_EXPENSE') then 1 else 0 end as be_balanced_entry;

-- The same request twice does not double the number.
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
select public.record_livestock_batch_expense('10000000-0000-4000-8000-000000000001', :'be_project',
  :'be_cohort', 15000, 'FEED', current_date, 'علف اختبار', 'be-expense-1') as be_replay \gset
reset role;
select 1/case when :'be_replay' = :'be_attribution' then 1 else 0 end as be_replay_returns_first;
select 1/case when (select coalesce(sum(amount_minor_units),0) from public.livestock_batch_expenses_read
  where cohort_id=:'be_cohort') = :'be_before'::bigint + 15000 then 1 else 0 end as be_replay_no_double;

-- Every refusal leaves nothing behind: no batch, no line, no attribution.
select 1/case when be_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_expense(%L,%L,%L,0,'FEED',current_date,'علف اختبار','be-expense-2')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort')) like '%greater than zero%'
then 1 else 0 end as be_zero_rejected;
select 1/case when be_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_expense(%L,%L,%L,5000,'RENT_A_CAR',current_date,'علف اختبار','be-expense-3')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort')) like '%farm categories%'
then 1 else 0 end as be_bad_category_rejected;
select 1/case when be_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_expense(%L,%L,%L,5000,'FEED',current_date + 1,'علف اختبار','be-expense-4')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort')) like '%future%'
then 1 else 0 end as be_future_rejected;
select 1/case when be_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_expense(%L,%L,%L,5000,'FEED',current_date,' ','be-expense-5')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort')) like '%description%'
then 1 else 0 end as be_empty_memo_rejected;
select 1/case when (select count(*) from public.journal_batches
  where organization_id='10000000-0000-4000-8000-000000000001' and source_type='LIVESTOCK_BATCH_EXPENSE')=1
  and (select count(*) from public.livestock_cohort_cost_attributions a
       join public.journal_lines jl on jl.id=a.source_journal_line_id
       join public.journal_batches jb on jb.id=jl.batch_id
       where jb.source_type='LIVESTOCK_BATCH_EXPENSE' and a.cohort_id=:'be_cohort')=1
then 1 else 0 end as be_refusals_left_no_half_entry;

-- Two boxes means the owner has to say which; the command never guesses.
insert into public.project_cash_accounts(organization_id, project_id, name, currency)
values ('10000000-0000-4000-8000-000000000001', :'be_project', 'خزنة تانية', :'be_currency')
returning id as be_second_cash \gset
select 1/case when be_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_expense(%L,%L,%L,5000,'FEED',current_date,'علف اختبار','be-expense-6')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort')) like '%found several%'
then 1 else 0 end as be_ambiguous_cash_rejected;
delete from public.project_cash_accounts where id=:'be_second_cash';

-- Someone outside the organization cannot post into it.
select 1/case when be_catch('00000000-0000-4000-8000-000000000002', format($q$
  select public.record_livestock_batch_expense(%L,%L,%L,7000,'FEED',current_date,'علف اختبار','be-expense-7')$q$,
  '10000000-0000-4000-8000-000000000001', :'be_project', :'be_cohort')) like '%forbidden%'
then 1 else 0 end as be_outsider_forbidden;

-- A second expense under another category adds a row of its own.
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
select public.record_livestock_batch_expense('10000000-0000-4000-8000-000000000001', :'be_project',
  :'be_cohort', 2500, 'TRANSPORT', current_date, 'نقل علف', 'be-expense-8') as be_second \gset
reset role;
select 1/case when (select coalesce(sum(amount_minor_units),0) from public.livestock_batch_expenses_read
  where cohort_id=:'be_cohort') = :'be_before'::bigint + 17500
  and (select count(distinct cost_category) from public.livestock_cohort_cost_attributions a
       join public.journal_lines jl on jl.id=a.source_journal_line_id
       join public.journal_batches jb on jb.id=jl.batch_id
       where jb.source_type='LIVESTOCK_BATCH_EXPENSE' and a.cohort_id=:'be_cohort') = 2
then 1 else 0 end as be_second_expense_separate_row;
