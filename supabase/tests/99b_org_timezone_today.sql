-- Org-local "today": Cairo boundaries and default timezone.

select 1/case when public.local_date_at(timestamptz '2026-12-04 21:59:00+00', 'Africa/Cairo') = date '2026-12-04'
then 1 else 0 end as tz_cairo_2359_is_same_day;
select 1/case when public.local_date_at(timestamptz '2026-12-04 22:30:00+00', 'Africa/Cairo') = date '2026-12-05'
then 1 else 0 end as tz_cairo_0030_is_next_day;
select 1/case when public.local_date_at(timestamptz '2026-12-04 22:30:00+00', 'UTC') = date '2026-12-04'
then 1 else 0 end as tz_utc_unchanged;
select 1/case when public.local_date_at(timestamptz '2026-12-04 22:30:00+00', 'America/New_York') = date '2026-12-04'
then 1 else 0 end as tz_other_zone_works;

select 1/case when (
  select column_default like '%Africa/Cairo%' and is_nullable = 'NO'
  from information_schema.columns
  where table_schema = 'public' and table_name = 'organizations' and column_name = 'timezone'
) then 1 else 0 end as tz_default_is_cairo;

select 1/case when public.org_today('10000000-0000-4000-8000-000000000001')
  = public.local_date_at(now(), 'Africa/Cairo')
then 1 else 0 end as tz_org_today_uses_default;

select 1/case when public.org_today('10000000-0000-4000-8000-000000000001') >= current_date
then 1 else 0 end as tz_org_today_never_behind_utc;

select 1/case when not has_function_privilege('anon', 'public.org_today(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.org_today(uuid)', 'execute')
then 1 else 0 end as tz_org_today_grants;
