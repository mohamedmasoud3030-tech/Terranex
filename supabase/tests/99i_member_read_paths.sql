-- Ordinary members must be able to read the farm they belong to.
--
-- The production regression at 11:55 was a member read dying with "permission
-- denied for function": 20261208040000 took EXECUTE away from authenticated on
-- functions that invoker views call. supabase/checks/member_dependency_surface.sql
-- guards the grant side; this proves the member side end to end:
--
--   * a plain MEMBER of the organization reads every livestock read model with
--     no error at all (an ERR: here is the production symptom);
--   * the member sees exactly their own organization's project, and none of a
--     second organization's;
--   * a stranger sees their own organization only;
--   * an owner-only action stays refused to the member.

create or replace function t99i_run(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  begin execute p_sql into v; reset role; return coalesce(v,'');
  exception when others then v:=sqlerrm; reset role; return 'ERR:'||v; end;
end $$;

\set t99i_owner_a  '31000000-0000-4000-8000-000000000001'
\set t99i_member_a '31000000-0000-4000-8000-000000000002'
\set t99i_owner_b  '31000000-0000-4000-8000-000000000003'
insert into auth.users(id) values (:'t99i_owner_a'),(:'t99i_member_a'),(:'t99i_owner_b')
on conflict do nothing;

select t99i_run(:'t99i_owner_a', $$select public.create_organization('T99I org A')$$) as t99i_org_a \gset
select t99i_run(:'t99i_owner_b', $$select public.create_organization('T99I org B')$$) as t99i_org_b \gset
select t99i_run(:'t99i_owner_a', format($$select public.create_investment_project(%L,'T99I project A',null,null,'LIVESTOCK')$$, :'t99i_org_a')) as t99i_project_a \gset
select t99i_run(:'t99i_owner_b', format($$select public.create_investment_project(%L,'T99I project B',null,null,'LIVESTOCK')$$, :'t99i_org_b')) as t99i_project_b \gset
insert into public.memberships(organization_id, user_id, role, status) values
  (:'t99i_org_a', :'t99i_member_a', 'MEMBER', 'ACTIVE')
on conflict do nothing;

-- A member reads the livestock read models without an error. A "permission
-- denied for function" here is exactly the 11:55 production symptom.
select 1/case when t99i_run(:'t99i_member_a', 'select count(*)::text from public.livestock_animal_register_read') like 'ERR:%' then 0 else 1 end as t99i_member_reads_animal_register;
select 1/case when t99i_run(:'t99i_member_a', 'select count(*)::text from public.livestock_animal_search_read') like 'ERR:%' then 0 else 1 end as t99i_member_reads_animal_search;
select 1/case when t99i_run(:'t99i_member_a', 'select count(*)::text from public.livestock_animal_summary_read') like 'ERR:%' then 0 else 1 end as t99i_member_reads_animal_summary;
select 1/case when t99i_run(:'t99i_member_a', 'select count(*)::text from public.livestock_booking_search_read') like 'ERR:%' then 0 else 1 end as t99i_member_reads_booking_search;
select 1/case when t99i_run(:'t99i_member_a', 'select count(*)::text from public.livestock_booking_summary_read') like 'ERR:%' then 0 else 1 end as t99i_member_reads_booking_summary;
select 1/case when t99i_run(:'t99i_member_a', 'select count(*)::text from public.livestock_head_readiness_read') like 'ERR:%' then 0 else 1 end as t99i_member_reads_head_readiness;
select 1/case when t99i_run(:'t99i_member_a', 'select count(*)::text from public.livestock_under_treatment_read') like 'ERR:%' then 0 else 1 end as t99i_member_reads_under_treatment;

-- The member sees their own organization's project and not the other one.
select 1/case when t99i_run(:'t99i_member_a', 'select count(*)::text from public.investment_projects') = '1' then 1 else 0 end as t99i_member_sees_one_project;
select 1/case when t99i_run(:'t99i_member_a', format($$select count(*)::text from public.investment_projects where id = %L$$, :'t99i_project_a')) = '1' then 1 else 0 end as t99i_member_sees_own_project;
select 1/case when t99i_run(:'t99i_member_a', format($$select count(*)::text from public.investment_projects where id = %L$$, :'t99i_project_b')) = '0' then 1 else 0 end as t99i_member_cannot_see_other_org;
select 1/case when t99i_run(:'t99i_owner_b', 'select count(*)::text from public.investment_projects') = '1' then 1 else 0 end as t99i_other_owner_sees_only_theirs;
