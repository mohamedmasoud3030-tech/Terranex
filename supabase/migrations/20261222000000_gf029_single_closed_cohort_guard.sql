-- GF-029: one close guard on the cost table, not two.
--
-- Two migrations put a BEFORE INSERT trigger on public.livestock_cohort_cost_attributions
-- that refuses a cost once the Cohort has a closeout:
--
--   20261208040000  livestock_cohort_cost_attributions_after_close_guard
--                   takes a SHARE lock on the Cohort row first, so the insert
--                   is ordered against close_livestock_cohort (which holds FOR
--                   UPDATE on the same row), then checks the closeout.
--   20261209030000  livestock_cohort_cost_attributions_closed_guard
--                   checks the same closeout, on the same table, at the same
--                   timing, with no lock.
--
-- Both fire on every insert. The unlocked one can only repeat a decision the
-- locking guard has already made: any row it would refuse, the locking guard
-- refuses first (triggers on one table fire in name order, and "after_close"
-- sorts before "closed"). It never refuses a row the locking guard allows, and
-- it never orders anything against the close. So it is removed, and the guard
-- that actually closes the race stays.
--
-- The behaviour is unchanged: a cost attributed after the closeout is still
-- refused with a message naming the close. supabase/tests/99f_gf029_money_stock_concurrency.sh
-- proves it under a real race, and 99h_gf029_single_closed_cohort_guard.sql
-- asserts that exactly one close guard remains and that it is the locking one.

drop trigger if exists livestock_cohort_cost_attributions_closed_guard
  on public.livestock_cohort_cost_attributions;

drop function if exists public.gf029_guard_closed_cohort_cost();
