-- GF-030b: the customer's contact details on a booking, and amending a booking
-- (portion, pricing, price, deposit, wanted date, contact) for as long as no
-- meat has been allocated to it.
--
-- The amendment gate reads two facts: the booking status and the allocation
-- ledger. Both are exercised here. The allocation row this file writes by hand
-- stands for the meat a slaughter hands over (the real distribution is covered
-- end to end in 99c), so the gate is tested without depending on what the
-- earlier suites left on the shared project.

create or replace function am_run(p_user uuid, p_sql text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function am_catch(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', false);
  begin execute p_sql; exception when others then v := sqlerrm; reset role; return v; end;
  reset role; return 'NO_EXCEPTION';
end $$;
create or replace function am_admin(p_sql text) returns text language plpgsql as $$
begin
  begin execute p_sql; exception when others then return sqlerrm; end;
  return 'NO_EXCEPTION';
end $$;

-- The command is the only write path, and the log is readable to members only.
select 1/case when not has_function_privilege('anon',
  'public.amend_livestock_slaughter_booking(uuid,uuid,uuid,text,text,bigint,bigint,date,boolean,text,text,text,text)','execute')
  and has_function_privilege('authenticated',
  'public.amend_livestock_slaughter_booking(uuid,uuid,uuid,text,text,bigint,bigint,date,boolean,text,text,text,text)','execute')
  and not has_table_privilege('anon','public.livestock_booking_amendments','select')
  and has_table_privilege('authenticated','public.livestock_booking_amendments','select')
  and not has_table_privilege('authenticated','public.livestock_booking_amendments','insert')
then 1 else 0 end as am_command_authenticated_only;

select (select count(*) from journal_batches) as am_jb_before \gset
select id as am_project from public.investment_projects where internal_reference = 'GF020-LS-A' \gset
-- GF-031: the promise is the portion's share of the farm's nominal head weight,
-- so the farm states one here: a quarter of 40 kg is 10 kg, a half is 20 kg.
select am_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_project_nominal_head_weight(
    '10000000-0000-4000-8000-000000000001', %L, 40, 'am-nominal-40')$q$,
  :'am_project')) as am_nominal \gset

select id as am_event from public.livestock_slaughter_events where project_id = :'am_project' limit 1 \gset

-- A booking created with the contact details in the same command.
select am_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'عميل التعديل', 'HALF', date '2026-12-10', 'PER_PORTION', 200000, 50000, null, 'am-book-1',
    '+201012345678', 'شارع الجيش، المنصورة', date '2026-12-20')$q$, :'am_project')) as am_b1 \gset

select 1/case when (select customer_phone = '01012345678' and customer_address = 'شارع الجيش، المنصورة'
  and wanted_on = date '2026-12-20' and amendment_count = 0
  from livestock_slaughter_bookings_read where id = :'am_b1') then 1 else 0 end as am_contact_stored_and_readable;

-- A phone that is not a number never reaches the table.
select 1/case when am_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'رقم غلط', 'QUARTER', date '2026-12-10', 'PER_PORTION', 100000, 0, null, 'am-book-bad',
    '0101', null, null)$q$, :'am_project')) like '%customer phone%' then 1 else 0 end as am_bad_phone_rejected;

-- A wanted date before the booking date is refused.
select 1/case when am_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'تاريخ غلط', 'QUARTER', date '2026-12-10', 'PER_PORTION', 100000, 0, null, 'am-book-baddate',
    null, null, date '2026-12-01')$q$, :'am_project')) like '%wanted date precedes%' then 1 else 0 end as am_wanted_before_booking_rejected;

-- Amendment: half becomes whole, the price and the deposit change, the wanted
-- date moves and the phone is corrected.
select am_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.amend_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    'WHOLE', 'PER_PORTION', 400000, 60000, date '2026-12-24', false,
    '01112345678', 'شارع الجيش، المنصورة، الدور التالت', 'العميل غيّر طلبه', 'am-amend-1')$q$,
  :'am_project', :'am_b1')) as am_amend_1 \gset

select 1/case when (select portion = 'WHOLE' and price_minor_units = '400000' and deposit_minor_units = '60000'
  and wanted_on = date '2026-12-24' and customer_phone = '01112345678' and amendment_count = 1
  from livestock_slaughter_bookings_read where id = :'am_b1') then 1 else 0 end as am_terms_changed_on_the_booking;

select 1/case when (select cardinality(changed_fields) = 6
  and 'portion' = any(changed_fields) and 'price_minor_units' = any(changed_fields)
  and 'deposit_minor_units' = any(changed_fields) and 'wanted_on' = any(changed_fields)
  and 'customer_phone' = any(changed_fields) and 'customer_address' = any(changed_fields)
  and before_values->>'portion' = 'HALF' and after_values->>'portion' = 'WHOLE'
  and reason = 'العميل غيّر طلبه'
  from livestock_booking_amendments where booking_id = :'am_b1') then 1 else 0 end as am_log_row_has_before_and_after;

-- Replaying the same amendment with the same key writes nothing new.
select 1/case when am_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.amend_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    'WHOLE', 'PER_PORTION', 400000, 60000, date '2026-12-24', false,
    '01112345678', 'شارع الجيش، المنصورة، الدور التالت', 'العميل غيّر طلبه', 'am-amend-1')$q$,
  :'am_project', :'am_b1')) = :'am_b1'
  and (select count(*) = 1 from livestock_booking_amendments where booking_id = :'am_b1')
then 1 else 0 end as am_replay_writes_no_second_row;

-- A call that changes nothing records nothing.
select 1/case when am_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.amend_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    'WHOLE', 'PER_PORTION', 400000, 60000, date '2026-12-24', false,
    '01112345678', 'شارع الجيش، المنصورة، الدور التالت', 'مفيش تغيير', 'am-amend-noop')$q$,
  :'am_project', :'am_b1')) = :'am_b1'
  and (select count(*) = 1 from livestock_booking_amendments where booking_id = :'am_b1')
then 1 else 0 end as am_no_change_records_nothing;

-- A second booking converts from a quarter to a half before anything is
-- allocated to it, and the empty phone and address clear nothing that was never
-- there.
select am_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'عميل التحويل', 'QUARTER', date '2026-12-11', 'PER_KG', 31500, 0, null, 'am-book-2')$q$,
  :'am_project')) as am_b2 \gset
select am_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.amend_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    'HALF', 'PER_KG', 31500, 0, null, false, '', '', 'حوّل الحجز لنص', 'am-amend-convert')$q$,
  :'am_project', :'am_b2')) as am_convert \gset

-- The portion moved from a quarter to a half, so the promise moved with it,
-- and nothing has been allocated yet.
select 1/case when (select portion = 'HALF' and target_weight_kg::numeric = 20 and allocated_weight_kg is null
  and customer_phone is null and customer_address is null
  from livestock_slaughter_bookings_read where id = :'am_b2') then 1 else 0 end as am_portion_converted_before_allocation;

-- Once the ledger says the booking took meat, the terms freeze. One row is one
-- head, and its value follows the booking's own pricing rule (this one is
-- priced per kilogram), so the row is written the way the command writes it.
insert into public.livestock_booking_allocations(
  organization_id, project_id, booking_id, slaughter_event_id, units, weight_kg,
  amount_minor_units, currency, recorded_by
)
select '10000000-0000-4000-8000-000000000001', :'am_project', :'am_b2', :'am_event', 1, 5,
       round(b.price_minor_units::numeric * 5)::bigint, b.currency,
       '00000000-0000-4000-8000-000000000001'
  from public.livestock_slaughter_bookings b where b.id = :'am_b2';

select 1/case when am_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.amend_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    'WHOLE', null, null, null, null, false, null, null, 'بعد التوزيع', 'am-amend-after-meat')$q$,
  :'am_project', :'am_b2')) like '%took meat%' then 1 else 0 end as am_allocated_booking_is_frozen;

-- And a booking that moved out of OPEN cannot be amended either, even with no
-- ledger row of its own.
select am_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L,
    'عميل جزئي', 'HALF', date '2026-12-12', 'PER_PORTION', 220000, 0, null, 'am-book-3')$q$,
  :'am_project')) as am_b3 \gset
update public.livestock_slaughter_bookings
   set status = 'PARTIAL', slaughter_event_id = :'am_event',
       target_weight_kg = 10, allocated_weight_kg = 5, allocated_at = now()
 where id = :'am_b3';

select 1/case when am_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.amend_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    'WHOLE', null, null, null, null, false, null, null, 'جزئي', 'am-amend-partial')$q$,
  :'am_project', :'am_b3')) like '%nothing is allocated%' then 1 else 0 end as am_partial_booking_is_frozen;

-- Cancel is still the way out of a partial booking, and it records the deposit
-- decision and releases the meat. The call runs first, on its own statement:
-- the planner is free to reorder an AND, so the check must never be able to
-- skip the command it checks.
select am_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.cancel_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001', %L, %L,
    'العميل مش عايز يكمل', 'KEPT_BY_FARM', null)$q$, :'am_project', :'am_b3')) as am_cancel_b3 \gset

select 1/case when :'am_cancel_b3' = :'am_b3'
  and (select status = 'CANCELED' and deposit_disposition = 'KEPT_BY_FARM'
       from livestock_slaughter_bookings_read where id = :'am_b3')
then 1 else 0 end as am_partial_booking_cancels_with_deposit_decision;

-- The terms cannot be edited behind the command's back.
select 1/case when am_admin(format(
  'update public.livestock_slaughter_bookings set price_minor_units = 1 where id = %L', :'am_b1'))
  like '%terms are immutable%' then 1 else 0 end as am_terms_frozen_outside_the_command;

-- The log is append-only.
select 1/case when am_admin(format(
  'update public.livestock_booking_amendments set reason = %L where booking_id = %L', 'تغيير', :'am_b1'))
  like '%immutable%' then 1 else 0 end as am_log_cannot_be_edited;
select 1/case when am_admin('delete from public.livestock_booking_amendments')
  like '%cannot be deleted%' then 1 else 0 end as am_log_cannot_be_deleted;

-- No money moved and no journal entry was posted by any of it.
select 1/case when (select count(*) from journal_batches) = :am_jb_before
then 1 else 0 end as am_no_journal_written;
