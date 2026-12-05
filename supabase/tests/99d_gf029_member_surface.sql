-- GF-029 member surface: a plain member cannot move money decisions.
--
-- Proves, by calling as the real roles:
--   * a member who did not prepare a draft obligation cannot edit or delete it,
--     while its preparer and the organization owner still can;
--   * a member cannot classify or unclassify an authorized cost, while the
--     owner still can;
--   * a non-member is refused by both.

create or replace function t99d_run(p_user uuid, p_sql text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function t99d_exec(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  begin execute p_sql; reset role; return 'OK';
  exception when others then v:=sqlerrm; reset role; return 'ERR:'||v; end;
end $$;

\set t99d_owner    '30000000-0000-4000-8000-000000000001'
\set t99d_member_a '30000000-0000-4000-8000-000000000002'
\set t99d_member_b '30000000-0000-4000-8000-000000000003'
\set t99d_stranger '30000000-0000-4000-8000-000000000004'
insert into auth.users(id) values (:'t99d_owner'),(:'t99d_member_a'),(:'t99d_member_b'),(:'t99d_stranger')
on conflict do nothing;

select t99d_run(:'t99d_owner', $$select public.create_organization('T99D org')$$) as t99d_org \gset
select t99d_run(:'t99d_owner', format($$select public.create_investment_project(%L,'T99D project',null,null,'LIVESTOCK')$$, :'t99d_org')) as t99d_project \gset
select t99d_run(:'t99d_owner', format($$select public.create_party(%L,'T99D supplier','ORGANIZATION')$$, :'t99d_org')) as t99d_party \gset
insert into public.memberships(organization_id, user_id, role, status) values
  (:'t99d_org', :'t99d_member_a', 'MEMBER', 'ACTIVE'),
  (:'t99d_org', :'t99d_member_b', 'MEMBER', 'ACTIVE')
on conflict do nothing;

select t99d_run(:'t99d_member_a', format($$select public.create_cost_obligation(%L,%L,%L,'T99D draft',250000,'EGP',current_date,'EXPENSE','t99d-draft-0001')$$, :'t99d_org', :'t99d_project', :'t99d_party')) as t99d_draft \gset
select t99d_run(:'t99d_member_a', format($$select public.create_cost_obligation(%L,%L,%L,'T99D authorized',900000,'EGP',current_date,'EXPENSE','t99d-auth-0001')$$, :'t99d_org', :'t99d_project', :'t99d_party')) as t99d_auth \gset
select t99d_exec(:'t99d_owner', format($$select public.authorize_cost_obligation(%L,%L,'t99d-authorize-01')$$, :'t99d_org', :'t99d_auth')) as t99d_authorize_result \gset
select 1/case when :'t99d_authorize_result'='OK' then 1 else 0 end as t99d_owner_can_authorize;

select 1/case when t99d_exec(:'t99d_member_b', format($$select public.delete_cost_obligation_draft(%L,%L)$$, :'t99d_org', :'t99d_draft'))
  = 'ERR:forbidden: only the preparer or the organization owner can delete a draft obligation'
then 1 else 0 end as t99d_other_member_cannot_delete_draft;
select 1/case when t99d_exec(:'t99d_member_b', format($$select public.update_cost_obligation_draft(%L,%L,%L,'T99D edited by B',250000,'EGP',current_date,'EXPENSE')$$, :'t99d_org', :'t99d_draft', :'t99d_party'))
  = 'ERR:forbidden: only the preparer or the organization owner can edit a draft obligation'
then 1 else 0 end as t99d_other_member_cannot_edit_draft;
select 1/case when t99d_exec(:'t99d_stranger', format($$select public.delete_cost_obligation_draft(%L,%L)$$, :'t99d_org', :'t99d_draft'))
  = 'ERR:forbidden'
then 1 else 0 end as t99d_nonmember_cannot_delete_draft;
select 1/case when t99d_exec(:'t99d_member_a', format($$select public.update_cost_obligation_draft(%L,%L,%L,'T99D edited by A',300000,'EGP',current_date,'EXPENSE')$$, :'t99d_org', :'t99d_draft', :'t99d_party'))='OK'
then 1 else 0 end as t99d_preparer_can_edit_own_draft;
select 1/case when t99d_exec(:'t99d_owner', format($$select public.update_cost_obligation_draft(%L,%L,%L,'T99D edited by owner',350000,'EGP',current_date,'EXPENSE')$$, :'t99d_org', :'t99d_draft', :'t99d_party'))='OK'
then 1 else 0 end as t99d_owner_can_edit_members_draft;
select 1/case when t99d_exec(:'t99d_member_a', format($$select public.delete_cost_obligation_draft(%L,%L)$$, :'t99d_org', :'t99d_draft'))='OK'
then 1 else 0 end as t99d_preparer_can_delete_own_draft;

select 1/case when t99d_exec(:'t99d_member_a', format($$select public.classify_project_cost(%L,%L,%L,'EXCLUDED_FROM_MANAGEMENT_RESULT','T99D member attempt','t99d-class-0001')$$, :'t99d_org', :'t99d_project', :'t99d_auth'))
  = 'ERR:forbidden: organization owner required'
then 1 else 0 end as t99d_member_cannot_classify_cost;
select 1/case when t99d_exec(:'t99d_stranger', format($$select public.classify_project_cost(%L,%L,%L,'PROJECT_OVERHEAD','T99D stranger attempt','t99d-class-0002')$$, :'t99d_org', :'t99d_project', :'t99d_auth'))
  = 'ERR:forbidden'
then 1 else 0 end as t99d_nonmember_cannot_classify_cost;
select t99d_run(:'t99d_owner', format($$select public.classify_project_cost(%L,%L,%L,'PROJECT_OVERHEAD','T99D owner classification','t99d-class-0003')$$, :'t99d_org', :'t99d_project', :'t99d_auth')) as t99d_classification \gset
select 1/case when :'t99d_classification' <> '' then 1 else 0 end as t99d_owner_can_classify_cost;
select 1/case when t99d_exec(:'t99d_member_a', format($$select public.reverse_project_cost_classification(%L,%L,%L,'T99D member reverse','t99d-rev-0001')$$, :'t99d_org', :'t99d_project', :'t99d_classification'))
  = 'ERR:forbidden: organization owner required'
then 1 else 0 end as t99d_member_cannot_reverse_classification;
select 1/case when t99d_exec(:'t99d_owner', format($$select public.reverse_project_cost_classification(%L,%L,%L,'T99D owner reverse','t99d-rev-0002')$$, :'t99d_org', :'t99d_project', :'t99d_classification'))='OK'
then 1 else 0 end as t99d_owner_can_reverse_classification;

select 1/case when not has_function_privilege('anon','public.classify_project_cost(uuid,uuid,uuid,text,text,text)','execute')
  and has_function_privilege('authenticated','public.classify_project_cost(uuid,uuid,uuid,text,text,text)','execute')
  and not has_function_privilege('anon','public.delete_cost_obligation_draft(uuid,uuid)','execute')
  and has_function_privilege('authenticated','public.delete_cost_obligation_draft(uuid,uuid)','execute')
then 1 else 0 end as t99d_surface_unchanged;
