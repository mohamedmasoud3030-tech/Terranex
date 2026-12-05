-- GF-029: animal register, slaughter (separate from mortality), bookings with
-- first-come-first-served allocation, delivery amounts, grants and rollback.

create or replace function sl_run(p_user uuid,p_sql text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function sl_int(p_user uuid,p_sql text) returns integer language plpgsql as $$
declare v integer;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function sl_catch(p_user uuid,p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  begin execute p_sql; exception when others then v:=sqlerrm; reset role; return v; end;
  reset role; return 'NO_EXCEPTION';
end $$;

select 1/case when not has_function_privilege('anon',
  'public.record_livestock_slaughter(uuid,uuid,uuid,integer,timestamptz,numeric,text,text[],text,text,numeric)','execute')
  and has_function_privilege('authenticated',
  'public.record_livestock_slaughter(uuid,uuid,uuid,integer,timestamptz,numeric,text,text[],text,text,numeric)','execute')
  and not has_function_privilege('anon',
  'public.deliver_livestock_slaughter_booking(uuid,uuid,uuid,date,numeric,text)','execute')
then 1 else 0 end as sl_grants_authenticated_only;

select id as sl_project from public.investment_projects where internal_reference='GF020-LS-A' \gset
select id as sl_herd from public.livestock_herds where internal_reference='HERD-A' and project_id=:'sl_project' \gset
select id as sl_site from public.livestock_sites where internal_reference='SITE-A' and project_id=:'sl_project' \gset

select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة ذبح', 'PURCHASED', date '2026-08-01', 20, 'MIXED', null,
    null, null, null, null, null, 'sl-cohort')$q$, :'sl_project', :'sl_herd', :'sl_site')) as sl_cohort \gset
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.transition_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'PLANNED', 'ACTIVE',
    'تفعيل', null, 'sl-activate')$q$, :'sl_project', :'sl_cohort')) as sl_active \gset

-- Register three animals by owner number.
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'K-101', 'MALE', date '2026-08-01', 31.5, null, 'sl-animal-1')$q$, :'sl_project', :'sl_cohort')) as sl_a1 \gset
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'K-102', 'FEMALE', date '2026-08-01', 28, null, 'sl-animal-2')$q$, :'sl_project', :'sl_cohort')) as sl_a2 \gset
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'K-103', null, date '2026-08-02', null, null, 'sl-animal-3')$q$, :'sl_project', :'sl_cohort')) as sl_a3 \gset
select 1/case when (select count(*)=3 from livestock_animal_register_read
  where cohort_id=:'sl_cohort' and status='ACTIVE' and species is not null) then 1 else 0 end as sl_register_shows_three;
select 1/case when (select entry_weight_kg='31.500' and entry_date=date '2026-08-01' and owner_number='K-101'
  from livestock_animal_register_read where animal_id=:'sl_a1') then 1 else 0 end as sl_register_entry_facts;
select 1/case when sl_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'k 101', 'MALE', date '2026-08-01', 30, null, 'sl-animal-dup')$q$, :'sl_project', :'sl_cohort'))
  like '%already exists%' then 1 else 0 end as sl_duplicate_number_rejected;
-- Replay of the same registration returns the same animal.
select 1/case when sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'K-101', 'MALE', date '2026-08-01', 31.5, null, 'sl-animal-1')$q$, :'sl_project', :'sl_cohort'))=:'sl_a1'
  then 1 else 0 end as sl_register_replay_same;

-- Three bookings, in booking order: quarter, half (per kg), whole.
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'أحمد', 'QUARTER', date '2026-12-01', 'PER_PORTION', 50000, 10000, null, 'sl-book-1')$q$, :'sl_project')) as sl_b1 \gset
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'منى', 'HALF', date '2026-12-02', 'PER_KG', 10000, 20000, null, 'sl-book-2')$q$, :'sl_project')) as sl_b2 \gset
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'علي', 'WHOLE', date '2026-12-03', 'PER_PORTION', 400000, 0, null, 'sl-book-3')$q$, :'sl_project')) as sl_b3 \gset
select 1/case when sl_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'سعد', 'HALF', date '2026-12-03', 'PER_PORTION', 1000, 2000, null, 'sl-book-bad')$q$, :'sl_project'))
  like '%deposit exceeds%' then 1 else 0 end as sl_deposit_above_price_rejected;
select 1/case when (select count(*)=3 from livestock_slaughter_bookings_read
  where project_id=:'sl_project' and status='OPEN') then 1 else 0 end as sl_three_open_bookings;

select now() as sl_at \gset
-- Slaughter 1 head, 20 kg, with animal K-101. Capacity 4 units: quarter(1)+half(2) fit, whole(4) stays open.
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001', %L, %L,
    1, %L::timestamptz, 20, 'CARCASS', array['K-101'], null, 'sl-slaughter-1')$q$, :'sl_project', :'sl_cohort', :'sl_at')) as sl_s1 \gset
select 1/case when (select current_quantity=19 and mortality=0 from livestock_cohort_quantity_rollforward where cohort_id=:'sl_cohort')
  then 1 else 0 end as sl_slaughter_reduces_headcount_not_mortality;
select 1/case when (select slaughtered_quantity=1 from livestock_cohort_slaughter_read where cohort_id=:'sl_cohort')
  then 1 else 0 end as sl_slaughter_counted_separately;
select 1/case when (select mortality_quantity=0 and quantity_basis=20 and rate_status='OK'
  from livestock_cohort_mortality_rate_read where cohort_id=:'sl_cohort') then 1 else 0 end as sl_mortality_rate_ignores_slaughter;
select 1/case when (select status='SLAUGHTERED' and slaughter_event_id=:'sl_s1' from livestock_animal_register_read where animal_id=:'sl_a1')
  then 1 else 0 end as sl_animal_marked_slaughtered;
-- GF-030: the quarter and the half take their whole share, and the whole
-- animal takes what is left (5 of 20 kg) instead of being skipped. It stays
-- waiting as a partial booking for the next slaughter.
select 1/case when (select status='ALLOCATED' and allocated_weight_kg='5.000' from livestock_slaughter_bookings_read where id=:'sl_b1')
  and (select status='ALLOCATED' and allocated_weight_kg='10.000' from livestock_slaughter_bookings_read where id=:'sl_b2')
  and (select status='PARTIAL' and allocated_weight_kg='5.000' and target_weight_kg='20.000' and remaining_weight_kg='15.000'
         from livestock_slaughter_bookings_read where id=:'sl_b3') then 1 else 0 end as sl_allocation_in_booking_order;
select 1/case when (select capacity_units=4 and allocated_units=4 and unallocated_units=0 and animal_count=1
  and allocated_weight_kg='20.000' and available_weight_kg='0.000'
  from livestock_slaughter_events_read where id=:'sl_s1') then 1 else 0 end as sl_event_allocation_counts;

-- Topped up from the second head: promise still 20 kg, allocation 4 units and
-- the real 20.375 kg that left. The 0.375 kg over the promise is real weight.
select 1/case when (select status='ALLOCATED' and allocated_units=4 and allocated_weight_total_kg='20.375'
    from livestock_slaughter_bookings_read where id=:'sl_b3') then 1 else 0 end as sl_topped_up_units_recorded;

-- Replay posts nothing new.
select (select count(*) from livestock_quantity_events where event_type='SLAUGHTER') sl_events_before \gset
select 1/case when sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001', %L, %L,
    1, %L::timestamptz, 20, 'CARCASS', array['K-101'], null, 'sl-slaughter-1')$q$, :'sl_project', :'sl_cohort', :'sl_at'))=:'sl_s1'
  and (select count(*) from livestock_quantity_events where event_type='SLAUGHTER')=:sl_events_before
  then 1 else 0 end as sl_slaughter_replay_same;

-- Failures leave nothing behind.
select 1/case when sl_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001', %L, %L,
    500, now(), 9000, 'LIVE', null, null, 'sl-slaughter-over')$q$, :'sl_project', :'sl_cohort'))
  like '%exceeds the current derived quantity%' then 1 else 0 end as sl_overslaughter_rejected;
select 1/case when sl_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001', %L, %L,
    2, now(), 40, 'LIVE', array['K-102'], null, 'sl-slaughter-mismatch')$q$, :'sl_project', :'sl_cohort'))
  like '%must match the number of heads%' then 1 else 0 end as sl_numbers_must_match_heads;
select 1/case when sl_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001', %L, %L,
    1, now(), 20, 'LIVE', array['K-101'], null, 'sl-slaughter-again')$q$, :'sl_project', :'sl_cohort'))
  like '%already left%' then 1 else 0 end as sl_slaughtered_animal_cannot_repeat;
select 1/case when sl_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001', %L, %L,
    1, now(), 0, 'LIVE', null, null, 'sl-slaughter-noweight')$q$, :'sl_project', :'sl_cohort'))
  like '%weight is required%' then 1 else 0 end as sl_weight_required;
select 1/case when (select count(*) from livestock_quantity_events where event_type='SLAUGHTER')=:sl_events_before
  and (select current_quantity=19 from livestock_cohort_quantity_rollforward where cohort_id=:'sl_cohort')
  then 1 else 0 end as sl_failures_leave_nothing;

-- Quantity ledger refuses a SLAUGHTER row that did not come from a slaughter event.
select 1/case when sl_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_mortality('10000000-0000-4000-8000-000000000001', %L, %L,
    1, now(), 'UNKNOWN', null, null, null, 'sl-mortality-1')$q$, :'sl_project', :'sl_cohort'))='NO_EXCEPTION'
  then 1 else 0 end as sl_mortality_still_works;
select 1/case when (select mortality_quantity=1 and quantity_basis=20 from livestock_cohort_mortality_rate_read where cohort_id=:'sl_cohort')
  and (select slaughtered_quantity=1 from livestock_cohort_slaughter_read where cohort_id=:'sl_cohort')
  then 1 else 0 end as sl_mortality_and_slaughter_stay_separate;
do $$ begin
  begin
    insert into public.livestock_quantity_events(organization_id,project_id,cohort_id,event_type,quantity,effective_at,recorded_by,idempotency_key,request_hash)
    select organization_id,project_id,cohort_id,'SLAUGHTER',1,now(),recorded_by,'plain-direct-insert-1',repeat('a',64)
    from public.livestock_quantity_events where event_type='SLAUGHTER' limit 1;
    raise exception 'DIRECT_SLAUGHTER_INSERT_ALLOWED';
  exception when others then
    if sqlerrm like 'DIRECT_SLAUGHTER_INSERT_ALLOWED' then raise; end if;
  end;
end $$;

-- Delivery: per-kg total = 10000 x 10 kg = 100000, deposit 20000 -> 80000 left.
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    date '2026-12-05', null, 'sl-deliver-2')$q$, :'sl_project', :'sl_b2')) as sl_d2 \gset
select 1/case when (select status='DELIVERED' and total_minor_units='100000' and remaining_minor_units='80000' and delivered_weight_kg='10.000'
  from livestock_slaughter_bookings_read where id=:'sl_b2') then 1 else 0 end as sl_per_kg_delivery_total_and_remaining;
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    date '2026-12-05', null, 'sl-deliver-1')$q$, :'sl_project', :'sl_b1')) as sl_d1 \gset
select 1/case when (select total_minor_units='50000' and remaining_minor_units='40000'
  from livestock_slaughter_bookings_read where id=:'sl_b1') then 1 else 0 end as sl_per_portion_delivery_total;
select 1/case when sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    date '2026-12-05', null, 'sl-deliver-2')$q$, :'sl_project', :'sl_b2'))=:'sl_b2' then 1 else 0 end as sl_delivery_replay_same;
select 1/case when sl_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    date '2026-12-05', null, 'sl-deliver-other')$q$, :'sl_project', :'sl_b2'))
  like '%only an allocated booking%' then 1 else 0 end as sl_double_delivery_rejected;
select 1/case when sl_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    date '2026-12-05', null, 'sl-deliver-3')$q$, :'sl_project', :'sl_b3'))
  like '%only an allocated booking%' then 1 else 0 end as sl_open_booking_cannot_deliver;

-- Delivery posts no accounting entry.
select (select count(*) from journal_batches) sl_jb_before \gset
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'هدى', 'QUARTER', date '2026-12-04', 'PER_PORTION', 30000, 0, null, 'sl-book-4')$q$, :'sl_project')) as sl_b4 \gset
select 1/case when (select count(*) from journal_batches)=:sl_jb_before then 1 else 0 end as sl_booking_posts_no_journal;

-- Second slaughter (2 heads, 41 kg): capacity 8; whole (4) then quarter (1) in booking order.
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001', %L, %L,
    2, now(), 41, 'CARCASS', null, null, 'sl-slaughter-2')$q$, :'sl_project', :'sl_cohort')) as sl_s2 \gset
-- The partial booking keeps its original share (20 kg) and is topped up from
-- the next slaughter; the new quarter booking takes its own share.
select 1/case when (select status='ALLOCATED' and target_weight_kg='20.000' and allocated_weight_kg='20.000'
    from livestock_slaughter_bookings_read where id=:'sl_b3')
  and (select status='ALLOCATED' and slaughter_event_id=:'sl_s2' from livestock_slaughter_bookings_read where id=:'sl_b4')
  and (select allocated_units=4 and unallocated_units=4 from livestock_slaughter_events_read where id=:'sl_s2')
  and (select count(*)=2 from livestock_booking_allocations where booking_id=:'sl_b3')
-- Topped up from the second head: promise still 20 kg, allocation 4 units and
-- the real 20.375 kg that left. The 0.375 kg over the promise is real weight.
select 1/case when (select status='ALLOCATED' and allocated_units=4 and allocated_weight_total_kg='20.375'
    from livestock_slaughter_bookings_read where id=:'sl_b3') then 1 else 0 end as sl_topped_up_units_recorded;
  then 1 else 0 end as sl_second_slaughter_serves_waiting_bookings;

-- Cancel an allocated booking; a delivered one cannot be canceled.
select sl_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.cancel_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L, 'العميل لغى')$q$,
  :'sl_project', :'sl_b4')) as sl_c4 \gset
select 1/case when (select status='CANCELED' from livestock_slaughter_bookings_read where id=:'sl_b4') then 1 else 0 end as sl_booking_canceled;
select 1/case when sl_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.cancel_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L, 'محاولة')$q$,
  :'sl_project', :'sl_b1')) like '%delivered booking cannot be canceled%' then 1 else 0 end as sl_delivered_booking_cannot_cancel;

-- Dead and sold animals.
select sl_int('00000000-0000-4000-8000-000000000001', format($q$
  select public.mark_livestock_animals_exit('10000000-0000-4000-8000-000000000001', %L, %L,
    array['K-102'], 'DEAD', current_date, 'DISEASE', 'sl-exit-dead')$q$, :'sl_project', :'sl_cohort')) as sl_dead_n \gset
select 1/case when :sl_dead_n=1 and (select status='DEAD' from livestock_animal_register_read where animal_id=:'sl_a2')
  and (select mortality_quantity=2 from livestock_cohort_mortality_rate_read where cohort_id=:'sl_cohort')
  then 1 else 0 end as sl_dead_marks_animal_and_records_mortality;
select (select current_quantity from livestock_cohort_quantity_rollforward where cohort_id=:'sl_cohort') sl_qty_before_sold \gset
select sl_int('00000000-0000-4000-8000-000000000001', format($q$
  select public.mark_livestock_animals_exit('10000000-0000-4000-8000-000000000001', %L, %L,
    array['K-103'], 'SOLD', current_date, null, 'sl-exit-sold')$q$, :'sl_project', :'sl_cohort')) as sl_sold_n \gset
select 1/case when (select status='SOLD' from livestock_animal_register_read where animal_id=:'sl_a3')
  and (select current_quantity=:sl_qty_before_sold from livestock_cohort_quantity_rollforward where cohort_id=:'sl_cohort')
  then 1 else 0 end as sl_sold_tag_changes_no_quantity;
select 1/case when sl_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.mark_livestock_animals_exit('10000000-0000-4000-8000-000000000001', %L, %L,
    array['K-103'], 'DEAD', current_date, 'DISEASE', 'sl-exit-dead-2')$q$, :'sl_project', :'sl_cohort'))
  like '%already left%' then 1 else 0 end as sl_exited_animal_cannot_exit_twice;

-- A stranger is refused.
select 1/case when sl_catch('00000000-0000-4000-8000-0000000000ff', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'غريب', 'HALF', date '2026-12-03', 'PER_PORTION', 1000, 0, null, 'sl-book-stranger')$q$, :'sl_project'))
  like '%forbidden%' then 1 else 0 end as sl_non_member_refused;
