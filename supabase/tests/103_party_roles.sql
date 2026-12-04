-- Party roles and the party directory commands: create-with-roles, idempotent
-- replay, payload mismatch, role validation, edits, tenant isolation, grants.

-- Runs a statement as an authenticated user and returns its scalar result.
create or replace function s103_run(p_user uuid, p_sql text)
returns text language plpgsql as $$
declare v_result text;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', false);
  execute p_sql into v_result;
  reset role;
  return v_result;
end $$;

-- Runs a statement as an authenticated user for its effect (void commands).
create or replace function s103_act(p_user uuid, p_sql text)
returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', false);
  execute p_sql;
  reset role;
  return 'OK';
end $$;

-- Returns the error message a statement raises, or NO_EXCEPTION.
create or replace function s103_catch(p_user uuid, p_sql text)
returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', false);
  begin
    execute p_sql;
  exception when others then
    reset role;
    return sqlerrm;
  end;
  reset role;
  return 'NO_EXCEPTION';
end $$;

-- Fixtures: one organization with an owner and a plain member, plus an
-- outsider who owns a second organization.
insert into auth.users(id) values
  ('00000000-0000-4000-8000-000000000401'),
  ('00000000-0000-4000-8000-000000000402'),
  ('00000000-0000-4000-8000-000000000403');
insert into public.organizations(id, name) values
  ('10000000-0000-4000-8000-000000000401', 'منظمة الأطراف'),
  ('10000000-0000-4000-8000-000000000402', 'منظمة أخرى');
insert into public.memberships(organization_id, user_id, role, status) values
  ('10000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000401', 'OWNER', 'ACTIVE'),
  ('10000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000402', 'MEMBER', 'ACTIVE'),
  ('10000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000403', 'OWNER', 'ACTIVE');

-- 1. A party is created with its roles in one command.
select s103_run('00000000-0000-4000-8000-000000000401', $f$
  select public.create_party_with_roles(
    '10000000-0000-4000-8000-000000000401', 'شركة أعلاف النيل', 'ORGANIZATION',
    array['SUPPLIER','TRANSPORTER'], 'party-key-0001')$f$) as s103_party \gset
select 1 / case when (select count(*) from public.parties where id = :'s103_party') = 1 then 1 else 0 end as party_created;
select 1 / case when (select count(*) from public.party_roles where party_id = :'s103_party') = 2 then 1 else 0 end as roles_created;
select 1 / case when (select array_agg(role order by role) from public.party_roles where party_id = :'s103_party')
  = array['SUPPLIER','TRANSPORTER'] then 1 else 0 end as roles_exact;

-- 2. A replay of the same key returns the same party and creates no second one.
select 1 / case when s103_run('00000000-0000-4000-8000-000000000401', $f$
  select public.create_party_with_roles(
    '10000000-0000-4000-8000-000000000401', 'شركة أعلاف النيل', 'ORGANIZATION',
    array['SUPPLIER','TRANSPORTER'], 'party-key-0001')$f$) = :'s103_party' then 1 else 0 end as replay_same_party;
select 1 / case when (select count(*) from public.parties
  where organization_id = '10000000-0000-4000-8000-000000000401'
    and idempotency_key = 'party-key-0001') = 1 then 1 else 0 end as replay_no_duplicate;

-- 3. The same key with different data is refused, not silently reused.
select 1 / case when s103_catch('00000000-0000-4000-8000-000000000401', $f$
  select public.create_party_with_roles(
    '10000000-0000-4000-8000-000000000401', 'اسم مختلف تمامًا', 'PERSON',
    array['VET'], 'party-key-0001')$f$) = 'idempotency key payload mismatch' then 1 else 0 end as payload_mismatch;

-- 4. Role vocabulary and presence are enforced by the command, not the form.
select 1 / case when s103_catch('00000000-0000-4000-8000-000000000401', $f$
  select public.create_party_with_roles(
    '10000000-0000-4000-8000-000000000401', 'طرف بدور غير معروف', 'PERSON',
    array['LANDLORD'], 'party-key-0002')$f$) = 'invalid party role' then 1 else 0 end as invalid_role;
select 1 / case when s103_catch('00000000-0000-4000-8000-000000000401', $f$
  select public.create_party_with_roles(
    '10000000-0000-4000-8000-000000000401', 'طرف بلا دور', 'PERSON',
    array[]::text[], 'party-key-0003')$f$) = 'party roles required' then 1 else 0 end as roles_required;
select 1 / case when s103_catch('00000000-0000-4000-8000-000000000401', $f$
  select public.create_party_with_roles(
    '10000000-0000-4000-8000-000000000401', 'x', 'PERSON',
    array['VET'], 'party-key-0004')$f$) = 'invalid party name' then 1 else 0 end as name_too_short;

-- 5. A member may classify parties; an outsider may not touch this tenant.
select 1 / case when s103_run('00000000-0000-4000-8000-000000000402', $f$
  select public.create_party_with_roles(
    '10000000-0000-4000-8000-000000000401', 'د. أحمد البيطري', 'PERSON',
    array['VET'], 'party-key-0005')$f$) is not null then 1 else 0 end as member_can_create;
select 1 / case when s103_catch('00000000-0000-4000-8000-000000000403', $f$
  select public.create_party_with_roles(
    '10000000-0000-4000-8000-000000000401', 'محاولة من خارج المنظمة', 'PERSON',
    array['OTHER'], 'party-key-0006')$f$) = 'forbidden' then 1 else 0 end as outsider_denied;

-- 6. Editing replaces the classification and the name, and keeps the party id.
select s103_act('00000000-0000-4000-8000-000000000401', format($f$
  select public.update_party(
    '10000000-0000-4000-8000-000000000401', %L,
    'شركة أعلاف النيل والدلتا', 'ORGANIZATION', array['SUPPLIER'])$f$, :'s103_party')) as s103_update;
select 1 / case when (select legal_name from public.parties where id = :'s103_party')
  = 'شركة أعلاف النيل والدلتا' then 1 else 0 end as name_updated;
select 1 / case when (select array_agg(role order by role) from public.party_roles where party_id = :'s103_party')
  = array['SUPPLIER'] then 1 else 0 end as roles_replaced;

-- 7. Editing a party of another tenant fails rather than creating one.
select 1 / case when s103_catch('00000000-0000-4000-8000-000000000403', format($f$
  select public.update_party(
    '10000000-0000-4000-8000-000000000402', %L,
    'اسم', 'PERSON', array['OTHER'])$f$, :'s103_party')) = 'party not found' then 1 else 0 end as cross_tenant_update_denied;

-- 8. RLS: the outsider sees no classification rows, and the table is forced.
select 1 / case when s103_run('00000000-0000-4000-8000-000000000403',
  $f$ select count(*)::text from public.party_roles$f$) = '0' then 1 else 0 end as cross_tenant_read_denied;
do $$
declare v_rel record;
begin
  select c.relrowsecurity, c.relforcerowsecurity into v_rel
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'party_roles' and c.relkind in ('r','p');
  if not found or not v_rel.relrowsecurity or not v_rel.relforcerowsecurity then
    raise exception 'party_roles must have ENABLE + FORCE RLS';
  end if;
end $$;

-- 9. Grants: anon can reach neither the table nor the commands.
select 1 / case when has_function_privilege('anon',
  'public.create_party_with_roles(uuid,text,text,text[],text)', 'EXECUTE') then 0 else 1 end as anon_cannot_create;
select 1 / case when has_function_privilege('anon',
  'public.update_party(uuid,uuid,text,text,text[])', 'EXECUTE') then 0 else 1 end as anon_cannot_update;
select 1 / case when has_function_privilege('authenticated',
  'public.create_party_with_roles(uuid,text,text,text[],text)', 'EXECUTE') then 1 else 0 end as authenticated_can_create;

select 'S103 party roles PASS' as result;
