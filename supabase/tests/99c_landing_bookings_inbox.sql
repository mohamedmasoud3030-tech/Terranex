-- Landing bookings inbox: pending landing requests are readable by an active
-- member of the livestock organization through list_landing_bookings, and by
-- nobody else. The app path is read-only.

create or replace function lb_text(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('role', 'authenticated', false);
  execute p_sql into v; reset role; return v;
end $$;
create or replace function lb_catch(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('role', 'authenticated', false);
  begin execute p_sql; exception when others then v := sqlerrm; reset role; return v; end;
  reset role; return 'NO_EXCEPTION';
end $$;

-- Grants: authenticated only, never anon.
select 1/case when not has_function_privilege('anon', 'public.list_landing_bookings(uuid,uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.list_landing_bookings(uuid,uuid)', 'execute')
then 1 else 0 end as lb_grants_authenticated_only;

select id as lb_project from public.investment_projects
  where internal_reference = 'GF020-LS-A' \gset

-- Two pending requests and one already handled, written the way the landing
-- writer role writes them (direct insert, no app path involved).
delete from public.landing_bookings
  where phone in ('01001234567', '01223456789', '01119876543');
insert into public.landing_bookings (name, phone, portion, delivery_date, note, status) values
  ('الحاج سالم', '01001234567', 'ربع', date '2026-12-20', 'عايز التسليم من المزرعة', 'pending'),
  ('أم كريم', '01223456789', 'نصف', date '2026-12-18', null, 'pending'),
  ('عم رمضان', '01119876543', 'كامل', date '2026-12-10', 'اتلغى بالتليفون', 'handled');

-- An active member sees only the two pending rows, nearest delivery first.
select 1/case when lb_text('00000000-0000-4000-8000-000000000001', format($q$
  select count(*)::text from public.list_landing_bookings(
    '10000000-0000-4000-8000-000000000001', %L)$q$, :'lb_project')) = '2'
then 1 else 0 end as lb_member_sees_pending_only;

select 1/case when lb_text('00000000-0000-4000-8000-000000000001', format($q$
  select string_agg(name || '|' || portion || '|' || delivery_date::text, '>' order by delivery_date)
  from public.list_landing_bookings('10000000-0000-4000-8000-000000000001', %L)$q$, :'lb_project'))
  = 'أم كريم|نصف|2026-12-18>الحاج سالم|ربع|2026-12-20'
then 1 else 0 end as lb_rows_ordered_with_fields;

-- Phone and note come through for the member to call the customer back.
select 1/case when lb_text('00000000-0000-4000-8000-000000000001', format($q$
  select phone || '|' || coalesce(note, '') from public.list_landing_bookings(
    '10000000-0000-4000-8000-000000000001', %L) order by delivery_date desc limit 1$q$, :'lb_project'))
  = '01001234567|عايز التسليم من المزرعة'
then 1 else 0 end as lb_phone_and_note_visible;

-- A non-member is refused, and an anonymous caller is refused.
select 1/case when lb_catch('00000000-0000-4000-8000-00000000abcd', format($q$
  select count(*) from public.list_landing_bookings(
    '10000000-0000-4000-8000-000000000001', %L)$q$, :'lb_project')) like '%forbidden%'
then 1 else 0 end as lb_non_member_forbidden;

select 1/case when lb_catch(null, format($q$
  select count(*) from public.list_landing_bookings(
    '10000000-0000-4000-8000-000000000001', %L)$q$, :'lb_project')) like '%authentication required%'
then 1 else 0 end as lb_anonymous_rejected;

-- A project outside the organization (or outside livestock) is refused.
select 1/case when lb_catch('00000000-0000-4000-8000-000000000001',
  $$select count(*) from public.list_landing_bookings(
    '10000000-0000-4000-8000-000000000001', '99999999-9999-4999-8999-999999999999')$$)
  like '%livestock project not found%'
then 1 else 0 end as lb_foreign_project_rejected;

drop function lb_text(uuid, text);
drop function lb_catch(uuid, text);
