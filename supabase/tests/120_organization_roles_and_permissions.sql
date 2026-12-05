-- Organization roles and database-enforced permissions.
--
-- Proves, as the database itself, that a FARM_WORKER records farm operations
-- but never sees money or profit, that a VET records health only, and that an
-- owner still reaches everything. Self-contained: builds its own synthetic
-- livestock tenant so it does not depend on another suite's fixtures.

create or replace function r120_run(p_user uuid, p_sql text)
returns text language plpgsql as $$
declare v_result text;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', false);
  execute p_sql into v_result;
  reset role;
  return v_result;
end $$;

create or replace function r120_exec(p_user uuid, p_sql text)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', false);
  execute p_sql;
  reset role;
end $$;

create or replace function r120_catch(p_user uuid, p_sql text)
returns text language plpgsql as $$
declare v_msg text;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', false);
  begin
    execute p_sql into v_msg;
  exception when others then
    v_msg := sqlerrm;
    reset role;
    return v_msg;
  end;
  reset role;
  return 'NO_EXCEPTION';
end $$;

create or replace function r120_count(p_user uuid, p_sql text)
returns bigint language plpgsql as $$
declare v_count bigint;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', false);
  execute p_sql into v_count;
  reset role;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- Fixtures: one synthetic livestock tenant with an owner, a farm worker, a vet
-- and an office member.
-- ---------------------------------------------------------------------------
insert into auth.users(id) values
  ('00000000-0000-4000-8000-0000000009e0'),
  ('00000000-0000-4000-8000-0000000009f1'),
  ('00000000-0000-4000-8000-0000000009f2'),
  ('00000000-0000-4000-8000-0000000009f3'),
  ('00000000-0000-4000-8000-0000000009f4'),
  ('00000000-0000-4000-8000-0000000009f5'),
  ('00000000-0000-4000-8000-0000000009f6');
insert into public.organizations(id, name) values
  ('10000000-0000-4000-8000-0000000009e1', 'مزرعة الأدوار الاصطناعية');
insert into public.memberships(organization_id, user_id, role, status) values
  ('10000000-0000-4000-8000-0000000009e1', '00000000-0000-4000-8000-0000000009e0', 'OWNER', 'ACTIVE');

select r120_run('00000000-0000-4000-8000-0000000009e0', $q$
  select public.create_investment_project(
    '10000000-0000-4000-8000-0000000009e1', 'مزرعة أدوار اصطناعية',
    'ROLE-LS-A', 'synthetic roles fixture', 'LIVESTOCK')
$q$) as r120_project \gset

select r120_run('00000000-0000-4000-8000-0000000009e0', format($q$
  select public.create_livestock_profile(
    '10000000-0000-4000-8000-0000000009e1', %L, null, 'role-profile-0001')
$q$, :'r120_project')) as r120_profile \gset

select r120_run('00000000-0000-4000-8000-0000000009e0', format($q$
  select public.create_livestock_site(
    '10000000-0000-4000-8000-0000000009e1', %L, 'حظيرة الأدوار',
    'ROLE-SITE-A', 'FARM', 'البحيرة', null, 'role-site-0001')
$q$, :'r120_project')) as r120_site \gset

select r120_run('00000000-0000-4000-8000-0000000009e0', format($q$
  select public.create_livestock_herd(
    '10000000-0000-4000-8000-0000000009e1', %L, 'قطيع الأدوار',
    'ROLE-HERD-A', 'CATTLE', 'MEAT', 'بلدي', 'role-herd-0001')
$q$, :'r120_project')) as r120_herd \gset

select r120_run('00000000-0000-4000-8000-0000000009e0', format($q$
  select public.create_livestock_cohort(
    '10000000-0000-4000-8000-0000000009e1', %L, %L, %L,
    'دفعة الأدوار', 'PURCHASED', date '2026-08-01', 30, 'MALE', 'بلدي',
    '180', 'KG', 'ESTIMATED', 'محضر استلام اصطناعي', null, 'role-cohort-0001')
$q$, :'r120_project', :'r120_herd', :'r120_site')) as r120_cohort \gset

select r120_run('00000000-0000-4000-8000-0000000009e0', format($q$
  select public.transition_livestock_cohort(
    '10000000-0000-4000-8000-0000000009e1', %L, %L, 'PLANNED', 'ACTIVE',
    'بدء تشغيل دفعة الأدوار', null, 'role-cohort-activate-0001')
$q$, :'r120_project', :'r120_cohort')) as r120_activated \gset

-- Two medicine references: one vaccine, one treatment. A health event is a
-- frozen administration fact, so both are needed before any health record.
select r120_run('00000000-0000-4000-8000-0000000009e0', format($q$
  select public.create_livestock_medicine_product(
    '10000000-0000-4000-8000-0000000009e1', %L, 'ROLE-VACC-A', 'تحصين الأدوار',
    'VACCINE', null, 0, null, 'role-vaccine-0001')
$q$, :'r120_project')) as r120_vaccine \gset

select r120_run('00000000-0000-4000-8000-0000000009e0', format($q$
  select public.create_livestock_medicine_product(
    '10000000-0000-4000-8000-0000000009e1', %L, 'ROLE-MED-A', 'علاج الأدوار',
    'MEDICINE', null, 7, null, 'role-medicine-0001')
$q$, :'r120_project')) as r120_medicine \gset

-- A cash account is a money row this tenant owns; the owner sees it, farm
-- roles must not.
insert into public.project_cash_accounts(organization_id, project_id, name, currency)
values ('10000000-0000-4000-8000-0000000009e1', :'r120_project', 'خزنة الأدوار', 'EGP');

-- ---------------------------------------------------------------------------
-- 1. The owner adds a farm worker with a role, through a role invite.
-- ---------------------------------------------------------------------------
select r120_run('00000000-0000-4000-8000-0000000009e0', $q$
  select public.create_organization_role_invite(
    '10000000-0000-4000-8000-0000000009e1', 'FARM_WORKER',
    'عامل الحظيرة', 'role-invite-worker-0001')
$q$) as r120_token \gset

select 1/case when char_length(:'r120_token') = 64 then 1 else 0 end
  as role_invite_returns_one_time_token;

select 1/case when (
  select role from public.organization_invites
  where organization_id = '10000000-0000-4000-8000-0000000009e1'
    and idempotency_key = 'role-invite-worker-0001'
) = 'FARM_WORKER' then 1 else 0 end as role_invite_stores_the_role;

select r120_run('00000000-0000-4000-8000-0000000009f1', format($q$
  select public.accept_organization_invite(%L)$q$, :'r120_token')) as r120_accepted \gset

select 1/case when (
  select role from public.memberships
  where organization_id = '10000000-0000-4000-8000-0000000009e1'
    and user_id = '00000000-0000-4000-8000-0000000009f1'
    and status = 'ACTIVE'
) = 'FARM_WORKER' then 1 else 0 end as invitee_joins_with_the_invited_role;

-- The permissions apply from the first moment: no money, before any other step.
select 1/case when r120_count('00000000-0000-4000-8000-0000000009f1', $q$
  select count(*) from public.project_cash_accounts
  where organization_id = '10000000-0000-4000-8000-0000000009e1'$q$) = 0
then 1 else 0 end as new_member_has_no_money_from_the_first_moment;

-- The raw token is never stored: only its SHA-256 fingerprint.
select 1/case when (
  select count(*) from public.organization_invites
  where organization_id = '10000000-0000-4000-8000-0000000009e1'
    and idempotency_key = 'role-invite-worker-0001'
    and token_hash = encode(digest(:'r120_token', 'sha256'), 'hex')
) = 1 then 1 else 0 end as role_invite_stores_only_the_token_hash;

-- The same link is not a second seat: another person cannot use it.
select 1/case when r120_catch('00000000-0000-4000-8000-0000000009f4', format($q$
  select public.accept_organization_invite(%L)$q$, :'r120_token'))
  like '%invite already used%'
then 1 else 0 end as used_invite_cannot_be_reused_by_someone_else;

select 1/case when (
  select count(*) from public.memberships
  where organization_id = '10000000-0000-4000-8000-0000000009e1'
    and user_id = '00000000-0000-4000-8000-0000000009f4'
) = 0 then 1 else 0 end as reuse_creates_no_membership;

-- The invitee's own retry is an idempotent replay, not reuse.
select 1/case when r120_run('00000000-0000-4000-8000-0000000009f1', format($q$
  select public.accept_organization_invite(%L)$q$, :'r120_token'))
  = '10000000-0000-4000-8000-0000000009e1'
then 1 else 0 end as invitee_retry_is_idempotent;

-- An expired link is closed even if nobody used it.
select r120_run('00000000-0000-4000-8000-0000000009e0', $q$
  select public.create_organization_role_invite(
    '10000000-0000-4000-8000-0000000009e1', 'VET', 'دعوة منتهية', 'role-invite-expired-0001')
$q$) as r120_expired_token \gset

update public.organization_invites
   set created_at = now() - interval '8 days',
       expires_at = now() - interval '1 hour'
 where organization_id = '10000000-0000-4000-8000-0000000009e1'
   and idempotency_key = 'role-invite-expired-0001';

select 1/case when r120_catch('00000000-0000-4000-8000-0000000009f5', format($q$
  select public.accept_organization_invite(%L)$q$, :'r120_expired_token'))
  like '%invite expired%'
then 1 else 0 end as expired_role_invite_is_refused;

-- A revoked link is closed too.
select r120_run('00000000-0000-4000-8000-0000000009e0', $q$
  select public.create_organization_role_invite(
    '10000000-0000-4000-8000-0000000009e1', 'FARM_WORKER', 'دعوة ملغاة', 'role-invite-revoked-0001')
$q$) as r120_revoked_token \gset

select r120_exec('00000000-0000-4000-8000-0000000009e0', $q$
  select public.revoke_organization_invite(
    '10000000-0000-4000-8000-0000000009e1',
    (select id from public.organization_invites
      where organization_id = '10000000-0000-4000-8000-0000000009e1'
        and idempotency_key = 'role-invite-revoked-0001'))
$q$);

select 1/case when r120_catch('00000000-0000-4000-8000-0000000009f6', format($q$
  select public.accept_organization_invite(%L)$q$, :'r120_revoked_token'))
  like '%invite revoked%'
then 1 else 0 end as revoked_role_invite_is_refused;

-- An existing owner who opens a farm-worker link stays an owner: accepting an
-- invite reactivates a membership, it never demotes one.
select r120_run('00000000-0000-4000-8000-0000000009e0', $q$
  select public.create_organization_role_invite(
    '10000000-0000-4000-8000-0000000009e1', 'FARM_WORKER', 'دعوة للمالك', 'role-invite-owner-accepts-0001')
$q$) as r120_owner_token \gset

select r120_exec('00000000-0000-4000-8000-0000000009e0', format($q$
  select public.accept_organization_invite(%L)$q$, :'r120_owner_token'));

select 1/case when (
  select role from public.memberships
  where organization_id = '10000000-0000-4000-8000-0000000009e1'
    and user_id = '00000000-0000-4000-8000-0000000009e0'
) = 'OWNER' then 1 else 0 end as accepting_a_role_invite_never_demotes;

-- The vet and an office member join directly; their invite path is covered by
-- 100_organization_invites.sql. This suite is about what each role may do.
insert into public.memberships(organization_id, user_id, role, status) values
  ('10000000-0000-4000-8000-0000000009e1', '00000000-0000-4000-8000-0000000009f2', 'VET', 'ACTIVE'),
  ('10000000-0000-4000-8000-0000000009e1', '00000000-0000-4000-8000-0000000009f3', 'MEMBER', 'ACTIVE');

-- A farm worker cannot invite anybody, with or without a role.
select 1/case when r120_catch('00000000-0000-4000-8000-0000000009f1', $q$
  select public.create_organization_role_invite(
    '10000000-0000-4000-8000-0000000009e1', 'VET', null, 'role-invite-worker-denied')
$q$) like '%organization owner required%' then 1 else 0 end as worker_cannot_invite_a_user;

select 1/case when r120_catch('00000000-0000-4000-8000-0000000009e0', $q$
  select public.create_organization_role_invite(
    '10000000-0000-4000-8000-0000000009e1', 'OWNER', null, 'role-invite-owner-denied')
$q$) like '%invalid organization role%' then 1 else 0 end as owner_role_is_not_invitable;

-- ---------------------------------------------------------------------------
-- 2. Money and profit are refused to farm roles and stay visible to the office.
-- ---------------------------------------------------------------------------
select 1/case when r120_count('00000000-0000-4000-8000-0000000009e0', $q$
  select count(*) from public.project_cash_accounts
  where organization_id = '10000000-0000-4000-8000-0000000009e1'$q$) = 1
then 1 else 0 end as owner_reads_the_cash_account;

select 1/case when r120_count('00000000-0000-4000-8000-0000000009f3', $q$
  select count(*) from public.project_cash_accounts
  where organization_id = '10000000-0000-4000-8000-0000000009e1'$q$) = 1
then 1 else 0 end as office_member_still_reads_money;

select 1/case when r120_count('00000000-0000-4000-8000-0000000009f1', $q$
  select count(*) from public.project_cash_accounts
  where organization_id = '10000000-0000-4000-8000-0000000009e1'$q$) = 0
then 1 else 0 end as farm_worker_reads_no_cash_account;

select 1/case when r120_count('00000000-0000-4000-8000-0000000009f2', $q$
  select count(*) from public.project_cash_accounts
  where organization_id = '10000000-0000-4000-8000-0000000009e1'$q$) = 0
then 1 else 0 end as vet_reads_no_cash_account;

select 1/case when r120_count('00000000-0000-4000-8000-0000000009f1', $q$
  select count(*) from public.journal_ledger_read
  where organization_id = '10000000-0000-4000-8000-0000000009e1'$q$) = 0
then 1 else 0 end as farm_worker_reads_no_ledger;

select 1/case when r120_count('00000000-0000-4000-8000-0000000009f1', $q$
  select count(*) from public.cost_obligations
  where organization_id = '10000000-0000-4000-8000-0000000009e1'$q$) = 0
then 1 else 0 end as farm_worker_reads_no_cost_obligation;

select 1/case when r120_count('00000000-0000-4000-8000-0000000009f1', $q$
  select count(*) from public.livestock_sales
  where organization_id = '10000000-0000-4000-8000-0000000009e1'$q$) = 0
then 1 else 0 end as farm_worker_reads_no_sales;

select 1/case when r120_count('00000000-0000-4000-8000-0000000009f2', $q$
  select count(*) from public.journal_ledger_read
  where organization_id = '10000000-0000-4000-8000-0000000009e1'$q$) = 0
then 1 else 0 end as vet_reads_no_ledger;

-- Operational records stay readable: the worker must see the herd he works.
select 1/case when r120_count('00000000-0000-4000-8000-0000000009f1', $q$
  select count(*) from public.livestock_cohorts
  where organization_id = '10000000-0000-4000-8000-0000000009e1'$q$) > 0
then 1 else 0 end as farm_worker_reads_the_herd;

-- ---------------------------------------------------------------------------
-- 3. Farm operations: the worker records weight and vaccination.
-- ---------------------------------------------------------------------------
select r120_run('00000000-0000-4000-8000-0000000009f1', format($q$
  select public.record_livestock_weight_event(
    '10000000-0000-4000-8000-0000000009e1', %L, %L, now(),
    'COHORT_TOTAL', 3210.5, 'KG', null, null, null,
    'وزن سجله عامل المزرعة', 'role-weight-worker-0001')
$q$, :'r120_project', :'r120_cohort')) as r120_weight \gset

select 1/case when :'r120_weight' is not null then 1 else 0 end
  as farm_worker_records_weight;

select r120_run('00000000-0000-4000-8000-0000000009f1', format($q$
  select public.record_livestock_health_event(
    '10000000-0000-4000-8000-0000000009e1', %L, %L, null,
    'VACCINATION', null, 'تحصين دوري', %L, 2, 'ML', 'INJECTION', now(),
    'عامل المزرعة', null, 'تحصين سجله العامل', 'role-health-worker-0001')
$q$, :'r120_project', :'r120_cohort', :'r120_vaccine')) as r120_worker_health \gset

select 1/case when :'r120_worker_health' is not null then 1 else 0 end
  as farm_worker_records_vaccination;

-- ---------------------------------------------------------------------------
-- 4. The vet records health, and nothing else.
-- ---------------------------------------------------------------------------
select r120_run('00000000-0000-4000-8000-0000000009f2', format($q$
  select public.record_livestock_health_event(
    '10000000-0000-4000-8000-0000000009e1', %L, %L, null,
    'TREATMENT', 'RESPIRATORY', 'التهاب رئوي', %L, 5, 'ML', 'INJECTION', now(),
    'الطبيب البيطري', null, 'علاج سجله الطبيب', 'role-health-vet-0001')
$q$, :'r120_project', :'r120_cohort', :'r120_medicine')) as r120_vet_health \gset

select 1/case when :'r120_vet_health' is not null then 1 else 0 end
  as vet_records_treatment;

select 1/case when r120_catch('00000000-0000-4000-8000-0000000009f2', format($q$
  select public.record_livestock_weight_event(
    '10000000-0000-4000-8000-0000000009e1', %L, %L, now(),
    'COHORT_TOTAL', 3000, 'KG', null, null, null, null, 'role-weight-vet-denied')
$q$, :'r120_project', :'r120_cohort')) like '%forbidden: livestock operations%'
then 1 else 0 end as vet_cannot_record_weight;

select 1/case when r120_catch('00000000-0000-4000-8000-0000000009f2', format($q$
  select public.create_livestock_site(
    '10000000-0000-4000-8000-0000000009e1', %L, 'حظيرة الطبيب',
    'ROLE-SITE-VET', 'FARM', null, null, 'role-site-vet-denied')
$q$, :'r120_project')) like '%forbidden: livestock operations%'
then 1 else 0 end as vet_cannot_create_site;

-- ---------------------------------------------------------------------------
-- 5. Neither farm role can sell the herd or touch cost.
-- ---------------------------------------------------------------------------
select 1/case when r120_catch('00000000-0000-4000-8000-0000000009f1', format($q$
  select public.sell_livestock_cohort(
    '10000000-0000-4000-8000-0000000009e1', %L, %L, null, 'SALE-WORKER-DENIED',
    current_date, 1, 1000, 10, 'CASH', null, 0, 'محاولة عامل', 'role-sale-worker-denied')
$q$, :'r120_project', :'r120_cohort')) like '%organization owner required%'
then 1 else 0 end as farm_worker_cannot_sell;

select 1/case when r120_catch('00000000-0000-4000-8000-0000000009f2', format($q$
  select public.attribute_livestock_cohort_cost(
    '10000000-0000-4000-8000-0000000009e1', %L, %L, null::uuid, 100, 'FEED',
    'سياسة تكلفة اصطناعية', 'دليل تكلفة اصطناعي', 'role-cost-vet-denied')
$q$, :'r120_project', :'r120_cohort')) like '%organization owner required%'
then 1 else 0 end as vet_cannot_attribute_cost;

-- ---------------------------------------------------------------------------
-- 6. The owner changes a role; the change takes effect and is audited.
-- ---------------------------------------------------------------------------
select r120_exec('00000000-0000-4000-8000-0000000009e0', $q$
  select public.set_organization_member_role(
    '10000000-0000-4000-8000-0000000009e1',
    '00000000-0000-4000-8000-0000000009f1', 'VET')
$q$);

select 1/case when (
  select role from public.memberships
  where organization_id = '10000000-0000-4000-8000-0000000009e1'
    and user_id = '00000000-0000-4000-8000-0000000009f1'
) = 'VET' then 1 else 0 end as owner_changes_member_role;

select 1/case when (
  select count(*) from public.audit_events
  where organization_id = '10000000-0000-4000-8000-0000000009e1'
    and event_type = 'ORGANIZATION_MEMBER_ROLE_CHANGED'
    and entity_id = '00000000-0000-4000-8000-0000000009f1'
    and payload->>'from_role' = 'FARM_WORKER'
    and payload->>'to_role' = 'VET'
) = 1 then 1 else 0 end as role_change_is_audited;

-- Demoted to VET, the same person can no longer record weight.
select 1/case when r120_catch('00000000-0000-4000-8000-0000000009f1', format($q$
  select public.record_livestock_weight_event(
    '10000000-0000-4000-8000-0000000009e1', %L, %L, now(),
    'COHORT_TOTAL', 3100, 'KG', null, null, null, null, 'role-weight-demoted')
$q$, :'r120_project', :'r120_cohort')) like '%forbidden: livestock operations%'
then 1 else 0 end as demoted_member_loses_weight_access;

select 1/case when r120_catch('00000000-0000-4000-8000-0000000009f3', $q$
  select public.set_organization_member_role(
    '10000000-0000-4000-8000-0000000009e1',
    '00000000-0000-4000-8000-0000000009f2', 'MEMBER')
$q$) like '%organization owner required%' then 1 else 0 end
  as office_member_cannot_change_roles;

-- An owner cannot silently demote themselves out of the organization.
select 1/case when r120_catch('00000000-0000-4000-8000-0000000009e0', $q$
  select public.set_organization_member_role(
    '10000000-0000-4000-8000-0000000009e1',
    '00000000-0000-4000-8000-0000000009e0', 'FARM_WORKER')
$q$) like '%cannot change their own role%' then 1 else 0 end
  as owner_cannot_change_own_role;
