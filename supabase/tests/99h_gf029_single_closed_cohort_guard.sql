-- One close guard on the Cohort cost table, and it is the one that takes the lock.
--
-- 20261208040000 and 20261209030000 both added a BEFORE INSERT trigger refusing
-- a cost after the closeout. Only the locking one can order the insert against
-- close_livestock_cohort, so the unlocked duplicate was removed. This asserts the
-- shape that removal is supposed to leave behind; the behaviour itself (a cost
-- after the close is refused) is proven under a real race in
-- 99f_gf029_money_stock_concurrency.sh.

do $$
declare
  v_guards text[];
  v_src text;
begin
  if to_regclass('public.livestock_cohort_cost_attributions') is null then
    raise notice 'livestock cost table absent: nothing to check';
    return;
  end if;

  select array_agg(t.tgname order by t.tgname) into v_guards
  from pg_trigger t
  where t.tgrelid = 'public.livestock_cohort_cost_attributions'::regclass
    and not t.tgisinternal
    and (t.tgname like '%close_guard%' or t.tgname like '%closed_guard%');

  if v_guards is distinct from array['livestock_cohort_cost_attributions_after_close_guard'] then
    raise exception 'expected exactly the locking close guard on livestock_cohort_cost_attributions, found %',
      coalesce(v_guards::text, 'none');
  end if;

  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname = 'gf029_guard_closed_cohort_cost') then
    raise exception 'the duplicate close guard function is still in public';
  end if;

  -- The surviving guard must still be the one that takes the Cohort row lock.
  select pg_get_functiondef(p.oid) into v_src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'gf029_reject_cost_after_close';
  if v_src is null or v_src !~* 'for\s+share' then
    raise exception 'the surviving close guard no longer takes the Cohort row lock';
  end if;
end $$;
