-- Member read paths must not depend on a function authenticated cannot run.
--
-- Fails if a public function that authenticated cannot execute is referenced by
-- a view, policy, default, constraint or index, or called (transitively) by an
-- invoker function that members can run. Also reads each member-facing view as
-- authenticated, so "permission denied for function" shows up here and not in
-- production. Runs on a freshly migrated database, next to anon_surface.sql.

do $$
declare
  v_bad text;
begin
  with recursive fn as (
    select p.oid, p.proname, p.prosecdef, p.prosrc, (p.prorettype = 'trigger'::regtype) trg,
           has_function_privilege('authenticated', p.oid, 'execute') auth
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
  ), seed as (
    select f.oid, 'referenced by a view, policy, default, constraint or index' why
      from fn f where not f.auth and not f.trg and exists (
        select 1 from pg_depend d where d.refobjid = f.oid and (
          (d.classid = 'pg_rewrite'::regclass and exists (
             select 1 from pg_rewrite r join pg_class c on c.oid = r.ev_class
              where r.oid = d.objid and c.relkind in ('v','m')))
          or d.classid in ('pg_policy'::regclass,'pg_attrdef'::regclass,
                           'pg_constraint'::regclass,'pg_index'::regclass)))
    union
    select c.oid, 'called by member-callable invoker function ' || f.proname
      from fn c join fn f on f.oid <> c.oid and not f.prosecdef and not f.trg and f.auth
                         and f.prosrc ~ ('\m' || c.proname || '\s*\(')
     where not c.auth and not c.trg
  ), clo(oid, why) as (
    select * from seed
    union
    select c.oid, 'called by needed invoker function ' || f.proname
      from clo join fn f on f.oid = clo.oid and not f.prosecdef
      join fn c on c.oid <> f.oid and not c.auth and not c.trg
               and f.prosrc ~ ('\m' || c.proname || '\s*\(')
  )
  select string_agg(distinct oid::regprocedure::text || ' (' || why || ')', '; ')
    into v_bad from clo;
  if v_bad is not null then
    raise exception 'authenticated cannot execute functions that member read paths depend on: %', v_bad;
  end if;
end $$;

do $$
declare
  r record;
begin
  set local role authenticated;
  for r in
    select c.relname from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
       and c.relname like '%\_read' and c.reloptions @> array['security_invoker=on']
  loop
    begin
      execute format('select 1 from public.%I limit 1', r.relname);
    exception when insufficient_privilege then
      if sqlerrm like 'permission denied for function%' then
        raise exception 'member read of % fails: %', r.relname, sqlerrm;
      end if;
    end;
  end loop;
end $$;
