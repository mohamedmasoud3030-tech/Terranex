-- Anon surface gate.
--
-- Nothing in the exposed public schema may be reachable by anon, and no
-- trigger guard may be executable by members either. This is the regression
-- gate for 20261208040000_public_function_default_deny.sql: any migration that
-- creates a table, view, sequence or function without closing it to anon makes
-- this file fail.
--
-- Run by scripts/db-test.sh immediately after the migration replay and before
-- the SQL test fixtures, because those fixtures create their own helper
-- functions in public. Keep it out of supabase/tests/*.sql: the forward-upgrade
-- scripts replay that glob against partially migrated databases.

do $$
declare r record;
begin
  for r in
    select c.oid::regclass::text as ident
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r','p','v','m','f')
       and (has_table_privilege('anon', c.oid, 'SELECT')
         or has_table_privilege('anon', c.oid, 'INSERT')
         or has_table_privilege('anon', c.oid, 'UPDATE')
         or has_table_privilege('anon', c.oid, 'DELETE')
         or has_table_privilege('anon', c.oid, 'TRUNCATE'))
  loop
    raise exception 'anon can reach relation % — close it in a migration', r.ident;
  end loop;

  for r in
    select c.oid::regclass::text as ident
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind = 'S'
       and (has_sequence_privilege('anon', c.oid, 'USAGE')
         or has_sequence_privilege('anon', c.oid, 'SELECT')
         or has_sequence_privilege('anon', c.oid, 'UPDATE'))
  loop
    raise exception 'anon can reach sequence % — close it in a migration', r.ident;
  end loop;

  for r in
    select p.oid::regprocedure::text as ident
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
       and (has_function_privilege('anon', p.oid, 'EXECUTE')
         or has_function_privilege('public', p.oid, 'EXECUTE'))
  loop
    raise exception 'anon or PUBLIC can execute % — revoke it in a migration', r.ident;
  end loop;

  for r in
    select p.oid::regprocedure::text as ident
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
       and p.prorettype = 'trigger'::regtype
       and has_function_privilege('authenticated', p.oid, 'EXECUTE')
  loop
    raise exception 'trigger guard % is executable by authenticated — triggers need no EXECUTE at run time', r.ident;
  end loop;

  if not exists (
    select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
       and p.prorettype <> 'trigger'::regtype
       and has_function_privilege('authenticated', p.oid, 'EXECUTE')
  ) then
    raise exception 'authenticated lost the whole function surface — the revoke went too far';
  end if;
end $$;

select 'anon surface gate PASS' as result;
