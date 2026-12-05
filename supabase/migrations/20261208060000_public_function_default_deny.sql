-- Default-deny for functions in the exposed public schema.
--
-- PostgreSQL grants EXECUTE on every new function to PUBLIC, and PUBLIC
-- includes anon. That default is how 140 trigger guards in public stayed
-- reachable by anon long after their tables were closed to it. Trigger
-- functions are checked for EXECUTE when the trigger is created, not when it
-- fires, so no role needs EXECUTE on them at run time.
--
-- What this migration does:
--   1. Captures the member-facing function surface first: every non-trigger
--      function authenticated can execute today. This keeps the result
--      identical on plain PostgreSQL (CI) and on Supabase, whose default
--      privileges grant authenticated directly.
--   2. Revokes PUBLIC and anon on every function in public, and additionally
--      revokes authenticated on every trigger guard.
--   3. Restores EXECUTE to authenticated on exactly the captured surface.
--
-- Of the non-trigger functions that were reachable by anon, one stays open to
-- members: fx_convert_exact feeds three member-facing read models, which run
-- with the caller's privileges. The other two close for members as well:
-- f5_policy_requires_evidence and local_date_at are only ever called from
-- SECURITY DEFINER commands (verified against pg_proc.prosrc), so no member
-- path needs EXECUTE on them.
--
-- Additive only: no table, view, policy, data or business logic changes.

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

