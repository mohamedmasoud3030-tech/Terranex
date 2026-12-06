-- Correction to 20261208040000_public_function_default_deny.sql.
--
-- That migration closed functions to members on the strength of a source scan
-- of SECURITY DEFINER callers. It did not look at what runs with the caller's
-- own privileges: security_invoker read models and invoker functions. A
-- function they call needs EXECUTE for authenticated, or the read fails with
-- "permission denied for function".
--
-- Found by walking pg_depend (views, policies, defaults, constraints, indexes)
-- and pg_proc.prosrc (invoker functions, transitively) for every public
-- function authenticated cannot execute:
--   agriculture_current_cycle_state     read by crop_cycles_read,
--                                       crop_cycle_results_read and
--                                       crop_cycle_integrity_issues_read
--   agriculture_current_cycle_history_tip_id   called by the one above
-- Also restored, because 20261208040000 removed them and this migration cannot
-- prove from the repository that no member-facing path reaches them:
--   local_date_at, f5_policy_requires_evidence
--
-- Idempotent and safe to re-run: each grant is skipped if the function is not
-- present, and granting an existing privilege is a no-op. Nothing is revoked.

do $$
declare
  v_sig text;
  v_oid regprocedure;
begin
  foreach v_sig in array array[
    'public.agriculture_current_cycle_history_tip_id(uuid)',
    'public.agriculture_current_cycle_state(uuid)',
    'public.local_date_at(timestamptz, text)',
    'public.f5_policy_requires_evidence(uuid, text, bigint, text)'
  ] loop
    v_oid := to_regprocedure(v_sig);
    if v_oid is not null then
      execute format('grant execute on function %s to authenticated', v_oid);
    end if;
  end loop;
end $$;
