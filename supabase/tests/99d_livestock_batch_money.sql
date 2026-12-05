-- GF-030: livestock batch money — partner funding, head cost, partner shares,
-- and the close guards. Every figure asserted here is read from the read models
-- the screens use, so a passing test is evidence the screens show posted facts.

create or replace function bm_run(p_user uuid,p_sql text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function bm_catch(p_user uuid,p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  begin execute p_sql; exception when others then v:=sqlerrm; reset role; return v; end;
  reset role; return 'NO_EXCEPTION';
end $$;

select 1/case when not has_function_privilege('anon',
  'public.record_livestock_batch_partner_money(uuid,uuid,uuid,uuid,text,bigint,date,uuid,text,text)','execute')
  and has_function_privilege('authenticated',
  'public.record_livestock_batch_partner_money(uuid,uuid,uuid,uuid,text,bigint,date,uuid,text,text)','execute')
  and not has_function_privilege('anon',
  'public.close_livestock_batch_money(uuid,uuid,uuid,text,text)','execute')
then 1 else 0 end as bm_grants_authenticated_only;

select id as bm_project from public.investment_projects where internal_reference='GF020-LS-A' \gset
select id as bm_herd from public.livestock_herds where internal_reference='HERD-A' and project_id=:'bm_project' \gset
select id as bm_site from public.livestock_sites where internal_reference='SITE-A' and project_id=:'bm_project' \gset

select bm_run('00000000-0000-4000-8000-000000000001',
  $$select public.create_party('10000000-0000-4000-8000-000000000001','شريك تمويل GF030','PERSON')$$) as bm_p1 \gset
select bm_run('00000000-0000-4000-8000-000000000001',
  $$select public.create_party('10000000-0000-4000-8000-000000000001','شريك تشغيل GF030','PERSON')$$) as bm_p2 \gset
select bm_run('00000000-0000-4000-8000-000000000001',format(
  $$select public.create_project_cash_account('10000000-0000-4000-8000-000000000001',%L,'خزينة دفعة GF030','EGP')$$,
  :'bm_project')) as bm_cash \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة فلوس GF030', 'PURCHASED', date '2026-08-01', 10, 'MIXED', null,
    null, null, null, null, null, 'bm-cohort')$q$, :'bm_project', :'bm_herd', :'bm_site')) as bm_cohort \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.transition_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'PLANNED', 'ACTIVE',
    'تفعيل', null, 'bm-activate')$q$, :'bm_project', :'bm_cohort')) as bm_active \gset

-- Cycle facts: sheep, opened 1 Aug, planned close 1 Dec, status derived.
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_batch_cycle(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'SHEEP', date '2026-08-01', date '2026-12-01', 'bm-cycle')$q$,
  :'bm_project', :'bm_cohort')) as bm_cycle \gset
select 1/case when (
  select animal_kind='SHEEP' and opened_on=date '2026-08-01' and planned_close_on=date '2026-12-01'
    and cycle_status='OPEN'
  from livestock_batch_money_read where cohort_id=:'bm_cohort'
) then 1 else 0 end as bm_cycle_recorded_and_open;

-- ---------------------------------------------------------------------------
-- 1. Agreements: two partners, 60% of profit + 40% of revenue = 100%.
-- ---------------------------------------------------------------------------
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.add_livestock_batch_partner(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'FINANCIER', 'PRO_RATA', null, date '2026-09-01', 'bm-partner-1')$q$,
  :'bm_project', :'bm_cohort', :'bm_p1')) as bm_partner1 \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.add_livestock_batch_partner(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'OPERATOR', 'FIXED_REVENUE', 1000, date '2026-09-03', 'bm-partner-2')$q$,
  :'bm_project', :'bm_cohort', :'bm_p2')) as bm_partner2 \gset
select 1/case when (select count(*)=2 from livestock_batch_partners_read where cohort_id=:'bm_cohort')
then 1 else 0 end as bm_two_partners_listed;
select 1/case when (
  select joined_on=date '2026-09-01' from livestock_batch_partners_read where partner_id=:'bm_partner1'
) then 1 else 0 end as bm_join_date_preserved;
select 1/case when bm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.add_livestock_batch_partner(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'BOTH', 'FIXED_PROFIT', 9001, current_date, 'bm-partner-3')$q$,
  :'bm_project', :'bm_cohort', :'bm_p2')) like '%exceed 100%%'
then 1 else 0 end as bm_share_ceiling_enforced;

-- ---------------------------------------------------------------------------
-- 2. Money in: two funding entries, balanced journal, one row per partner.
-- ---------------------------------------------------------------------------
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_partner_money(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'FUNDING', 100000, date '2026-09-01',
    %L, 'دفعة أولى', 'bm-money-1')$q$,
  :'bm_project', :'bm_cohort', :'bm_partner1', :'bm_cash')) as bm_money1 \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_partner_money(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'FUNDING', 50000, date '2026-09-02',
    %L, 'دفعة تانية', 'bm-money-2')$q$,
  :'bm_project', :'bm_cohort', :'bm_partner2', :'bm_cash')) as bm_money2 \gset
select 1/case when (
  select money_in_minor_units='150000' and partner_count=2 and withdrawals_minor_units='0'
    and cycle_status='RUNNING'
  from livestock_batch_money_read where cohort_id=:'bm_cohort'
) then 1 else 0 end as bm_money_in_from_recorded_entries;
select 1/case when (
  select sum(debit_minor_units)=150000 and sum(credit_minor_units)=150000
  from journal_lines jl join journal_batches jb on jb.id=jl.batch_id
  where jb.source_id=:'bm_money1' or jb.source_id=:'bm_money2'
) then 1 else 0 end as bm_funding_journal_balanced;
select 1/case when (
  select count(*)=2 from journal_lines jl join journal_batches jb on jb.id=jl.batch_id
  join semantic_accounts sa on sa.id=jl.account_id
  where jb.source_id in (:'bm_money1',:'bm_money2') and sa.role='BATCH_PARTNER_CAPITAL'
) then 1 else 0 end as bm_partner_capital_credited;
-- Replay posts nothing new and returns the same row.
select (select count(*) from journal_batches) bm_jb_before \gset
select 1/case when bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_partner_money(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'FUNDING', 100000, date '2026-09-01',
    %L, 'دفعة أولى', 'bm-money-1')$q$,
  :'bm_project', :'bm_cohort', :'bm_partner1', :'bm_cash')) = :'bm_money1'
  and (select count(*) from journal_batches) = :bm_jb_before
then 1 else 0 end as bm_money_replay_idempotent;

-- Withdrawal is a recorded drawing, deducted from the partner's share.
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_partner_money(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'WITHDRAWAL', 20000, date '2026-09-10',
    %L, 'سحب تحت الحساب', 'bm-money-3')$q$,
  :'bm_project', :'bm_cohort', :'bm_partner1', :'bm_cash')) as bm_money3 \gset
select 1/case when (
  select paid_in_minor_units='100000' and drawn_minor_units='20000'
  from livestock_batch_partners_read where partner_id=:'bm_partner1'
) then 1 else 0 end as bm_withdrawal_recorded_and_attributed;

-- Ten registered animals, so the head-cost read model has heads to split over.
create or replace function bm_register(p_count integer, p_project uuid, p_cohort uuid) returns integer language plpgsql as $$
declare i integer;
begin
  for i in 1..p_count loop
    perform bm_run('00000000-0000-4000-8000-000000000001', format($q$
      select public.register_livestock_animal(
        '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'MALE', date '2026-08-01', 30, null, %L)$q$,
      p_project, p_cohort, 'BM-' || i::text, 'bm-animal-' || i::text));
  end loop;
  return p_count;
end $$;
select bm_register(10, :'bm_project', :'bm_cohort') as bm_animals_registered;
select 1/case when (select count(*)=10 from public.livestock_animal_cost_read where cohort_id=:'bm_cohort')
then 1 else 0 end as bm_each_head_has_a_cost_row;

-- ---------------------------------------------------------------------------
-- 3. Cost and revenue on the batch: 300000 cost, 480000 cash sale.
-- ---------------------------------------------------------------------------
-- A death adds a loss share carried by the survivors.
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_mortality(
    '10000000-0000-4000-8000-000000000001', %L, %L, 1,
    current_timestamp - interval '1 hour', 'DISEASE', 'نافق مفاجئ',
    'شهادة نفوق', 'BURIAL', null, 'bm-death')$q$, :'bm_project', :'bm_cohort')) as bm_death \gset

select bm_run('00000000-0000-4000-8000-000000000001',
  $$select public.create_party('10000000-0000-4000-8000-000000000001','مورد علف GF030','ORGANIZATION')$$) as bm_supplier \gset
select bm_run('00000000-0000-4000-8000-000000000001',
  $$select public.create_party('10000000-0000-4000-8000-000000000001','مشتري GF030','ORGANIZATION')$$) as bm_buyer \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_cost_obligation(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'علف دفعة GF030',
    300000, 'EGP', current_date, 'EXPENSE', 'bm-cost-obligation')$q$, :'bm_project', :'bm_supplier')) as bm_obligation \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.authorize_cost_obligation('10000000-0000-4000-8000-000000000001',%L,'bm-cost-authorization')$q$,
  :'bm_obligation')) as bm_cost_batch \gset
select id as bm_cost_line from public.journal_lines
 where batch_id=:'bm_cost_batch' and debit_minor_units=300000 limit 1 \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.attribute_livestock_cohort_cost(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 300000,
    'FEED', 'سياسة تحميل GF030', 'مذكرة تحميل', 'bm-cost-attribution')$q$,
  :'bm_project', :'bm_cohort', :'bm_cost_line')) as bm_attribution \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.sell_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'BM-SALE-1', current_date,
    9, 60000, 4000.0, 'CASH', %L, null, 'إذن تسليم', 'bm-sale-1')$q$,
  :'bm_project', :'bm_cohort', :'bm_buyer', :'bm_cash')) as bm_sale \gset

select 1/case when (
  select expenses_minor_units='300000' and revenue_recognized_minor_units='540000'
    and result_minor_units='240000' and return_bps=16000
  from livestock_batch_money_read where cohort_id=:'bm_cohort'
) then 1 else 0 end as bm_batch_result_and_return;
select 1/case when (
  select amount_minor_units=300000 from livestock_batch_expenses_read
  where cohort_id=:'bm_cohort' and cost_category='FEED'
) then 1 else 0 end as bm_expenses_by_category;
select 1/case when (
  select dead_heads=1 and productive_heads=9 and head_cost_minor_units='33333' and loss_share_minor_units='3333'
  from public.livestock_animal_cost_read where cohort_id=:'bm_cohort' limit 1
) then 1 else 0 end as bm_death_share_carried_by_survivors;

select 1/case when (
  select selling_price_per_head_minor_units=60000 and margin_per_head_minor_units=26667
  from public.livestock_animal_cost_read where cohort_id=:'bm_cohort' limit 1
) and (select margin_bps=4444 from livestock_batch_money_read where cohort_id=:'bm_cohort')
then 1 else 0 end as bm_head_price_and_margin;

-- ---------------------------------------------------------------------------
-- 3b. Booking end to end: book, slaughter, deliver, recognize, no double count.
-- ---------------------------------------------------------------------------
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة حجز GF030', 'PURCHASED', date '2026-08-01', 1, 'MIXED', null,
    null, null, null, null, null, 'bm-cohort-b')$q$, :'bm_project', :'bm_herd', :'bm_site')) as bm_cohort_b \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.transition_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'PLANNED', 'ACTIVE',
    'تفعيل', null, 'bm-activate-b')$q$, :'bm_project', :'bm_cohort_b')) as bm_active_b \gset
-- GF-031: the promise is the portion's share of the farm's nominal head weight,
-- so the farm states one here: a quarter of 200 kg is the 50 kg this batch sells.
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_project_nominal_head_weight(
    '10000000-0000-4000-8000-000000000001', %L, 200, 'bm-nominal-200')$q$, :'bm_project')) as bm_nominal \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking(
    '10000000-0000-4000-8000-000000000001', %L, 'عميل تسليم GF030', 'QUARTER',
    current_date, 'PER_PORTION', 50000, 10000, null, 'bm-booking-e2e')$q$, :'bm_project')) as bm_booking_e2e \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter(
    '10000000-0000-4000-8000-000000000001', %L, %L, 1, current_timestamp - interval '30 minutes',
    200, 'CARCASS', null, null, 'bm-slaughter-e2e')$q$, :'bm_project', :'bm_cohort_b')) as bm_slaughter_e2e \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.deliver_livestock_slaughter_booking(
    '10000000-0000-4000-8000-000000000001', %L, %L, current_date, null, 'bm-deliver-e2e')$q$,
  :'bm_project', :'bm_booking_e2e')) as bm_delivered_e2e \gset
select 1/case when (select count(*)=0 from public.livestock_booking_recognitions where booking_id=:'bm_booking_e2e')
then 1 else 0 end as bm_delivery_alone_posts_no_revenue;
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.recognize_livestock_booking_revenue(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'bm-recognize-e2e')$q$,
  :'bm_project', :'bm_booking_e2e', :'bm_cash')) as bm_recognized_e2e \gset
select 1/case when (
  select sum(debit_minor_units)=sum(credit_minor_units) and count(*)=4
  from journal_lines where batch_id=:'bm_recognized_e2e'
) then 1 else 0 end as bm_recognition_journal_balanced;
select 1/case when (
  select booking_revenue_minor_units='50000' and revenue_recognized_minor_units='50000'
    and revenue_collected_minor_units='10000' and receivable_minor_units='40000'
    and sold_weight_kg=50 and price_per_kg_minor_units=1000
  from livestock_batch_money_read where cohort_id=:'bm_cohort_b'
) then 1 else 0 end as bm_booking_revenue_in_batch_money;
select 1/case when bm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.recognize_livestock_booking_revenue(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'bm-recognize-e2e-2')$q$,
  :'bm_project', :'bm_booking_e2e', :'bm_cash')) like '%already recognized%'
then 1 else 0 end as bm_no_double_recognition;
select 1/case when bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.recognize_livestock_booking_revenue(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'bm-recognize-e2e')$q$,
  :'bm_project', :'bm_booking_e2e', :'bm_cash')) = :'bm_recognized_e2e'
then 1 else 0 end as bm_recognition_replay_idempotent;
-- ---------------------------------------------------------------------------
-- 4. Close guards and the computed shares.
-- ---------------------------------------------------------------------------
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking(
    '10000000-0000-4000-8000-000000000001', %L, 'عميل حجز GF030', 'QUARTER',
    current_date, 'PER_PORTION', 50000, 10000, null, 'bm-booking')$q$, :'bm_project')) as bm_booking \gset
select 1/case when bm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.recognize_livestock_booking_revenue(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'bm-recognize-too-early')$q$,
  :'bm_project', :'bm_booking', :'bm_cash')) like '%delivered%'
then 1 else 0 end as bm_booking_revenue_waits_for_delivery;

select 1/case when bm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.close_livestock_batch_money(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'إقفال الدفعة', 'bm-close-1')$q$,
  :'bm_project', :'bm_cohort')) like '%open slaughter booking%'
then 1 else 0 end as bm_close_blocked_by_open_bookings;

-- Cancel the open booking, then close.
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.cancel_livestock_slaughter_booking(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'إلغاء قبل الإقفال')$q$, :'bm_project', :'bm_booking')) as bm_cancel \gset

-- Bookings carry no batch until they are allocated, so the close guard is
-- project-wide. Other suites leave open bookings on this shared project; clear
-- them through the real command before the close.
create or replace function bm_clear_bookings(p_project uuid) returns integer language plpgsql as $$
declare r record; n integer := 0;
begin
  for r in select id from public.livestock_slaughter_bookings
           where project_id = p_project and status in ('OPEN','ALLOCATED') loop
    perform bm_run('00000000-0000-4000-8000-000000000001', format($q$
      select public.cancel_livestock_slaughter_booking(
        '10000000-0000-4000-8000-000000000001', %L, %L, 'تنظيف قبل الإقفال')$q$, p_project, r.id));
    n := n + 1;
  end loop;
  return n;
end $$;
select bm_clear_bookings(:'bm_project') as bm_cleared;

-- Receivable is still open, so this batch cannot close.
select 1/case when bm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.close_livestock_batch_money(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'إقفال', 'bm-close-b')$q$,
  :'bm_project', :'bm_cohort_b')) like '%uncollected%'
then 1 else 0 end as bm_close_blocked_by_uncollected_money;


select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.close_livestock_batch_money(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'إقفال الدفعة', 'bm-close-2')$q$,
  :'bm_project', :'bm_cohort')) as bm_close \gset

select 1/case when (
  select result_minor_units='240000' and revenue_minor_units='540000' and money_in_minor_units='150000'
  from livestock_batch_money_closes where id=:'bm_close'
) then 1 else 0 end as bm_close_snapshot_recorded;
-- Profit 240000. Partner 2 (fixed 10% of revenue 540000) takes 54000 first; partner 1 (pro-rata)
-- takes the remaining 186000, minus 20000 drawn = 166000 due.
select 1/case when (
  select share_basis='PRO_RATA' and share_amount_minor_units='186000'
    and withdrawn_minor_units='20000' and net_due_minor_units='166000'
  from livestock_batch_partner_shares where close_id=:'bm_close' and partner_id=:'bm_partner1'
) then 1 else 0 end as bm_prorata_share_computed;
-- Partner 2: fixed 10% of revenue 540000 = 54000, nothing drawn.
select 1/case when (
  select share_basis='FIXED_REVENUE' and share_amount_minor_units='54000' and net_due_minor_units='54000'
  from livestock_batch_partner_shares where close_id=:'bm_close' and partner_id=:'bm_partner2'
) then 1 else 0 end as bm_revenue_share_computed;
select 1/case when (
  select unallocated_minor_units='0' from livestock_batch_money_read where cohort_id=:'bm_cohort'
) then 1 else 0 end as bm_nothing_left_unallocated;
select 1/case when bm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_partner_money(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'FUNDING', 5000, current_date,
    %L, 'بعد الإقفال', 'bm-money-after-close')$q$,
  :'bm_project', :'bm_cohort', :'bm_partner1', :'bm_cash')) like '%already closed%'
then 1 else 0 end as bm_money_blocked_after_close;
select 1/case when bm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.update_livestock_batch_partner_agreement(
    '10000000-0000-4000-8000-000000000001', %L, 'FINANCIER', 'FIXED_PROFIT', 5000)$q$, :'bm_partner1'))
  like '%frozen%'
then 1 else 0 end as bm_agreement_frozen_after_close;

-- Append-only: the facts cannot be edited or deleted, even by the owner role.
create or replace function bm_owner_catch(p_sql text) returns text language plpgsql as $$
begin
  begin execute p_sql; exception when others then return sqlerrm; end;
  return 'NO_EXCEPTION';
end $$;
select 1/case when bm_owner_catch(format(
  $$delete from public.livestock_batch_partner_money where id=%L$$, :'bm_money1')) like '%append-only%'
then 1 else 0 end as bm_money_rows_are_append_only;

-- ---------------------------------------------------------------------------
-- 5. A fixed share never exceeds the profit still available (no pay from capital).
-- ---------------------------------------------------------------------------
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة سقف GF030', 'PURCHASED', date '2026-08-01', 2, 'MIXED', null,
    null, null, null, null, null, 'bm-cohort-cap')$q$, :'bm_project', :'bm_herd', :'bm_site')) as bm_cohort_cap \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.transition_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'PLANNED', 'ACTIVE',
    'تفعيل', null, 'bm-activate-cap')$q$, :'bm_project', :'bm_cohort_cap')) as bm_active_cap \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.add_livestock_batch_partner(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'OPERATOR', 'FIXED_REVENUE', 9000, current_date, 'bm-cap-p1')$q$,
  :'bm_project', :'bm_cohort_cap', :'bm_p2')) as bm_cap_partner1 \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_batch_partner_money(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'FUNDING', 100000, current_date,
    %L, 'تمويل', 'bm-cap-money')$q$,
  :'bm_project', :'bm_cohort_cap', :'bm_cap_partner1', :'bm_cash')) as bm_cap_money \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.sell_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'BM-SALE-CAP', current_date,
    2, 50000, 600.0, 'CASH', %L, null, 'إذن تسليم', 'bm-sale-cap')$q$,
  :'bm_project', :'bm_cohort_cap', :'bm_buyer', :'bm_cash')) as bm_sale_cap \gset
-- Cost 60000 attributed to this batch: profit is 40000, but the fixed share asks for
-- 90% of revenue 100000 = 90000. The share is capped at the profit available.
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_cost_obligation(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'علف دفعة السقف',
    60000, 'EGP', current_date, 'EXPENSE', 'bm-cap-obligation')$q$, :'bm_project', :'bm_supplier')) as bm_cap_obligation \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.authorize_cost_obligation('10000000-0000-4000-8000-000000000001',%L,'bm-cap-authorization')$q$,
  :'bm_cap_obligation')) as bm_cap_cost_batch \gset
select id as bm_cap_cost_line from public.journal_lines
 where batch_id=:'bm_cap_cost_batch' and debit_minor_units=60000 limit 1 \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.attribute_livestock_cohort_cost(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 60000,
    'FEED', 'سياسة تحميل GF030', 'مذكرة تحميل', 'bm-cap-attribution')$q$,
  :'bm_project', :'bm_cohort_cap', :'bm_cap_cost_line')) as bm_cap_attribution \gset
select bm_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.close_livestock_batch_money(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'إقفال سقف', 'bm-close-cap')$q$,
  :'bm_project', :'bm_cohort_cap')) as bm_close_cap \gset
select 1/case when (
  select share_amount_minor_units='40000' and net_due_minor_units='40000'
  from livestock_batch_partner_shares where close_id=:'bm_close_cap' and partner_id=:'bm_cap_partner1'
) then 1 else 0 end as bm_fixed_share_capped_at_available_profit;
select 1/case when (
  select coalesce(sum(share_amount_minor_units),0) <= greatest(result_minor_units,0)
  from livestock_batch_partner_shares s join livestock_batch_money_closes c on c.id=s.close_id
  where s.close_id=:'bm_close_cap' group by c.result_minor_units
) and (select unallocated_minor_units='0' from livestock_batch_money_read where cohort_id=:'bm_cohort_cap')
then 1 else 0 end as bm_shares_never_exceed_profit;
