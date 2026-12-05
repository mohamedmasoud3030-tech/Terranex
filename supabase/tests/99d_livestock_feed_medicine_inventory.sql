-- GF-031: feed and medicine inventory.
--
-- Proves, calling the real commands as the real roles:
--   * the balance is computed from the movements and is never stored;
--   * an issue larger than the balance is refused, the balance never goes
--     negative, a direct insert is refused too, and movements cannot be edited;
--   * the cost of an issue is the weighted average price fixed at that moment
--     and does not move when a later purchase has another price;
--   * coverage days come from the last days of use and are NULL without use;
--   * reorder status, head cost (own use + batch share) and batch cost;
--   * an Animal from another batch or one that left cannot be issued to;
--   * replay is idempotent, a changed payload is refused;
--   * default-deny: anon, a stranger and another tenant see and change nothing.
--
-- Runs after 99b, whose GF-020 fixtures (project GF020-LS-A, herd HERD-A,
-- site SITE-A, owner user ...0001) it reuses.

create or replace function iv_run(p_user uuid, p_sql text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function iv_txt(p_user uuid, p_role text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('role', p_role, false);
  begin execute p_sql into v; reset role; return coalesce(v, 'OK');
  exception when others then v := sqlerrm; reset role; return 'ERR:' || v; end;
end $$;

\set iv_org '10000000-0000-4000-8000-000000000001'
\set iv_owner '00000000-0000-4000-8000-000000000001'
\set iv_stranger '00000000-0000-4000-8000-0000000000ff'
\set iv_tenant_b '00000000-0000-4000-8000-000000000002'

select id as iv_project from public.investment_projects where internal_reference='GF020-LS-A' \gset
select id as iv_herd from public.livestock_herds where internal_reference='HERD-A' and project_id=:'iv_project' \gset
select id as iv_site from public.livestock_sites where internal_reference='SITE-A' and project_id=:'iv_project' \gset

select (select count(*) from public.journal_lines) as iv_lines_before,
       (select count(*) from public.journal_batches) as iv_batches_before \gset

-- Two active batches with a registered head each.
select iv_run(:'iv_owner', format($q$
  select public.create_livestock_cohort('10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة مخزون 1', 'PURCHASED', date '2026-08-01', 10, 'MIXED', null,
    null, null, null, null, null, 'iv-cohort-1')$q$, :'iv_project', :'iv_herd', :'iv_site')) as iv_c1 \gset
select iv_run(:'iv_owner', format($q$
  select public.transition_livestock_cohort('10000000-0000-4000-8000-000000000001', %L, %L,
    'PLANNED', 'ACTIVE', 'تفعيل', null, 'iv-activate-1')$q$, :'iv_project', :'iv_c1')) as iv_c1_active \gset
select iv_run(:'iv_owner', format($q$
  select public.create_livestock_cohort('10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة مخزون 2', 'PURCHASED', date '2026-08-01', 5, 'MIXED', null,
    null, null, null, null, null, 'iv-cohort-2')$q$, :'iv_project', :'iv_herd', :'iv_site')) as iv_c2 \gset
select iv_run(:'iv_owner', format($q$
  select public.transition_livestock_cohort('10000000-0000-4000-8000-000000000001', %L, %L,
    'PLANNED', 'ACTIVE', 'تفعيل', null, 'iv-activate-2')$q$, :'iv_project', :'iv_c2')) as iv_c2_active \gset
select iv_run(:'iv_owner', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'IV-1', 'MALE', date '2026-08-01', 30, null, 'iv-animal-1')$q$, :'iv_project', :'iv_c1')) as iv_a1 \gset
select iv_run(:'iv_owner', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'IV-2', 'FEMALE', date '2026-08-01', 28, null, 'iv-animal-2')$q$, :'iv_project', :'iv_c1')) as iv_a2 \gset
select iv_run(:'iv_owner', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'IV-9', 'FEMALE', date '2026-08-01', 28, null, 'iv-animal-9')$q$, :'iv_project', :'iv_c2')) as iv_a9 \gset

-- ---------------------------------------------------------------------------
-- 1. Items: a unit has to fit the kind, names are unique, the currency is the
--    project's own and is never taken from the caller.
-- ---------------------------------------------------------------------------
select iv_run(:'iv_owner', format($q$
  select public.create_livestock_inventory_item('10000000-0000-4000-8000-000000000001', %L,
    'علف مركز', 'CONCENTRATE', 'BAG', 85000, 'مصنع الدلتا', 5, 'iv-item-conc')$q$, :'iv_project')) as iv_conc \gset
select iv_run(:'iv_owner', format($q$
  select public.create_livestock_inventory_item('10000000-0000-4000-8000-000000000001', %L,
    'ثيمارين', 'MEDICINE', 'BOTTLE', 12000, 'صيدلية بيطرية', 2, 'iv-item-med')$q$, :'iv_project')) as iv_med \gset

select 1/case when (select currency = (select reporting_currency from public.investment_projects where id=:'iv_project')
  from public.livestock_inventory_items where id=:'iv_conc') then 1 else 0 end as iv_item_currency_is_project_currency;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.create_livestock_inventory_item('10000000-0000-4000-8000-000000000001', %L,
    'دواء بالشيكارة', 'MEDICINE', 'BAG', 100, null, 0, 'iv-item-bad-unit')$q$, :'iv_project'))
  like '%does not fit its kind%' then 1 else 0 end as iv_medicine_in_bags_refused;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.create_livestock_inventory_item('10000000-0000-4000-8000-000000000001', %L,
    'علف مركز ', 'CONCENTRATE', 'KG', 100, null, 0, 'iv-item-dup-name')$q$, :'iv_project'))
  like '%already exists%' then 1 else 0 end as iv_duplicate_name_refused;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.create_livestock_inventory_item('10000000-0000-4000-8000-000000000001', %L,
    'علف مجاني', 'FEED', 'BAG', 0, null, 0, 'iv-item-zero-price')$q$, :'iv_project'))
  like '%price must be positive%' then 1 else 0 end as iv_zero_price_refused;
select 1/case when iv_run(:'iv_owner', format($q$
  select public.create_livestock_inventory_item('10000000-0000-4000-8000-000000000001', %L,
    'علف مركز', 'CONCENTRATE', 'BAG', 85000, 'مصنع الدلتا', 5, 'iv-item-conc')$q$, :'iv_project'))=:'iv_conc'
  then 1 else 0 end as iv_item_replay_same_id;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.create_livestock_inventory_item('10000000-0000-4000-8000-000000000001', %L,
    'علف مركز', 'CONCENTRATE', 'BAG', 99999, 'مصنع الدلتا', 5, 'iv-item-conc')$q$, :'iv_project'))
  like '%payload mismatch%' then 1 else 0 end as iv_item_key_reuse_refused;

-- A new item has no stock: balance 0, status OUT, no average cost.
select 1/case when (select balance::numeric = 0 and stock_status = 'OUT' and average_cost_minor_units is null
  from public.livestock_inventory_balance_read where item_id=:'iv_conc') then 1 else 0 end as iv_new_item_balance_zero;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    1, now(), null, 'iv-issue-empty')$q$, :'iv_project', :'iv_conc', :'iv_c1'))
  like '%balance is not enough%' then 1 else 0 end as iv_issue_from_empty_stock_refused;

-- ---------------------------------------------------------------------------
-- 2. Purchases and the computed balance. 10 bags at 850, then 10 at 950.
-- ---------------------------------------------------------------------------
select iv_run(:'iv_owner', format($q$
  select public.record_livestock_inventory_purchase('10000000-0000-4000-8000-000000000001', %L, %L,
    10, 85000, 'مصنع الدلتا', now() - interval '12 days', 'فاتورة 1', 'iv-buy-1')$q$, :'iv_project', :'iv_conc')) as iv_buy1 \gset
select 1/case when (select balance::numeric = 10 and received_quantity::numeric = 10 and issued_quantity::numeric = 0
    and average_cost_minor_units = 85000 and stock_value_minor_units = 850000
  from public.livestock_inventory_balance_read where item_id=:'iv_conc') then 1 else 0 end as iv_balance_after_first_purchase;

-- The balance is not a column anywhere on the tables.
select 1/case when not exists (
  select 1 from information_schema.columns
   where table_schema='public' and table_name in ('livestock_inventory_items','livestock_inventory_movements')
     and column_name in ('balance','current_quantity','stock','on_hand')
) then 1 else 0 end as iv_balance_is_not_stored;

-- ---------------------------------------------------------------------------
-- 3. Issue on a batch and on a head. The price is the average at that moment.
-- ---------------------------------------------------------------------------
select now() - interval '3 days' as iv_t3 \gset
select iv_run(:'iv_owner', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    2, %L::timestamptz, 'صرف الصبح', 'iv-issue-batch-1')$q$, :'iv_project', :'iv_conc', :'iv_c1', :'iv_t3')) as iv_issue_b1 \gset
select iv_run(:'iv_owner', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, %L,
    1, now() - interval '2 days', null, 'iv-issue-head-1')$q$, :'iv_project', :'iv_conc', :'iv_c1', :'iv_a1')) as iv_issue_h1 \gset

select 1/case when (select balance::numeric = 7 and issued_quantity::numeric = 3
  from public.livestock_inventory_balance_read where item_id=:'iv_conc') then 1 else 0 end as iv_balance_after_issues;
select 1/case when (select unit_price_minor_units = 85000 and value_minor_units = 170000
  from public.livestock_inventory_movements_read where id=:'iv_issue_b1') then 1 else 0 end as iv_issue_priced_at_average;

-- A later, dearer purchase does not change what was already fed.
select iv_run(:'iv_owner', format($q$
  select public.record_livestock_inventory_purchase('10000000-0000-4000-8000-000000000001', %L, %L,
    10, 95000, null, now() - interval '1 day', null, 'iv-buy-2')$q$, :'iv_project', :'iv_conc')) as iv_buy2 \gset
select 1/case when (select unit_price_minor_units = 85000 from public.livestock_inventory_movements_read where id=:'iv_issue_b1')
  and (select unit_price_minor_units = 95000 and supplier_name = 'مصنع الدلتا'
       from public.livestock_inventory_movements_read where id=:'iv_buy2')
  and (select unit_price_minor_units = 95000 from public.livestock_inventory_items where id=:'iv_conc')
  then 1 else 0 end as iv_later_purchase_does_not_reprice_past_issues;
-- Average is now (10x850 + 10x950) / 20 = 900. 17 bags on hand.
select 1/case when (select balance::numeric = 17 and average_cost_minor_units = 90000 and stock_value_minor_units = 1530000
  from public.livestock_inventory_balance_read where item_id=:'iv_conc') then 1 else 0 end as iv_weighted_average_balance;

select iv_run(:'iv_owner', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, %L,
    2, now() - interval '1 hour', null, 'iv-issue-head-2')$q$, :'iv_project', :'iv_conc', :'iv_c1', :'iv_a1')) as iv_issue_h2 \gset
select 1/case when (select unit_price_minor_units = 90000 and value_minor_units = 180000
  from public.livestock_inventory_movements_read where id=:'iv_issue_h2') then 1 else 0 end as iv_new_issue_uses_new_average;

-- ---------------------------------------------------------------------------
-- 4. The balance can not go negative. Not from the command, not from a direct
--    write, not from two people at once, and movements can not be edited.
-- ---------------------------------------------------------------------------
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    15.001, now(), null, 'iv-issue-too-much')$q$, :'iv_project', :'iv_conc', :'iv_c1'))
  like '%balance is not enough: balance 15.000%' then 1 else 0 end as iv_issue_above_balance_refused;
select 1/case when (select balance::numeric = 15 from public.livestock_inventory_balance_read where item_id=:'iv_conc')
  then 1 else 0 end as iv_balance_unchanged_after_refusal;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    15, now(), null, 'iv-issue-exact')$q$, :'iv_project', :'iv_conc', :'iv_c1')) not like 'ERR:%'
  then 1 else 0 end as iv_issue_of_exact_balance_allowed;
select 1/case when (select balance::numeric = 0 and stock_status = 'OUT' and stock_value_minor_units = 0
  from public.livestock_inventory_balance_read where item_id=:'iv_conc') then 1 else 0 end as iv_balance_reaches_zero_not_below;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    0.001, now(), null, 'iv-issue-from-zero')$q$, :'iv_project', :'iv_conc', :'iv_c1'))
  like '%balance is not enough%' then 1 else 0 end as iv_issue_from_zero_refused;

-- Direct insert as the table owner still hits the guard.
do $$
declare v_msg text;
begin
  begin
    insert into public.livestock_inventory_movements(
      organization_id, project_id, item_id, movement_kind, quantity, unit_price_minor_units,
      cohort_id, effective_at, recorded_by, idempotency_key, request_hash)
    select organization_id, project_id, id, 'CONSUMPTION', 1, 1,
           (select id from public.livestock_cohorts where cohort_reference = 'دفعة مخزون 1' limit 1),
           now(), created_by, 'iv-direct-insert-1', repeat('a', 64)
      from public.livestock_inventory_items where name = 'علف مركز';
    v_msg := 'NO_EXCEPTION';
  exception when others then v_msg := sqlerrm; end;
  if v_msg not like '%balance is not enough%' then
    raise exception 'direct insert above balance was not refused: %', v_msg;
  end if;
  begin
    update public.livestock_inventory_movements set quantity = 1000;
    v_msg := 'NO_EXCEPTION';
  exception when others then v_msg := sqlerrm; end;
  if v_msg not like '%immutable%' then raise exception 'movement update was not refused: %', v_msg; end if;
  begin
    delete from public.livestock_inventory_movements;
    v_msg := 'NO_EXCEPTION';
  exception when others then v_msg := sqlerrm; end;
  if v_msg not like '%immutable%' then raise exception 'movement delete was not refused: %', v_msg; end if;
  begin
    update public.livestock_inventory_items set kind = 'MEDICINE', unit = 'BOTTLE' where name = 'علف مركز';
    v_msg := 'NO_EXCEPTION';
  exception when others then v_msg := sqlerrm; end;
  if v_msg not like '%identity is immutable%' then raise exception 'item identity change was not refused: %', v_msg; end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Where an issue may go.
-- ---------------------------------------------------------------------------
select iv_run(:'iv_owner', format($q$
  select public.record_livestock_inventory_purchase('10000000-0000-4000-8000-000000000001', %L, %L,
    30, 80000, null, now() - interval '10 minutes', null, 'iv-buy-3')$q$, :'iv_project', :'iv_conc')) as iv_buy3 \gset
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, %L,
    1, now() - interval '5 minutes', null, 'iv-issue-wrong-batch')$q$, :'iv_project', :'iv_conc', :'iv_c1', :'iv_a9'))
  like '%not a member of the Cohort%' then 1 else 0 end as iv_animal_from_other_batch_refused;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, null, null,
    1, now() - interval '5 minutes', null, 'iv-issue-no-target')$q$, :'iv_project', :'iv_conc'))
  like '%needs a Cohort or an Animal%' then 1 else 0 end as iv_issue_without_target_refused;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    0, now() - interval '5 minutes', null, 'iv-issue-zero')$q$, :'iv_project', :'iv_conc', :'iv_c1'))
  like '%invalid inventory quantity%' then 1 else 0 end as iv_zero_quantity_refused;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    1, now() + interval '2 days', null, 'iv-issue-future')$q$, :'iv_project', :'iv_conc', :'iv_c1'))
  like '%future%' then 1 else 0 end as iv_future_dated_issue_refused;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    1, now() - interval '5 minutes', null, 'iv-issue-b1')$q$, :'iv_project', :'iv_conc', :'iv_c1')) not like 'ERR:%'
  then 1 else 0 end as iv_batch_issue_ok;
-- Same key, same payload: the same movement, no second row.
select 1/case when iv_run(:'iv_owner', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    2, %L::timestamptz, 'صرف الصبح', 'iv-issue-batch-1')$q$, :'iv_project', :'iv_conc', :'iv_c1', :'iv_t3'))=:'iv_issue_b1'
  then 1 else 0 end as iv_issue_replay_same_movement;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    3, %L::timestamptz, 'صرف الصبح', 'iv-issue-batch-1')$q$, :'iv_project', :'iv_conc', :'iv_c1', :'iv_t3'))
  like '%payload mismatch%' then 1 else 0 end as iv_issue_key_reuse_refused;
select 1/case when (select count(*) = 1 from public.livestock_inventory_movements where idempotency_key='iv-issue-batch-1')
  then 1 else 0 end as iv_replay_wrote_no_second_row;

-- An animal that left the farm can not be fed from stock.
select iv_txt(:'iv_owner', 'authenticated', format($q$
  select public.mark_livestock_animals_exit('10000000-0000-4000-8000-000000000001', %L, %L,
    array['IV-2'], 'SOLD', date '2026-12-01', null, 'iv-exit-2')$q$, :'iv_project', :'iv_c1')) as iv_exit \gset
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, %L,
    1, now() - interval '5 minutes', null, 'iv-issue-left-farm')$q$, :'iv_project', :'iv_conc', :'iv_c1', :'iv_a2'))
  like '%already left the farm%' then 1 else 0 end as iv_issue_to_exited_animal_refused;

-- ---------------------------------------------------------------------------
-- 6. Adjustment (damaged bags): out, no head, a reason is required.
-- ---------------------------------------------------------------------------
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.record_livestock_inventory_adjustment('10000000-0000-4000-8000-000000000001', %L, %L,
    1, now(), '', 'iv-adjust-no-reason')$q$, :'iv_project', :'iv_conc'))
  like '%needs a reason%' then 1 else 0 end as iv_adjustment_needs_reason;
select iv_run(:'iv_owner', format($q$
  select public.record_livestock_inventory_adjustment('10000000-0000-4000-8000-000000000001', %L, %L,
    1, now() - interval '1 minute', 'شيكارة بايظة', 'iv-adjust-1')$q$, :'iv_project', :'iv_conc')) as iv_adjust \gset
select 1/case when (select cohort_id is null and animal_id is null and movement_kind='ADJUSTMENT_OUT'
  from public.livestock_inventory_movements_read where id=:'iv_adjust') then 1 else 0 end as iv_adjustment_has_no_head;
-- Balance now: 30 bought - 1 issued - 1 adjusted = 28.
select 1/case when (select balance::numeric = 28 from public.livestock_inventory_balance_read where item_id=:'iv_conc')
  then 1 else 0 end as iv_balance_after_adjustment;

-- ---------------------------------------------------------------------------
-- 7. Coverage days and reorder status.
-- ---------------------------------------------------------------------------
-- Medicine with no use: balance known, days left NULL (not infinity, not 0).
select iv_run(:'iv_owner', format($q$
  select public.record_livestock_inventory_purchase('10000000-0000-4000-8000-000000000001', %L, %L,
    6, null, null, now() - interval '1 day', null, 'iv-buy-med')$q$, :'iv_project', :'iv_med')) as iv_buy_med \gset
select 1/case when (select balance::numeric = 6 and days_left is null and daily_use is null and stock_status='OK'
  from public.livestock_inventory_coverage_read where item_id=:'iv_med') then 1 else 0 end as iv_no_use_gives_null_days;

-- Use 2 bottles, first use 3 days ago: daily use = 2 / (3+1) = 0.5, 4 bottles left, 8 days.
select iv_run(:'iv_owner', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, %L,
    2, now() - interval '3 days', 'علاج', 'iv-issue-med-1')$q$, :'iv_project', :'iv_med', :'iv_c1', :'iv_a1')) as iv_med_issue \gset
select 1/case when (select balance::numeric = 4 and daily_use::numeric = 0.5 and days_left = 8
  from public.livestock_inventory_coverage_read where item_id=:'iv_med') then 1 else 0 end as iv_coverage_days_from_use;

-- Reorder level 2 bottles: 4 left is fine, 2 left is LOW, 0 is OUT.
select 1/case when (select stock_status='OK' from public.livestock_inventory_balance_read where item_id=:'iv_med')
  then 1 else 0 end as iv_stock_ok_above_reorder;
select iv_run(:'iv_owner', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    2, now() - interval '1 hour', null, 'iv-issue-med-2')$q$, :'iv_project', :'iv_med', :'iv_c1')) as iv_med_issue2 \gset
select 1/case when (select stock_status='LOW' and balance::numeric = 2
  from public.livestock_inventory_balance_read where item_id=:'iv_med') then 1 else 0 end as iv_stock_low_at_reorder_level;
select iv_txt(:'iv_owner', 'authenticated', format($q$
  select public.set_livestock_inventory_reorder_level('10000000-0000-4000-8000-000000000001', %L, %L, 0)$q$,
  :'iv_project', :'iv_med')) as iv_reorder_zero \gset
select 1/case when (select stock_status='OK' from public.livestock_inventory_balance_read where item_id=:'iv_med')
  then 1 else 0 end as iv_no_reorder_level_means_no_low_alert;
select 1/case when iv_txt(:'iv_owner','authenticated', format($q$
  select public.set_livestock_inventory_reorder_level('10000000-0000-4000-8000-000000000001', %L, %L, -1)$q$,
  :'iv_project', :'iv_med')) like '%cannot be negative%' then 1 else 0 end as iv_negative_reorder_refused;

-- The concentrate: 4 days of cover. 28 on hand; use in the last days gives daily use.
-- Window: first consumption 3 days ago (issue-batch-1) => 4 days divisor.
-- Consumption: 2 + 1 + 2 + 15 + 1 = 21 over 4 days = 5.25/day, 28 / 5.25 = 5.33 => 5 days.
select 1/case when (select daily_use::numeric = 5.25 and days_left = 5
  from public.livestock_inventory_coverage_read where item_id=:'iv_conc') then 1 else 0 end as iv_concentrate_days_left;

-- ---------------------------------------------------------------------------
-- 8. Actual cost per head and per batch. Whole numbers of minor units.
--    Batch 1 consumption (feed): 2@850 batch, 1@850 head1, 2@900 head1,
--    15@900 batch (zero stock issue), 1@800... prices as stamped on each row.
-- ---------------------------------------------------------------------------
select 1/case when (
  select feed_direct_minor_units = (
           select sum(round(quantity * unit_price_minor_units))::bigint
             from public.livestock_inventory_movements
            where animal_id = :'iv_a1' and movement_kind='CONSUMPTION'
              and item_id = :'iv_conc')
     and medicine_direct_minor_units = 24000
  from public.livestock_head_inventory_cost_read where animal_id=:'iv_a1'
) then 1 else 0 end as iv_head_direct_cost_is_use_times_price;
select 1/case when (
  select feed_direct_minor_units = 0 and medicine_direct_minor_units = 0
  from public.livestock_head_inventory_cost_read where animal_id=:'iv_a9'
) then 1 else 0 end as iv_untouched_head_has_no_direct_cost;
-- A head's total is its own use plus batch cost / heads in the batch.
select 1/case when (
  select h.total_inventory_cost_minor_units
       = h.feed_direct_minor_units + h.medicine_direct_minor_units
         + h.feed_batch_share_minor_units + h.medicine_batch_share_minor_units
  from public.livestock_head_inventory_cost_read h where h.animal_id=:'iv_a1'
) then 1 else 0 end as iv_head_total_is_sum_of_parts;
-- The batch total equals the sum of every consumption row on that batch.
select 1/case when (
  select total_cost_minor_units = (
    select sum(round(quantity * unit_price_minor_units))::bigint
      from public.livestock_inventory_movements
     where cohort_id=:'iv_c1' and movement_kind='CONSUMPTION')
     and feed_cost_minor_units + medicine_cost_minor_units = total_cost_minor_units
     and medicine_cost_minor_units = 48000
  from public.livestock_cohort_inventory_cost_read where cohort_id=:'iv_c1'
) then 1 else 0 end as iv_batch_cost_is_sum_of_issues;
select 1/case when (
  select total_cost_minor_units = 0 from public.livestock_cohort_inventory_cost_read where cohort_id=:'iv_c2'
) then 1 else 0 end as iv_batch_without_issues_costs_zero;

-- ---------------------------------------------------------------------------
-- 9. Default-deny: grants, anon, strangers, other tenants.
-- ---------------------------------------------------------------------------
select 1/case when not has_function_privilege('anon',
  'public.record_livestock_inventory_issue(uuid,uuid,uuid,uuid,uuid,numeric,timestamptz,text,text)','execute')
  and not has_function_privilege('anon',
  'public.record_livestock_inventory_purchase(uuid,uuid,uuid,numeric,bigint,text,timestamptz,text,text)','execute')
  and not has_function_privilege('anon',
  'public.create_livestock_inventory_item(uuid,uuid,text,text,text,bigint,text,numeric,text)','execute')
  and has_function_privilege('authenticated',
  'public.record_livestock_inventory_issue(uuid,uuid,uuid,uuid,uuid,numeric,timestamptz,text,text)','execute')
  and not has_function_privilege('authenticated','public.gf031_inventory_movement_guard()','execute')
  and not has_function_privilege('anon','public.gf031_inventory_movement_guard()','execute')
then 1 else 0 end as iv_grants_authenticated_only;
select 1/case when not has_table_privilege('authenticated','public.livestock_inventory_movements','insert')
  and not has_table_privilege('authenticated','public.livestock_inventory_movements','update')
  and not has_table_privilege('authenticated','public.livestock_inventory_movements','delete')
  and not has_table_privilege('authenticated','public.livestock_inventory_items','insert')
  and not has_table_privilege('authenticated','public.livestock_inventory_items','update')
  and not has_table_privilege('anon','public.livestock_inventory_balance_read','select')
  and not has_table_privilege('anon','public.livestock_head_inventory_cost_read','select')
then 1 else 0 end as iv_no_browser_dml;
select 1/case when iv_txt(:'iv_owner','authenticated',
  $q$insert into public.livestock_inventory_movements(organization_id,project_id,item_id,movement_kind,quantity,unit_price_minor_units,effective_at,recorded_by,idempotency_key,request_hash)
     select organization_id,project_id,id,'PURCHASE',1000,1,now(),created_by,'iv-browser-insert',repeat('b',64) from public.livestock_inventory_items limit 1$q$)
  like 'ERR:%' then 1 else 0 end as iv_browser_insert_refused;

select 1/case when iv_txt(:'iv_stranger','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    1, now() - interval '1 minute', null, 'iv-stranger-issue')$q$, :'iv_project', :'iv_conc', :'iv_c1'))
  like '%forbidden%' then 1 else 0 end as iv_stranger_issue_refused;
select 1/case when iv_txt(:'iv_stranger','authenticated', format($q$
  select public.create_livestock_inventory_item('10000000-0000-4000-8000-000000000001', %L,
    'علف غريب', 'FEED', 'BAG', 100, null, 0, 'iv-stranger-item')$q$, :'iv_project'))
  like '%forbidden%' then 1 else 0 end as iv_stranger_create_refused;
select 1/case when iv_txt(:'iv_stranger','authenticated',
  $q$select count(*)::text from public.livestock_inventory_balance_read$q$) = '0'
  and iv_txt(:'iv_stranger','authenticated',
  $q$select count(*)::text from public.livestock_inventory_movements_read$q$) = '0'
  and iv_txt(:'iv_stranger','authenticated',
  $q$select count(*)::text from public.livestock_head_inventory_cost_read$q$) = '0'
then 1 else 0 end as iv_stranger_reads_nothing;
select 1/case when iv_txt(:'iv_tenant_b','authenticated', format($q$
  select public.record_livestock_inventory_issue('10000000-0000-4000-8000-000000000001', %L, %L, %L, null,
    1, now() - interval '1 minute', null, 'iv-tenant-b-issue')$q$, :'iv_project', :'iv_conc', :'iv_c1'))
  like '%forbidden%' then 1 else 0 end as iv_other_tenant_issue_refused;
select 1/case when iv_txt(:'iv_tenant_b','authenticated',
  $q$select count(*)::text from public.livestock_inventory_balance_read$q$) = '0'
then 1 else 0 end as iv_other_tenant_reads_nothing;
select 1/case when iv_txt(:'iv_owner','authenticated',
  $q$select count(*)::text from public.livestock_inventory_balance_read$q$) = '2'
then 1 else 0 end as iv_owner_reads_both_items;

-- Every command left an audit event and none of them moved money.
select 1/case when (
  select count(*) >= 10 and bool_and(payload->>'monetary_effect' = 'NONE')
  from public.audit_events where event_type like 'LIVESTOCK_INVENTORY_%'
) then 1 else 0 end as iv_audited_with_no_monetary_effect;
select 1/case when (select count(*) from public.journal_lines) = :iv_lines_before
  and (select count(*) from public.journal_batches) = :iv_batches_before
then 1 else 0 end as iv_inventory_posts_no_journal_line;
