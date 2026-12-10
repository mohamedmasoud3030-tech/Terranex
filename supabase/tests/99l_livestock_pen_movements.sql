-- The barn ledger: which numbers stand in each pen now, what came in and went
-- out and why, each pen's own archive, and the farm exit that closes the head's
-- place without any screen having to remember it.

create or replace function pm_int(p_user uuid,p_sql text) returns integer language plpgsql as $$
declare v integer;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function pm_uuid(p_user uuid,p_sql text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function pm_catch(p_user uuid,p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  begin execute p_sql; exception when others then v:=sqlerrm; reset role; return v; end;
  reset role; return 'NO_EXCEPTION';
end $$;

-- Grants: members run the command, anon runs nothing, the ledger is read-only.
select 1/case when
  has_function_privilege('authenticated',
    'public.record_livestock_pen_moves(uuid,uuid,text[],uuid,text,date,text,text)','execute')
  and not has_function_privilege('anon',
    'public.record_livestock_pen_moves(uuid,uuid,text[],uuid,text,date,text,text)','execute')
  and not has_function_privilege('authenticated',
    'public.livestock_pen_movements_immutable()','execute')
  and not has_table_privilege('anon','public.livestock_pen_movements','select')
  and not has_table_privilege('authenticated','public.livestock_pen_movements','insert')
then 1 else 0 end as pm_grants_members_only;

select id as pm_project from public.investment_projects where internal_reference='GF020-LS-A' \gset
select id as pm_herd from public.livestock_herds where internal_reference='HERD-A' and project_id=:'pm_project' \gset
select id as pm_site from public.livestock_sites where internal_reference='SITE-A' and project_id=:'pm_project' \gset

-- Two barns of the owner's own naming. A pen that belongs to no project in this
-- tenant stands in for any pen outside it: the command must refuse it, never
-- write a movement against it.
select pm_uuid('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_pen('10000000-0000-4000-8000-000000000001', %L,
    'عنبر الخلفان', 120, 'خلفان')$q$, :'pm_project')) as pm_pen_a \gset
select pm_uuid('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_pen('10000000-0000-4000-8000-000000000001', %L,
    'عنبر النوتي', 20, null)$q$, :'pm_project')) as pm_pen_b \gset

select pm_uuid('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة العنابر', 'PURCHASED', date '2026-08-01', 4, 'MIXED', null,
    null, null, null, null, null, 'pm-cohort')$q$, :'pm_project', :'pm_herd', :'pm_site')) as pm_cohort \gset
select pm_uuid('00000000-0000-4000-8000-000000000001', format($q$
  select public.transition_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'PLANNED', 'ACTIVE',
    'تفعيل', null, 'pm-activate')$q$, :'pm_project', :'pm_cohort')) as pm_active \gset

-- Numbers are the owner's own series: they are not sequential and they carry
-- no order, so the app must take them exactly as written.
select pm_uuid('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'PN-7', 'FEMALE', date '2026-08-01', 30, null, 'pm-animal-1')$q$, :'pm_project', :'pm_cohort')) as pm_a1 \gset
select pm_uuid('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'PN-19', 'MALE', date '2026-08-01', 32, null, 'pm-animal-2')$q$, :'pm_project', :'pm_cohort')) as pm_a2 \gset
select pm_uuid('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'PN-104', 'MALE', date '2026-08-02', 28, null, 'pm-animal-3')$q$, :'pm_project', :'pm_cohort')) as pm_a3 \gset
select pm_uuid('00000000-0000-4000-8000-000000000001', format($q$
  select public.register_livestock_animal('10000000-0000-4000-8000-000000000001', %L, %L,
    'PN-5', 'FEMALE', date '2026-08-03', 26, null, 'pm-animal-4')$q$, :'pm_project', :'pm_cohort')) as pm_a4 \gset

-- Two heads enter the first barn as births, in one command.
select pm_int('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-7','PN-19']::text[], %L, 'BIRTH', date '2026-09-01', 'ولادة', 'pm-enter-1')$q$,
    :'pm_project', :'pm_pen_a')) as pm_entered \gset
select 1/case when :pm_entered = 2 then 1 else 0 end as pm_two_heads_entered;
select 1/case when (select heads from public.livestock_pens_read where pen_id=:'pm_pen_a') = 2
  then 1 else 0 end as pm_pen_counts_heads;
select 1/case when (select count(*)=2 from public.livestock_pen_heads_read where pen_id=:'pm_pen_a')
  then 1 else 0 end as pm_heads_listed;
-- The numbers are kept exactly as the owner wrote them, not renumbered.
select 1/case when not exists (select 1 from public.livestock_pen_heads_read
  where pen_id=:'pm_pen_a' and owner_number='PN-104')
  and exists (select 1 from public.livestock_pen_heads_read
  where pen_id=:'pm_pen_a' and owner_number='PN-19')
  then 1 else 0 end as pm_numbers_verbatim;
select 1/case when (select count(*)=2 from public.livestock_pen_archive_read
  where pen_id=:'pm_pen_a' and direction='IN' and reason='BIRTH' and occurred_on=date '2026-09-01')
  then 1 else 0 end as pm_archive_records_births;
select 1/case when (select pen_since=date '2026-09-01' from public.livestock_pen_heads_read
  where pen_id=:'pm_pen_a' and owner_number='PN-7') then 1 else 0 end as pm_pen_since_kept;

-- A move between barns shows in both archives, from each side.
select pm_int('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-7']::text[], %L, 'TRANSFER', date '2026-09-05', null, 'pm-transfer-1')$q$,
    :'pm_project', :'pm_pen_b')) as pm_transferred \gset
select 1/case when (select heads from public.livestock_pens_read where pen_id=:'pm_pen_a') = 1
  and (select heads from public.livestock_pens_read where pen_id=:'pm_pen_b') = 1
  then 1 else 0 end as pm_transfer_moves_one_head;
select 1/case when exists (select 1 from public.livestock_pen_archive_read
  where pen_id=:'pm_pen_a' and direction='OUT' and reason='TRANSFER' and owner_number='PN-7'
    and other_pen_name='عنبر النوتي') then 1 else 0 end as pm_out_side_names_target;
select 1/case when exists (select 1 from public.livestock_pen_archive_read
  where pen_id=:'pm_pen_b' and direction='IN' and reason='TRANSFER' and owner_number='PN-7'
    and other_pen_name='عنبر الخلفان') then 1 else 0 end as pm_in_side_names_source;

-- Replay of the same command key changes nothing and returns the same count.
select 1/case when pm_int('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-7','PN-19']::text[], %L, 'BIRTH', date '2026-09-01', 'ولادة', 'pm-enter-1')$q$,
    :'pm_project', :'pm_pen_a')) = 2
  and (select count(*) from public.livestock_pen_movements where idempotency_key='pm-enter-1') = 2
  then 1 else 0 end as pm_replay_is_idempotent;
select 1/case when pm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-7','PN-19']::text[], %L, 'BIRTH', date '2026-09-02', 'ولادة', 'pm-enter-1')$q$,
    :'pm_project', :'pm_pen_a')) like '%idempotency key payload mismatch%'
  then 1 else 0 end as pm_replay_payload_mismatch_rejected;

-- Reasons have to match the direction the head travelled.
select 1/case when pm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-104']::text[], %L, 'SALE', date '2026-09-06', null, 'pm-bad-entry-1')$q$,
    :'pm_project', :'pm_pen_a')) like '%entry reason must be birth, purchase or other%'
  then 1 else 0 end as pm_entry_reason_checked;
select 1/case when pm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-19']::text[], %L, 'BIRTH', date '2026-09-06', null, 'pm-bad-transfer-1')$q$,
    :'pm_project', :'pm_pen_b')) like '%transfer reason must be transfer or other%'
  then 1 else 0 end as pm_transfer_reason_checked;
select 1/case when pm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-104']::text[], null, 'SALE', date '2026-09-06', null, 'pm-bad-exit-1')$q$,
    :'pm_project')) like '%is not in a pen%'
  then 1 else 0 end as pm_exit_needs_a_pen;
-- One command is one kind of move.
select 1/case when pm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-19','PN-104']::text[], %L, 'OTHER', date '2026-09-06', null, 'pm-mixed-1')$q$,
    :'pm_project', :'pm_pen_b')) like '%must all enter or all leave the same way%'
  then 1 else 0 end as pm_mixed_directions_rejected;
select 1/case when pm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-104']::text[], %L, 'OTHER', date '2026-09-06', null, 'pm-other-project-pen-1')$q$,
    :'pm_project', gen_random_uuid())) like '%livestock pen not found in this project%'
  then 1 else 0 end as pm_foreign_pen_rejected;
select 1/case when pm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-19']::text[], %L, 'TRANSFER', date '2026-09-06', null, 'pm-same-pen-1')$q$,
    :'pm_project', :'pm_pen_a')) like '%already in this pen%'
  then 1 else 0 end as pm_same_pen_rejected;
select 1/case when pm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-999']::text[], %L, 'BIRTH', date '2026-09-06', null, 'pm-unknown-1')$q$,
    :'pm_project', :'pm_pen_a')) like '%animal number not found%'
  then 1 else 0 end as pm_unknown_number_rejected;

-- The per-head assign the animals screen already uses writes the archive too,
-- and records nothing when the head is already there.
select 1/case when pm_int('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-5']::text[], %L, 'PURCHASE', date '2026-09-07', null, 'pm-enter-2')$q$,
    :'pm_project', :'pm_pen_b')) = 1 then 1 else 0 end as pm_purchase_entered;
-- The assign reports what it did (or why it could not) before the assertion
-- below reads it, so a refusal is visible in the gate output.
select pm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.assign_livestock_animal_pen('10000000-0000-4000-8000-000000000001', %L, %L, %L, date '2026-09-08')$q$,
    :'pm_project', :'pm_a4', :'pm_pen_a')) as pm_assign_result;
select 1/case when (select count(*) from public.livestock_pen_archive_read
    where pen_id=:'pm_pen_a' and owner_number='PN-5' and direction='IN' and reason='TRANSFER'
      and occurred_on=date '2026-09-08') = 1
  then 1 else 0 end as pm_assign_records_archive;
select 1/case when pm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.assign_livestock_animal_pen('10000000-0000-4000-8000-000000000001', %L, %L, %L, date '2026-09-09')$q$,
    :'pm_project', :'pm_a4', :'pm_pen_a')) = 'NO_EXCEPTION'
  and (select count(*) from public.livestock_pen_movements
       where animal_id=:'pm_a4' and occurred_on=date '2026-09-09') = 0
  then 1 else 0 end as pm_assign_same_pen_records_nothing;

-- Leaving the farm closes the head's place without another screen.
select 1/case when pm_int('00000000-0000-4000-8000-000000000001', format($q$
  select public.mark_livestock_animals_exit('10000000-0000-4000-8000-000000000001', %L, %L,
    array['PN-19']::text[], 'DEAD', date '2026-09-10', 'DISEASE', 'pm-exit-1')$q$,
    :'pm_project', :'pm_cohort')) = 1 then 1 else 0 end as pm_dead_head_exited;
select 1/case when (select heads from public.livestock_pens_read where pen_id=:'pm_pen_a') = 1
  then 1 else 0 end as pm_exit_lowers_headcount;
select 1/case when not exists (select 1 from public.livestock_pen_heads_read
  where owner_number='PN-19') then 1 else 0 end as pm_exit_removes_from_pen_list;
select 1/case when exists (select 1 from public.livestock_pen_archive_read
  where pen_id=:'pm_pen_a' and owner_number='PN-19' and direction='OUT' and reason='DEATH'
    and occurred_on=date '2026-09-10') then 1 else 0 end as pm_exit_archived_with_reason;
select 1/case when pm_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_pen_moves('10000000-0000-4000-8000-000000000001', %L,
    array['PN-19']::text[], %L, 'OTHER', date '2026-09-11', null, 'pm-exited-move-1')$q$,
    :'pm_project', :'pm_pen_b')) like '%already left the farm%'
  then 1 else 0 end as pm_exited_head_cannot_move;

-- The owner's in/out totals, per barn and per reason.
select 1/case when (
  select heads from public.livestock_pen_flow_read
   where pen_id=:'pm_pen_a' and direction='IN' and reason='BIRTH') = 2
  and (select heads from public.livestock_pen_flow_read
   where pen_id=:'pm_pen_a' and direction='OUT' and reason='TRANSFER') = 1
  and (select heads from public.livestock_pen_flow_read
   where pen_id=:'pm_pen_a' and direction='OUT' and reason='DEATH') = 1
  and (select heads from public.livestock_pen_flow_read
   where pen_id=:'pm_pen_b' and direction='IN' and reason='PURCHASE') = 1
  then 1 else 0 end as pm_flow_totals;

-- The place may move; the facts the head entered with may not. Checked as the
-- database owner, because the guard - not a grant - is what must hold.
do $$
declare
  v_animal uuid;
  v_blocked boolean;
begin
  select a.id into v_animal
    from public.livestock_animals a
    join public.investment_projects p on p.id = a.project_id
   where p.internal_reference = 'GF020-LS-A' and a.identifier_value = 'PN-7';

  v_blocked := false;
  begin
    update public.livestock_animal_profiles set entry_date = date '2026-01-01' where animal_id = v_animal;
  exception when others then
    if sqlerrm not like '%append-only%' then raise; end if;
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'profile entry facts were rewritten'; end if;

  v_blocked := false;
  begin
    delete from public.livestock_animal_profiles where animal_id = v_animal;
  exception when others then
    if sqlerrm not like '%append-only%' then raise; end if;
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'a profile was deleted'; end if;
end $$;
select 1 as pm_entry_facts_append_only;

-- The archive is the record: it cannot be rewritten or erased, not even by the
-- database owner who writes it.
do $$
declare v_blocked boolean := false;
begin
  begin
    update public.livestock_pen_movements set reason='OTHER' where idempotency_key='pm-enter-1';
  exception when others then
    if sqlerrm not like '%append-only%' then raise; end if;
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'pen movements were rewritten'; end if;

  v_blocked := false;
  begin
    delete from public.livestock_pen_movements where idempotency_key='pm-enter-1';
  exception when others then
    if sqlerrm not like '%append-only%' then raise; end if;
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'pen movements were erased'; end if;
end $$;
select 1 as pm_movements_immutable;

-- And a member cannot reach the archive to edit it in the first place.
select 1/case when pm_catch('00000000-0000-4000-8000-000000000001', $q$
  update public.livestock_pen_movements set reason='OTHER' where idempotency_key='pm-enter-1'$q$)
  <> 'NO_EXCEPTION' then 1 else 0 end as pm_members_cannot_edit_archive;
