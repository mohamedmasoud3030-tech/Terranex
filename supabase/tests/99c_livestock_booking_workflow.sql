-- GF-030: the realistic slaughter-to-booking workflow, end to end.
--
-- The farm slaughters the heads it has, gives every booking its share in
-- booking order, keeps a booking that is short waiting as a partial booking,
-- and tops it up from the next slaughter. Meat no booking took stays available
-- to sell. A cancel records the deposit decision and releases the meat, and no
-- money moves anywhere.

create or replace function wf_run(p_user uuid,p_sql text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function wf_int(p_user uuid,p_sql text) returns integer language plpgsql as $$
declare v integer;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function wf_catch(p_user uuid,p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  begin execute p_sql; exception when others then v:=sqlerrm; reset role; return v; end;
  reset role; return 'NO_EXCEPTION';
end $$;

select 1/case when not has_function_privilege('anon',
  'public.cancel_livestock_slaughter_booking(uuid,uuid,uuid,text,text,text)','execute')
  and has_function_privilege('authenticated',
  'public.cancel_livestock_slaughter_booking(uuid,uuid,uuid,text,text,text)','execute')
  and not has_function_privilege('anon',
  'public.record_livestock_slaughter(uuid,uuid,uuid,integer,timestamptz,numeric,text,text[],text,text,numeric)','execute')
then 1 else 0 end as wf_commands_authenticated_only;

select 1/case when not has_table_privilege('anon','public.livestock_booking_allocations','select')
  and has_table_privilege('authenticated','public.livestock_booking_allocations','select')
  and not has_table_privilege('anon','public.livestock_meat_stock_read','select')
then 1 else 0 end as wf_new_objects_authenticated_only;

select id as wf_project from public.investment_projects where internal_reference='GF020-LS-A' \gset
select id as wf_herd from public.livestock_herds where internal_reference='HERD-A' and project_id=:'wf_project' \gset
select id as wf_site from public.livestock_sites where internal_reference='SITE-A' and project_id=:'wf_project' \gset

-- GF-031: the promise is the portion's nominal share, so the project states its
-- nominal net head weight once (20 kg here) and every booking is promised a
-- fraction of that number, never a fraction of whichever head lands first.
select wf_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_profile(
    '10000000-0000-4000-8000-000000000001', %L, 'wf profile', 'wf-profile')$q$, :'wf_project')) as wf_profile_ready \gset
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_project_nominal_head_weight(
    '10000000-0000-4000-8000-000000000001', %L, 20, 'wf-nominal')$q$, :'wf_project')) as wf_nominal \gset

select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة التسلسل', 'PURCHASED', date '2026-09-01', 10, 'MIXED', null,
    null, null, null, null, null, 'wf-cohort')$q$, :'wf_project', :'wf_herd', :'wf_site')) as wf_cohort \gset
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.transition_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'PLANNED', 'ACTIVE',
    'تفعيل', null, 'wf-activate')$q$, :'wf_project', :'wf_cohort')) as wf_active \gset

select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'W-1', 'MALE', date '2026-09-01', 45, null, 'wf-animal-1')$q$, :'wf_project', :'wf_cohort')) as wf_a1 \gset
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'W-2', 'MALE', date '2026-09-01', 47, null, 'wf-animal-2')$q$, :'wf_project', :'wf_cohort')) as wf_a2 \gset
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'W-3', 'FEMALE', date '2026-09-02', 44, null, 'wf-animal-3')$q$, :'wf_project', :'wf_cohort')) as wf_a3 \gset

-- Three bookings in booking order: half, quarter, half. The third one is the
-- customer who only gets part of his share from the first slaughter.
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'أحمد', 'HALF', date '2026-12-10', 'PER_PORTION', 200000, 50000, null, 'wf-book-a')$q$, :'wf_project')) as wf_ba \gset
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'منى', 'QUARTER', date '2026-12-10', 'PER_PORTION', 110000, 0, null, 'wf-book-b')$q$, :'wf_project')) as wf_bb \gset
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'حسن', 'HALF', date '2026-12-11', 'PER_KG', 12000, 0, null, 'wf-book-c')$q$, :'wf_project')) as wf_bc \gset

select now() as wf_at \gset
select (select count(*) from journal_batches) wf_jb_before \gset
select (select available_weight_kg::numeric from livestock_meat_stock_read where project_id=:'wf_project') wf_stock_start \gset

-- First slaughter: one head, 20 kg after slaughter, 45 kg live.
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001', %L, %L,
    1, %L::timestamptz, 20, 'CARCASS', array['W-1'], null, 'wf-slaughter-1', 45)$q$,
  :'wf_project', :'wf_cohort', :'wf_at')) as wf_s1 \gset

select 1/case when (select status='ALLOCATED' and allocated_weight_kg='10.000' and target_weight_kg='10.000'
  from livestock_slaughter_bookings_read where id=:'wf_ba') then 1 else 0 end as wf_first_booking_fully_served;
select 1/case when (select status='ALLOCATED' and allocated_weight_kg='5.000'
  from livestock_slaughter_bookings_read where id=:'wf_bb') then 1 else 0 end as wf_quarter_fully_served;

-- The third booking takes what is left instead of being skipped: 5 of 10 kg.
select 1/case when (select status='PARTIAL' and target_weight_kg='10.000' and allocated_weight_kg='5.000'
  and remaining_weight_kg='5.000' and slaughter_event_id=:'wf_s1'
  from livestock_slaughter_bookings_read where id=:'wf_bc') then 1 else 0 end as wf_short_booking_is_partial_with_shortfall;
select 1/case when (select count(*)=1 from livestock_booking_allocations where booking_id=:'wf_bc' and released_at is null)
  then 1 else 0 end as wf_allocation_ledger_row_written;
select 1/case when (select total_weight_kg='20.000' and live_weight_kg='45.000' and weight_basis='CARCASS'
  from livestock_slaughter_events_read where id=:'wf_s1') then 1 else 0 end as wf_live_weight_stored_separately;
select 1/case when (select allocated_weight_kg='20.000' and available_weight_kg='0.000'
  from livestock_slaughter_events_read where id=:'wf_s1') then 1 else 0 end as wf_first_slaughter_fully_booked;

-- A partial booking is not deliverable yet.
select 1/case when wf_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    date '2026-12-11', null, 'wf-deliver-early')$q$, :'wf_project', :'wf_bc'))
  like '%only an allocated booking%' then 1 else 0 end as wf_partial_booking_cannot_be_delivered;

-- Second slaughter: one head, 22 kg. It tops the short booking up, and the
-- rest stays available to sell.
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001', %L, %L,
    1, %L::timestamptz, 22, 'CARCASS', array['W-2'], null, 'wf-slaughter-2', null)$q$,
  :'wf_project', :'wf_cohort', :'wf_at')) as wf_s2 \gset

select 1/case when (select status='ALLOCATED' and target_weight_kg='10.000' and allocated_weight_kg='10.000'
  and remaining_weight_kg='0.000' from livestock_slaughter_bookings_read where id=:'wf_bc')
  then 1 else 0 end as wf_second_slaughter_completes_the_booking;
select 1/case when (select count(*)=2 from livestock_booking_allocations where booking_id=:'wf_bc' and released_at is null)
  then 1 else 0 end as wf_short_booking_took_meat_from_both_slaughters;
select 1/case when (select allocated_weight_kg='5.000' and available_weight_kg='17.000'
  from livestock_slaughter_events_read where id=:'wf_s2') then 1 else 0 end as wf_second_slaughter_keeps_the_rest_available;
-- 42 kg slaughtered in this test, 25 kg taken by bookings: the difference is
-- still available to sell on top of whatever the project already had.
select 1/case when (select available_weight_kg::numeric from livestock_meat_stock_read where project_id=:'wf_project')
  = :wf_stock_start::numeric + 17 then 1 else 0 end as wf_project_meat_stock;

-- Delivery fixes the amount from the whole share, not from the last slaughter.
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    date '2026-12-12', null, 'wf-deliver-c')$q$, :'wf_project', :'wf_bc')) as wf_dc \gset
select 1/case when (select status='DELIVERED' and delivered_weight_kg='10.000'
  and total_minor_units='120000' and remaining_minor_units='120000'
  from livestock_slaughter_bookings_read where id=:'wf_bc') then 1 else 0 end as wf_delivery_amount_uses_whole_share;
select 1/case when wf_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    date '2026-12-12', null, 'wf-deliver-c-again')$q$, :'wf_project', :'wf_bc'))
  like '%only an allocated booking%' then 1 else 0 end as wf_delivered_booking_cannot_be_delivered_again;

-- A cancel records the deposit decision and gives the meat back to stock.
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'سامي', 'HALF', date '2026-12-13', 'PER_PORTION', 200000, 100000, null, 'wf-book-d')$q$, :'wf_project')) as wf_bd \gset
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001', %L, %L,
    1, %L::timestamptz, 20, 'CARCASS', array['W-3'], null, 'wf-slaughter-3', null)$q$,
  :'wf_project', :'wf_cohort', :'wf_at')) as wf_s3 \gset
select 1/case when (select status='ALLOCATED' and allocated_weight_kg='10.000'
  from livestock_slaughter_bookings_read where id=:'wf_bd') then 1 else 0 end as wf_fourth_booking_allocated;
select (select available_weight_kg from livestock_meat_stock_read where project_id=:'wf_project') wf_stock_before_cancel \gset

select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.cancel_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    'العميل سافر', 'KEPT_BY_FARM', 'اتفقنا يتحجز لحجز جديد')$q$, :'wf_project', :'wf_bd')) as wf_cd \gset
select 1/case when (select status='CANCELED' and deposit_disposition='KEPT_BY_FARM'
  and deposit_disposition_note='اتفقنا يتحجز لحجز جديد' and deposit_minor_units='100000'
  from livestock_slaughter_bookings_read where id=:'wf_bd') then 1 else 0 end as wf_cancel_records_deposit_decision;
select 1/case when (select count(*)=1 from livestock_booking_allocations
  where booking_id=:'wf_bd' and released_at is not null and release_reason is not null)
  then 1 else 0 end as wf_cancel_releases_the_allocation;
select 1/case when (select available_weight_kg::numeric from livestock_meat_stock_read where project_id=:'wf_project')
  = :wf_stock_before_cancel::numeric + 10 then 1 else 0 end as wf_cancel_returns_meat_to_stock;
select 1/case when (select count(*) from journal_batches)=:wf_jb_before then 1 else 0 end as wf_booking_lifecycle_posts_no_journal;

-- The lifecycle is guarded in the database, not only on the screen.
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'نادية', 'QUARTER', date '2026-12-14', 'PER_PORTION', 110000, 0, null, 'wf-book-e')$q$, :'wf_project')) as wf_be \gset
do $$
declare v text;
begin
  begin
    update public.livestock_slaughter_bookings set status='DELIVERED', delivered_on=current_date,
      total_minor_units=1, remaining_minor_units=1
     where id = (select id from public.livestock_slaughter_bookings where customer_name='نادية' and status='OPEN');
    raise exception 'DIRECT_DELIVERY_ALLOWED';
  exception when others then
    if sqlerrm like 'DIRECT_DELIVERY_ALLOWED' then raise; end if;
    if sqlerrm not like '%cannot move from OPEN to DELIVERED%' then raise exception 'unexpected: %', sqlerrm; end if;
  end;
end $$;
do $$
begin
  begin
    update public.livestock_slaughter_bookings set status='PARTIAL', allocated_weight_kg=1, target_weight_kg=5
     where customer_name='نادية' and status='OPEN';
    raise exception 'PARTIAL_WITHOUT_SLAUGHTER_ALLOWED';
  exception when others then
    if sqlerrm like 'PARTIAL_WITHOUT_SLAUGHTER_ALLOWED' then raise; end if;
  end;
end $$;
do $$
begin
  begin
    insert into public.livestock_booking_allocations(
      organization_id, project_id, booking_id, slaughter_event_id, weight_kg, recorded_by)
    select organization_id, project_id, booking_id, slaughter_event_id, weight_kg, recorded_by
      from public.livestock_booking_allocations limit 1;
    raise exception 'DUPLICATE_ALLOCATION_ALLOWED';
  exception when others then
    if sqlerrm like 'DUPLICATE_ALLOCATION_ALLOWED' then raise; end if;
  end;
end $$;
do $$
begin
  begin
    update public.livestock_booking_allocations set weight_kg = weight_kg + 1
     where released_at is null and weight_kg > 0;
    raise exception 'ALLOCATION_EDIT_ALLOWED';
  exception when others then
    if sqlerrm like 'ALLOCATION_EDIT_ALLOWED' then raise; end if;
  end;
end $$;

-- The same animal cannot be slaughtered twice, and a delivered booking cannot
-- be canceled.
select 1/case when wf_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001', %L, %L,
    1, %L::timestamptz, 20, 'CARCASS', array['W-1'], null, 'wf-slaughter-again')$q$,
  :'wf_project', :'wf_cohort', :'wf_at')) like '%already left%' then 1 else 0 end as wf_animal_cannot_be_slaughtered_twice;
select 1/case when wf_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.cancel_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    'محاولة', 'UNDECIDED', null)$q$, :'wf_project', :'wf_bc'))
  like '%delivered booking cannot be canceled%' then 1 else 0 end as wf_delivered_booking_cannot_be_canceled;

-- Mohamed's decision (Dec 5, GF-031): a booking's share is the portion's
-- nominal share of one head, fixed when the booking is made. A half is half of
-- the 20 kg nominal head, so 10 kg, whether the head that serves it weighs 20 kg
-- or 30 kg.
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'W-4', 'MALE', date '2026-09-03', 52, null, 'wf-animal-4')$q$, :'wf_project', :'wf_cohort')) as wf_a4 \gset
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'ليلى', 'HALF', date '2026-12-15', 'PER_PORTION', 200000, 0, null, 'wf-book-f')$q$, :'wf_project')) as wf_bf \gset
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001', %L, %L,
    1, %L::timestamptz, 30, 'CARCASS', array['W-4'], null, 'wf-slaughter-4', 62)$q$,
  :'wf_project', :'wf_cohort', :'wf_at')) as wf_s4 \gset
select 1/case when (select status='ALLOCATED' and target_weight_kg='10.000' and allocated_weight_kg='10.000'
  from livestock_slaughter_bookings_read where id=:'wf_bf') then 1 else 0 end as wf_share_is_the_nominal_half;
select 1/case when (select allocated_weight_kg='15.000' and live_weight_kg='62.000' and total_weight_kg='30.000'
  from livestock_slaughter_events_read where id=:'wf_s4') then 1 else 0 end as wf_served_head_weight_recorded;

-- Mohamed's decision (Dec 5): the deposit stays with the farm unless the owner
-- picks another outcome for that booking.
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'سلمى', 'HALF', date '2026-12-16', 'PER_PORTION', 200000, 50000, null, 'wf-book-g')$q$, :'wf_project')) as wf_bg \gset
select wf_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.cancel_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    'العميل لغى')$q$, :'wf_project', :'wf_bg')) as wf_cg \gset
select 1/case when (select status='CANCELED' and deposit_disposition='KEPT_BY_FARM' and deposit_minor_units='50000'
  from livestock_slaughter_bookings_read where id=:'wf_bg') then 1 else 0 end as wf_deposit_default_is_kept_by_farm;

-- The slaughter count stays separate from mortality.
select 1/case when (select slaughtered_quantity=4 from livestock_cohort_slaughter_read where cohort_id=:'wf_cohort')
  and (select mortality_quantity=0 from livestock_cohort_mortality_rate_read where cohort_id=:'wf_cohort')
  then 1 else 0 end as wf_slaughter_not_mortality;
