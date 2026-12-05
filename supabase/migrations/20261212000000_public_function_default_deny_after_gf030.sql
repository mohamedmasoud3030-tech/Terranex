-- Default-deny again, for functions created after 20261208040000.
--
-- 20261208040000_public_function_default_deny closed the surface that existed
-- when it ran. PostgreSQL still grants EXECUTE on every new function to
-- PUBLIC, and PUBLIC includes anon, so the GF-030 batch-money functions were
-- reachable by anon again. supabase/checks/anon_surface.sql caught exactly
-- that on the consolidation branch.
--
-- Same shape as the first pass: capture the member surface, revoke PUBLIC and
-- anon everywhere, take authenticated off the trigger guards, then restore
-- authenticated on the captured surface. Additive only; no logic changes.

do $$
declare
  r record;
  v_member_surface regprocedure[];
begin
  select coalesce(array_agg(p.oid::regprocedure), '{}')
    into v_member_surface
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prokind = 'f'
     and p.prorettype <> 'trigger'::regtype
     and has_function_privilege('authenticated', p.oid, 'EXECUTE');

  for r in
    select p.oid::regprocedure as signature,
           (p.prorettype = 'trigger'::regtype) as is_trigger
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f'
  loop
    if r.is_trigger then
      execute format('revoke all on function %s from public, anon, authenticated', r.signature);
    else
      execute format('revoke all on function %s from public, anon', r.signature);
    end if;
  end loop;

  for r in select unnest(v_member_surface) as signature loop
    execute format('grant execute on function %s to authenticated', r.signature);
  end loop;

  -- These two are not part of the member surface: every caller is a SECURITY
  -- DEFINER command, and no view, policy, index or constraint references them.
  revoke all on function public.local_date_at(timestamptz, text) from authenticated;
  revoke all on function public.f5_policy_requires_evidence(uuid, text, bigint, text) from authenticated;
end $$;

