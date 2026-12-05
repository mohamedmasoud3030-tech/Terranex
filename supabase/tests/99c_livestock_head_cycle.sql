-- GF-030: the head cycle from purchase to head profitability, including the
-- rules that must never bend: no slaughter under withdrawal, no head
-- slaughtered twice, no delivery before slaughter, no illegal state jump, and
-- a distribution that keeps serving the queue instead of stopping at the
-- first booking it cannot fill.

create or replace function hc_run(p_user uuid,p_sql text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function hc_catch(p_user uuid,p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  begin execute p_sql; exception when others then v:=sqlerrm; reset role; return v; end;
  reset role; return 'NO_EXCEPTION';
end $$;

-- Least privilege: the operator's own session may run the commands, anon may not.
select 1/case when not has_function_privilege('anon',
    'public.record_livestock_head_slaughter(uuid,uuid,uuid,timestamptz,text[],numeric,numeric,bigint,bigint,text,text)','execute')
  and has_function_privilege('authenticated',
    'public.record_livestock_head_slaughter(uuid,uuid,uuid,timestamptz,text[],numeric,numeric,bigint,bigint,text,text)','execute')
  and not has_function_privilege('authenticated',
    'public.gf030_allocate_slaughter(uuid,uuid,uuid,numeric,integer)','execute')
then 1 else 0 end as hc_grants_least_privilege;

select id as hc_project from public.investment_projects where internal_reference='GF020-LS-A' \gset
select id as hc_herd from public.livestock_herds where internal_reference='HERD-A' and project_id=:'hc_project' \gset
select id as hc_site from public.livestock_sites where internal_reference='SITE-A' and project_id=:'hc_project' \gset

select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة دورة الرأس', 'PURCHASED', date '2026-09-01', 8, 'MIXED', null,
    null, null, null, null, null, 'hc-cohort')$q$, :'hc_project', :'hc_herd', :'hc_site')) as hc_cohort \gset
select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.transition_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'PLANNED', 'ACTIVE',
    'تفعيل', null, 'hc-activate')$q$, :'hc_project', :'hc_cohort')) as hc_active \gset

-- Cycle assumptions: 40 kg is the target, half the live weight is meat.
select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_head_cycle_settings(
    '10000000-0000-4000-8000-000000000001', %L, 40, 50, 'hc-settings')$q$, :'hc_project')) as hc_settings \gset
select 1/case when (select target_weight_kg=40 and yield_pct=50
  from public.livestock_head_cycle_settings where project_id=:'hc_project') then 1 else 0 end as hc_settings_saved;

-- 1. Purchase and entry: 35 kg bought at 200 EGP/kg, arrival 34 kg.
select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_head_entry(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'HC-01', 'MALE', 'MARKET', 'سوق الإسكندرية',
    date '2026-09-01', 35, 20000, 30000, date '2026-09-02', 34, null, 'hc-entry-1')$q$,
  :'hc_project', :'hc_cohort')) as hc_a1 \gset
select 1/case when (select purchase_weight_kg='35.000' and arrival_weight_kg='34.000' and source_kind='MARKET'
  from public.livestock_head_entries where animal_id=:'hc_a1') then 1 else 0 end as hc_entry_records_purchase_and_arrival;

-- A head cannot gain weight on the truck.
select 1/case when hc_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_head_entry(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'HC-99', 'MALE', 'MARKET', null,
    date '2026-09-01', 30, 20000, 0, date '2026-09-02', 33, null, 'hc-entry-bad')$q$,
  :'hc_project', :'hc_cohort')) like '%does not gain weight%' then 1 else 0 end as hc_arrival_above_purchase_rejected;

-- 2. Fattening: weights and the feed/treatment bill carried by the head.
select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_head_weight(
    '10000000-0000-4000-8000-000000000001', %L, %L, date '2026-10-01', 39, null, 'hc-weight-1')$q$,
  :'hc_project', :'hc_a1')) as hc_w1 \gset
select 1/case when (select readiness='GROWING' and current_weight_kg='39.000'
  from public.livestock_head_readiness_read where animal_id=:'hc_a1') then 1 else 0 end as hc_below_target_is_growing;

select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_head_weight(
    '10000000-0000-4000-8000-000000000001', %L, %L, date '2026-11-01', 45, null, 'hc-weight-2')$q$,
  :'hc_project', :'hc_a1')) as hc_w2 \gset
select 1/case when (select readiness='READY' and current_weight_kg='45.000'
  from public.livestock_head_readiness_read where animal_id=:'hc_a1') then 1 else 0 end as hc_target_weight_is_ready;

select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_head_cost(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'FEED', 250000, date '2026-11-01', 'علف', 'hc-cost-feed')$q$,
  :'hc_project', :'hc_a1')) as hc_c1 \gset
select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_head_cost(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'HEALTH', 20000, date '2026-11-02', 'تحصين', 'hc-cost-health')$q$,
  :'hc_project', :'hc_a1')) as hc_c2 \gset
select 1/case when (select cost_so_far_minor_units='270000'
  from public.livestock_head_readiness_read where animal_id=:'hc_a1') then 1 else 0 end as hc_cost_so_far;

-- 3. Treatment with a 10-day withdrawal: the head is not ready and cannot be
--    slaughtered while the drug is still in it.
select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_medicine_product(
    '10000000-0000-4000-8000-000000000001', %L, 'MED-HC-1', 'أوكسي تتراسيكلين', 'MEDICINE',
    'oxytetracycline', 10, null, 'hc-med-1')$q$, :'hc_project')) as hc_med \gset
select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'HC-02', 'MALE', date '2026-09-01', 36, null, 'hc-animal-2')$q$, :'hc_project', :'hc_cohort')) as hc_a2 \gset
select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_health_event(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 'TREATMENT', 'RESPIRATORY', 'التهاب رئوي',
    %L, 10, 'ML', 'INJECTION', now(), 'د. أحمد', null, null, 'hc-treatment-1')$q$,
  :'hc_project', :'hc_cohort', :'hc_a2', :'hc_med')) as hc_he \gset
select 1/case when (select readiness='WITHDRAWAL' and withdrawal_until > now()
  from public.livestock_head_readiness_read where animal_id=:'hc_a2') then 1 else 0 end as hc_withdrawal_blocks_readiness;

select 1/case when hc_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_head_slaughter(
    '10000000-0000-4000-8000-000000000001', %L, %L, now(), array['HC-02'], 45, 50, 150000, 50000, null, 'hc-slaughter-bad')$q$,
  :'hc_project', :'hc_cohort')) like '%under drug withdrawal%' then 1 else 0 end as hc_withdrawal_blocks_slaughter;

-- 4. Bookings: quarter (per portion), half (per kilo), whole (per portion).
select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'أحمد', 'QUARTER', date '2026-11-05', 'PER_PORTION', 337500, 100000, null, 'hc-book-1')$q$, :'hc_project')) as hc_b1 \gset
select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'منى', 'HALF', date '2026-11-06', 'PER_KG', 60000, 0, null, 'hc-book-2')$q$, :'hc_project')) as hc_b2 \gset
select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'علي', 'WHOLE', date '2026-11-07', 'PER_PORTION', 1350000, 0, null, 'hc-book-3')$q$, :'hc_project')) as hc_b3 \gset

-- 5. Slaughter one head: 45 kg live, 50% yield -> 22.5 kg, four shares.
select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_head_slaughter(
    '10000000-0000-4000-8000-000000000001', %L, %L, now(), array['HC-01'], 45, 50, 150000, 50000,
    null, 'hc-slaughter-1')$q$, :'hc_project', :'hc_cohort')) as hc_s1 \gset
select 1/case when (select heads=1 and net_meat_kg='22.500' and yield_pct='50.00'
  from public.livestock_slaughter_events where id=:'hc_s1') then 1 else 0 end as hc_slaughter_records_meat;
select 1/case when (select status='SLAUGHTERED' from public.livestock_animal_register_read where animal_id=:'hc_a1')
  then 1 else 0 end as hc_head_leaves_register;

-- Distribution: quarter and half fit; the whole booking takes one share now
-- and stays waiting for the rest instead of blocking the queue.
select 1/case when (select status='ALLOCATED' and allocated_units=1 and allocated_weight_kg='5.625'
    from public.livestock_slaughter_bookings where id=:'hc_b1')
  and (select status='ALLOCATED' and allocated_units=2 and allocated_weight_kg='11.250'
    from public.livestock_slaughter_bookings where id=:'hc_b2')
  and (select status='PARTIAL' and allocated_units=1 and allocated_weight_total_kg='5.625'
    from public.livestock_slaughter_bookings where id=:'hc_b3')
then 1 else 0 end as hc_partial_allocation_continues;

select 1/case when (select allocated_units=4 and unallocated_units=0
  from public.livestock_slaughter_events_read where id=:'hc_s1') then 1 else 0 end as hc_no_meat_left_unbooked;

-- 6. Delivery: only a booking that received its whole share, and the amount
--    follows the price basis.
select 1/case when hc_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    date '2026-11-10', null, 'hc-deliver-partial')$q$, :'hc_project', :'hc_b3'))
  like '%only an allocated booking%' then 1 else 0 end as hc_partial_booking_cannot_be_delivered;

select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    date '2026-11-10', null, 'hc-deliver-1')$q$, :'hc_project', :'hc_b1')) as hc_d1 \gset
select 1/case when (select total_minor_units='337500' and remaining_minor_units='237500'
  from public.livestock_slaughter_bookings where id=:'hc_b1') then 1 else 0 end as hc_per_portion_delivery;

select hc_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    date '2026-11-10', null, 'hc-deliver-2')$q$, :'hc_project', :'hc_b2')) as hc_d2 \gset
select 1/case when (select total_minor_units='675000' and delivered_weight_kg='11.250'
  from public.livestock_slaughter_bookings where id=:'hc_b2') then 1 else 0 end as hc_per_kg_delivery;
