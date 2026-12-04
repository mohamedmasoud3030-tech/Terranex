-- GF-028 — Per-cohort mortality rate basis.
--
-- The owner's rule: mortality is a daily operational fact and its rate must be
-- computed per cohort, never summarised away. This view exposes the numerator
-- and the denominator separately and never stores a derived percentage, so the
-- division stays visible in the UI and nothing can drift from the events.
--
--   numerator   = quantity events of type MORTALITY
--   denominator = opening headcount + births + split_in + merge_in
--                 (every animal that ever entered the cohort)
--
-- rate_status blocks the division instead of inventing a number when the data
-- cannot support one:
--   OK                      basis > 0 and mortality <= basis
--   NO_BASIS                basis = 0 and no mortality recorded
--   BASIS_MISSING           mortality recorded but nothing ever entered
--   BASIS_BELOW_MORTALITY   mortality exceeds the basis (quantity events drift)
--
-- BASIS_MISSING and BASIS_BELOW_MORTALITY are defensive: the mortality command
-- refuses a quantity above the Cohort's current headcount and every commanded
-- Cohort opens with a positive count, so neither state should be reachable.
-- The view reports it rather than dividing, because a silent 0% would be a
-- claim the events do not support.
create view public.livestock_cohort_mortality_rate_read
with (security_invoker=on) as
select
  r.cohort_id,
  r.organization_id,
  r.project_id,
  r.cohort_reference,
  r.opening_headcount,
  r.births,
  r.split_in,
  r.merge_in,
  r.mortality as mortality_quantity,
  (r.opening_headcount + r.births + r.split_in + r.merge_in)::bigint as quantity_basis,
  case
    when (r.opening_headcount + r.births + r.split_in + r.merge_in) = 0 and r.mortality = 0 then 'NO_BASIS'
    when (r.opening_headcount + r.births + r.split_in + r.merge_in) = 0 then 'BASIS_MISSING'
    when r.mortality > (r.opening_headcount + r.births + r.split_in + r.merge_in) then 'BASIS_BELOW_MORTALITY'
    else 'OK'
  end as rate_status
from public.livestock_cohort_quantity_rollforward r;

comment on view public.livestock_cohort_mortality_rate_read is
  'GF-028: mortality numerator and cohort quantity basis per cohort. The rate itself is computed by the caller so the arithmetic stays visible.';

revoke all on public.livestock_cohort_mortality_rate_read from public, anon;
grant select on public.livestock_cohort_mortality_rate_read to authenticated;
