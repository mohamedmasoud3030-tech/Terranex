-- One-step livestock sale (sell_livestock_cohort): atomic weight + sale +
-- buyer receivable + optional collection, grants, idempotency, rollback.

create or replace function os_run(p_user uuid,p_sql text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function os_catch(p_user uuid,p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  begin execute p_sql; exception when others then v:=sqlerrm; reset role; return v; end;
  reset role; return 'NO_EXCEPTION';
end $$;

select 1/case when not has_function_privilege('anon',
  'public.sell_livestock_cohort(uuid,uuid,uuid,uuid,text,date,integer,bigint,numeric,text,uuid,bigint,text,text)','execute')
  and has_function_privilege('authenticated',
  'public.sell_livestock_cohort(uuid,uuid,uuid,uuid,text,date,integer,bigint,numeric,text,uuid,bigint,text,text)','execute')
then 1 else 0 end as os_grants_authenticated_only;

select id as os_project from public.investment_projects where internal_reference='GF020-LS-A' \gset
select id as os_herd from public.livestock_herds where internal_reference='HERD-A' and project_id=:'os_project' \gset
select id as os_site from public.livestock_sites where internal_reference='SITE-A' and project_id=:'os_project' \gset

select os_run('00000000-0000-4000-8000-000000000001',
  $$select public.create_party('10000000-0000-4000-8000-000000000001','عميل بيع مباشر','ORGANIZATION')$$) as os_buyer \gset
select os_run('00000000-0000-4000-8000-000000000001',format(
  $$select public.create_project_cash_account('10000000-0000-4000-8000-000000000001',%L,'خزينة بيع مباشر','EGP')$$,
  :'os_project')) as os_cash \gset
select os_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة بيع مباشر', 'PURCHASED', date '2026-08-01', 50, 'MIXED', null,
    null, null, null, null, null, 'os-cohort')$q$, :'os_project', :'os_herd', :'os_site')) as os_cohort \gset
select os_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.transition_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'PLANNED', 'ACTIVE',
    'تفعيل', null, 'os-activate')$q$, :'os_project', :'os_cohort')) as os_active \gset

-- Cash sale: 10 head x 8000 = 80000, 4500.500 kg.
select os_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.sell_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'OS-CASH-1', current_date,
    10, 8000, 4500.5, 'CASH', %L, null, 'إذن تسليم كاش', 'os-sale-cash-1')$q$,
  :'os_project', :'os_cohort', :'os_buyer', :'os_cash')) as os_sale_cash \gset

select 1/case when (
  select control_state='CONTROL_TRANSFERRED' and recognized_revenue_minor_units='80000'
    and collected_minor_units='80000' and outstanding_receivable_minor_units='0'
  from livestock_sales_read where sale_id=:'os_sale_cash'
) then 1 else 0 end as os_cash_sale_fully_collected;
select 1/case when (
  select sale_out=10 and unsold_live_quantity=40
  from livestock_cohort_results_read where cohort_id=:'os_cohort'
) then 1 else 0 end as os_cash_sale_reduces_quantity;
select 1/case when (
  select count(*)=1 from livestock_weight_events
  where cohort_id=:'os_cohort' and method='INDIVIDUAL_MEASURED'
    and weight_value=4500.5 and measured_animal_count=10
) then 1 else 0 end as os_weight_recorded_at_sale;
select 1/case when (
  select count(*)=2 from journal_lines jl join journal_batches jb on jb.id=jl.batch_id
  where jb.source_type='LIVESTOCK_SALE_RECOGNITION' and jl.party_id=:'os_buyer'
) then 1 else 0 end as os_receivable_tied_to_party;
select 1/case when (
  select count(*)=1 from livestock_sale_collections where sale_id=:'os_sale_cash' and cash_account_id=:'os_cash'
) then 1 else 0 end as os_collection_hits_treasury_account;

-- Replay with the same key returns the same sale and posts nothing new.
select (select count(*) from journal_batches) os_jb_before \gset
select 1/case when os_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.sell_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'OS-CASH-1', current_date,
    10, 8000, 4500.5, 'CASH', %L, null, 'إذن تسليم كاش', 'os-sale-cash-1')$q$,
  :'os_project', :'os_cohort', :'os_buyer', :'os_cash')) = :'os_sale_cash' then 1 else 0 end as os_replay_same_sale;
select 1/case when (select count(*) from journal_batches) = :os_jb_before then 1 else 0 end as os_replay_posts_nothing;

-- Credit sale: receivable stays open on the party, no collection.
select os_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.sell_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'OS-CREDIT-1', current_date,
    5, 9000, 2100, 'CREDIT', null, null, 'إذن تسليم آجل', 'os-sale-credit-1')$q$,
  :'os_project', :'os_cohort', :'os_buyer')) as os_sale_credit \gset
select 1/case when (
  select recognized_revenue_minor_units='45000' and collected_minor_units='0'
    and outstanding_receivable_minor_units='45000'
  from livestock_sales_read where sale_id=:'os_sale_credit'
) then 1 else 0 end as os_credit_sale_open_receivable;

-- Partial: 3 x 10000 = 30000, 12000 now.
select os_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.sell_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'OS-PART-1', current_date,
    3, 10000, 1300, 'PARTIAL', %L, 12000, 'إذن تسليم جزئي', 'os-sale-part-1')$q$,
  :'os_project', :'os_cohort', :'os_buyer', :'os_cash')) as os_sale_part \gset
select 1/case when (
  select collected_minor_units='12000' and outstanding_receivable_minor_units='18000'
  from livestock_sales_read where sale_id=:'os_sale_part'
) then 1 else 0 end as os_partial_sale_splits_collection;

-- Failures roll the whole sale back (nothing left behind).
select (select count(*) from livestock_sales) os_sales_before,
       (select count(*) from livestock_weight_events) os_weights_before,
       (select count(*) from livestock_quantity_events) os_qty_before \gset
select 1/case when os_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.sell_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'OS-OVER-1', current_date,
    500, 8000, 99999, 'CREDIT', null, null, 'تسليم زائد', 'os-sale-over-1')$q$,
  :'os_project', :'os_cohort', :'os_buyer')) <> 'NO_EXCEPTION' then 1 else 0 end as os_oversell_rejected;
select 1/case when os_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.sell_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'OS-NOW-1', current_date,
    1, 8000, 0, 'CREDIT', null, null, 'تسليم', 'os-sale-noweight-1')$q$,
  :'os_project', :'os_cohort', :'os_buyer')) like '%sale weight is required%' then 1 else 0 end as os_weight_required;
select 1/case when os_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.sell_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'OS-CASHNO-1', current_date,
    1, 8000, 400, 'CASH', null, null, 'تسليم', 'os-sale-nocash-1')$q$,
  :'os_project', :'os_cohort', :'os_buyer')) like '%collection cash account required%' then 1 else 0 end as os_cash_needs_account;
select 1/case when os_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.sell_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'OS-PBAD-1', current_date,
    2, 8000, 400, 'PARTIAL', %L, 16000, 'تسليم', 'os-sale-pbad-1')$q$,
  :'os_project', :'os_cohort', :'os_buyer', :'os_cash')) like '%partial collection must be between%' then 1 else 0 end as os_partial_must_be_partial;
select 1/case when (select count(*) from livestock_sales)=:os_sales_before
  and (select count(*) from livestock_weight_events)=:os_weights_before
  and (select count(*) from livestock_quantity_events)=:os_qty_before then 1 else 0 end as os_failed_sales_leave_no_residue;

-- A caller who is not a member cannot sell.
select 1/case when os_catch('00000000-0000-4000-8000-0000000000ff', format($q$
  select public.sell_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'OS-OUT-1', current_date,
    1, 8000, 400, 'CREDIT', null, null, 'تسليم', 'os-sale-outsider-1')$q$,
  :'os_project', :'os_cohort', :'os_buyer')) <> 'NO_EXCEPTION' then 1 else 0 end as os_outsider_rejected;

select 'Livestock one-step sale PASS (synthetic)' as result;
