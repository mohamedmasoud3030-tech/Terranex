-- GF-029 permissions: default-deny proof for the animal register, the slaughter
-- events and the slaughter bookings.
--
-- Proves, by calling as the real roles rather than by reading the catalog alone:
--   * anon reaches no table, view, command or guard function;
--   * an authenticated member reads through the views and writes only through
--     the commands (browser DML and TRUNCATE are refused);
--   * an authenticated non-member is refused by every command and reads nothing;
--   * a member of another organization reads only their own organization.

create or replace function perm_run(p_user uuid, p_sql text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function perm_txt(p_user uuid, p_role text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub',coalesce(p_user::text,''),true);
  perform set_config('role',p_role,false);
  begin execute p_sql into v; reset role; return coalesce(v,'OK');
  exception when others then v:=sqlerrm; reset role; return 'ERR:'||v; end;
end $$;
create or replace function perm_exec(p_user uuid, p_role text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub',coalesce(p_user::text,''),true);
  perform set_config('role',p_role,false);
  begin execute p_sql; reset role; return 'OK';
  exception when others then v:=sqlerrm; reset role; return 'ERR:'||v; end;
end $$;

\set perm_org_a '10000000-0000-4000-8000-000000000001'
\set perm_org_b '20000000-0000-4000-8000-000000000002'
\set perm_member '00000000-0000-4000-8000-000000000001'
\set perm_stranger '00000000-0000-4000-8000-0000000000ff'
\set perm_tenant_b '00000000-0000-4000-8000-000000000002'
select id as perm_project_a from public.investment_projects where internal_reference='GF020-LS-A' \gset
select id as perm_project_b from public.investment_projects where internal_reference='GF020-LS-B' \gset

-- ---------------------------------------------------------------------------
-- 1. Catalog: forced RLS, one read policy, security_invoker views, no anon grant.
-- ---------------------------------------------------------------------------
select 1/case when (
  select count(*)=4 and bool_and(c.relrowsecurity and c.relforcerowsecurity)
  from pg_class c
  where c.relnamespace='public'::regnamespace
    and c.relname in ('livestock_animal_profiles','livestock_slaughter_events',
                      'livestock_animal_exits','livestock_slaughter_bookings')
) then 1 else 0 end as perm_tables_enable_and_force_rls;

select 1/case when (
  select count(*)=4 from pg_policies
  where schemaname='public'
    and tablename in ('livestock_animal_profiles','livestock_slaughter_events',
                      'livestock_animal_exits','livestock_slaughter_bookings')
    and cmd='SELECT' and roles='{authenticated}'::name[]
) then 1 else 0 end as perm_one_select_policy_each;

select 1/case when (
  select count(*)=4 from pg_class c
  where c.relnamespace='public'::regnamespace and c.relkind='v'
    and c.relname in ('livestock_animal_register_read','livestock_slaughter_events_read',
                      'livestock_slaughter_bookings_read','livestock_cohort_slaughter_read')
    and coalesce(c.reloptions::text,'') like '%security_invoker=on%'
) then 1 else 0 end as perm_views_security_invoker;

select 1/case when not exists (
  select 1 from information_schema.role_table_grants
  where table_schema='public' and grantee='anon'
    and table_name in ('livestock_animal_profiles','livestock_slaughter_events',
                       'livestock_animal_exits','livestock_slaughter_bookings',
                       'livestock_animal_register_read','livestock_slaughter_events_read',
                       'livestock_slaughter_bookings_read','livestock_cohort_slaughter_read')
) then 1 else 0 end as perm_no_anon_table_or_view_grant;

-- No GF-029 function is executable by anon, including the trigger guards.
select 1/case when not exists (
  select 1 from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prokind='f'
    and p.proname in ('gf029_booking_terms_guard','gf029_slaughter_quantity_guard',
                      'gf029_booking_duplicate_guard','register_livestock_animal',
                      'record_livestock_slaughter','mark_livestock_animals_exit',
                      'create_livestock_slaughter_booking','cancel_livestock_slaughter_booking',
                      'deliver_livestock_slaughter_booking')
    and has_function_privilege('anon',p.oid,'EXECUTE')
) then 1 else 0 end as perm_no_anon_execute;

select 1/case when has_function_privilege('authenticated',
  'public.register_livestock_animal(uuid,uuid,uuid,text,text,date,numeric,text,text,text)','EXECUTE')
  and has_function_privilege('authenticated',
  'public.record_livestock_slaughter(uuid,uuid,uuid,integer,timestamptz,numeric,text,text[],text,text,numeric)','EXECUTE')
  and has_function_privilege('authenticated',
  'public.mark_livestock_animals_exit(uuid,uuid,uuid,text[],text,date,text,text)','EXECUTE')
  and has_function_privilege('authenticated',
  'public.create_livestock_slaughter_booking(uuid,uuid,text,text,date,text,bigint,bigint,text,text,text,text,date)','EXECUTE')
  and has_function_privilege('authenticated',
  'public.cancel_livestock_slaughter_booking(uuid,uuid,uuid,text,text,text)','EXECUTE')
  and has_function_privilege('authenticated',
  'public.deliver_livestock_slaughter_booking(uuid,uuid,uuid,date,numeric,text)','EXECUTE')
then 1 else 0 end as perm_commands_authenticated;

select 1/case when not has_function_privilege('authenticated',
  'public.gf029_booking_terms_guard()','EXECUTE')
  and not has_function_privilege('authenticated','public.gf029_slaughter_quantity_guard()','EXECUTE')
  and not has_function_privilege('authenticated','public.gf029_booking_duplicate_guard()','EXECUTE')
then 1 else 0 end as perm_guards_no_execute;

select 1/case when (
  select count(*)=6 and bool_and(p.prosecdef)
    and bool_and(array_to_string(p.proconfig,',') like '%search_path=pg_catalog, public%')
  from pg_proc p
  where p.oid in (
    'public.register_livestock_animal(uuid,uuid,uuid,text,text,date,numeric,text,text,text)'::regprocedure,
    'public.record_livestock_slaughter(uuid,uuid,uuid,integer,timestamptz,numeric,text,text[],text,text,numeric)'::regprocedure,
    'public.mark_livestock_animals_exit(uuid,uuid,uuid,text[],text,date,text,text)'::regprocedure,
    'public.create_livestock_slaughter_booking(uuid,uuid,text,text,date,text,bigint,bigint,text,text,text,text,date)'::regprocedure,
    'public.cancel_livestock_slaughter_booking(uuid,uuid,uuid,text,text,text)'::regprocedure,
    'public.deliver_livestock_slaughter_booking(uuid,uuid,uuid,date,numeric,text)'::regprocedure
  )
) then 1 else 0 end as perm_commands_definer_with_pinned_search_path;

-- ---------------------------------------------------------------------------
-- 2. anon is refused by every object.
-- ---------------------------------------------------------------------------
select 1/case when not exists (
  select 1 from (values
    ('livestock_animal_profiles'),('livestock_slaughter_events'),
    ('livestock_animal_exits'),('livestock_slaughter_bookings'),
    ('livestock_animal_register_read'),('livestock_slaughter_events_read'),
    ('livestock_slaughter_bookings_read'),('livestock_cohort_slaughter_read')
  ) v(t)
  where perm_txt(null,'anon','select count(*)::text from public.'||v.t) not like 'ERR:permission denied%'
) then 1 else 0 end as perm_anon_reads_denied;

select 1/case when not exists (
  select 1 from (values
    ($$select public.register_livestock_animal('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','X','MALE',current_date,null,null,'perm-anon-1')$$),
    ($$select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',1,now(),1,'LIVE',null,null,'perm-anon-2')$$),
    ($$select public.mark_livestock_animals_exit('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',array['X'],'SOLD',current_date,null,'perm-anon-3')$$),
    ($$select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','X','QUARTER',current_date,'PER_PORTION',1,0,null,'perm-anon-4')$$),
    ($$select public.cancel_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','x')$$),
    ($$select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',current_date,null,'perm-anon-5')$$),
    ($$select public.gf029_booking_terms_guard()$$),
    ($$select public.gf029_slaughter_quantity_guard()$$),
    ($$select public.gf029_booking_duplicate_guard()$$)
  ) v(q)
  where perm_txt(null,'anon',v.q) not like 'ERR:permission denied%'
) then 1 else 0 end as perm_anon_commands_and_guards_denied;

-- ---------------------------------------------------------------------------
-- 3. A member reads through the views and writes only through the commands.
-- ---------------------------------------------------------------------------
select perm_run(:'perm_member', format($q$
  select public.create_livestock_slaughter_booking(%L, %L,
    'فحص الصلاحيات', 'QUARTER', date '2026-12-20', 'PER_PORTION', 25000, 5000, null, 'perm-book-a1')$q$,
  :'perm_org_a', :'perm_project_a')) as perm_booking_a \gset
select 1/case when :'perm_booking_a' <> '' then 1 else 0 end as perm_member_can_write;
select 1/case when perm_txt(:'perm_member','authenticated',format($q$
  select customer_name from public.livestock_slaughter_bookings_read where id=%L$q$, :'perm_booking_a'))='فحص الصلاحيات'
then 1 else 0 end as perm_member_reads_own_booking;

select 1/case when not exists (
  select 1 from (values
    ($$insert into public.livestock_animal_profiles(animal_id,organization_id,project_id,entry_date,recorded_by) values (gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),current_date,'00000000-0000-4000-8000-000000000001')$$),
    ($$update public.livestock_animal_profiles set entry_weight_kg=1$$),
    ($$delete from public.livestock_animal_profiles$$),
    ($$insert into public.livestock_slaughter_events(organization_id,project_id,cohort_id,quantity_event_id,effective_at,heads,total_weight_kg,weight_basis,capacity_units,recorded_by,idempotency_key,request_hash) values (gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),now(),1,1,'LIVE',4,'00000000-0000-4000-8000-000000000001','perm-x-1',repeat('a',64))$$),
    ($$delete from public.livestock_slaughter_events$$),
    ($$insert into public.livestock_animal_exits(animal_id,organization_id,project_id,exit_type,exit_on,recorded_by) values (gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'SOLD',current_date,'00000000-0000-4000-8000-000000000001')$$),
    ($$delete from public.livestock_animal_exits$$),
    ($$insert into public.livestock_slaughter_bookings(organization_id,project_id,customer_name,portion,booked_on,pricing_basis,price_minor_units,deposit_minor_units,currency,created_by,idempotency_key,request_hash) values (gen_random_uuid(),gen_random_uuid(),'x','QUARTER',current_date,'PER_PORTION',1,0,'EGP','00000000-0000-4000-8000-000000000001','perm-x-2',repeat('a',64))$$),
    ($$update public.livestock_slaughter_bookings set notes='x'$$),
    ($$delete from public.livestock_slaughter_bookings$$),
    ($$truncate public.livestock_slaughter_bookings$$),
    ($$update public.livestock_slaughter_bookings_read set notes='x'$$)
  ) v(s)
  where perm_exec(:'perm_member','authenticated',v.s) not like 'ERR:permission denied%'
) then 1 else 0 end as perm_member_browser_dml_denied;

-- ---------------------------------------------------------------------------
-- 4. A stranger is refused by every command and reads nothing.
-- ---------------------------------------------------------------------------
select 1/case when not exists (
  select 1 from (values
    ($$select public.create_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','غريب','QUARTER',current_date,'PER_PORTION',1,0,null,'perm-stranger-1')$$),
    ($$select public.register_livestock_animal('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','Z-1','MALE',current_date,null,null,'perm-stranger-2')$$),
    ($$select public.record_livestock_slaughter('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',1,now(),1,'LIVE',null,null,'perm-stranger-3')$$),
    ($$select public.mark_livestock_animals_exit('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',array['Z-1'],'SOLD',current_date,null,'perm-stranger-4')$$),
    ($$select public.cancel_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','x')$$),
    ($$select public.deliver_livestock_slaughter_booking('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',current_date,null,'perm-stranger-5')$$)
  ) v(q)
  where perm_txt(:'perm_stranger','authenticated',v.q) not like 'ERR:forbidden%'
) then 1 else 0 end as perm_stranger_commands_forbidden;

select 1/case when not exists (
  select 1 from (values
    ('livestock_animal_register_read'),('livestock_slaughter_events_read'),
    ('livestock_slaughter_bookings_read'),('livestock_cohort_slaughter_read'),
    ('livestock_slaughter_bookings')
  ) v(t)
  where perm_txt(:'perm_stranger','authenticated','select count(*)::text from public.'||v.t) <> '0'
) then 1 else 0 end as perm_stranger_reads_nothing;

-- ---------------------------------------------------------------------------
-- 5. Another organization reads only its own rows.
-- ---------------------------------------------------------------------------
select perm_run(:'perm_tenant_b', format($q$
  select public.create_livestock_slaughter_booking(%L, %L,
    'عميل باء', 'HALF', date '2026-12-20', 'PER_PORTION', 30000, 0, null, 'perm-book-b1')$q$,
  :'perm_org_b', :'perm_project_b')) as perm_booking_b \gset
select 1/case when :'perm_booking_b' <> '' then 1 else 0 end as perm_tenant_b_can_write;
select 1/case when perm_txt(:'perm_tenant_b','authenticated',format($q$
  select count(*)::text from public.livestock_slaughter_bookings_read
  where id in (%L,%L)$q$, :'perm_booking_a', :'perm_booking_b'))='1'
then 1 else 0 end as perm_tenant_b_sees_only_its_own;
select 1/case when perm_txt(:'perm_tenant_b','authenticated',format($q$
  select count(*)::text from public.livestock_slaughter_bookings_read
  where id=%L
$q$, :'perm_booking_a'))='0'
then 1 else 0 end as perm_tenant_b_cannot_read_org_a_booking;
select 1/case when perm_txt(:'perm_tenant_b','authenticated',format($q$
  select count(*)::text from public.livestock_animal_register_read
  where project_id=%L
$q$, :'perm_project_a'))='0'
then 1 else 0 end as perm_tenant_b_cannot_read_org_a_register;

-- ---------------------------------------------------------------------------
-- 5. Cleanup. This file proves grants, not workflow state: it cancels the two
--    bookings it created so the workflow tests that reuse the same seed project
--    do not inherit an open booking that later slaughters would feed.
-- ---------------------------------------------------------------------------
select perm_run(:'perm_member', format($q$
  select public.cancel_livestock_slaughter_booking(%L, %L, %L, 'تنضيف بعد فحص الصلاحيات', 'UNDECIDED', null)$q$,
  :'perm_org_a', :'perm_project_a', :'perm_booking_a')) as perm_cleanup_a;
select perm_run(:'perm_tenant_b', format($q$
  select public.cancel_livestock_slaughter_booking(%L, %L, %L, 'تنضيف بعد فحص الصلاحيات', 'UNDECIDED', null)$q$,
  :'perm_org_b', :'perm_project_b', :'perm_booking_b')) as perm_cleanup_b;
