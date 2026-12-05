-- GF-029: a closed Cohort takes no cost entry afterwards.
--
-- close_livestock_cohort records the closeout that later reporting treats as
-- the batch's closing snapshot. Nothing used to stop a cost attribution from
-- landing after that snapshot, so a close could commit while an attribution was
-- still in flight and the batch would keep a cost that its closeout never saw.
--
-- The guard is a row lock, not a flag: an attribution takes a SHARE lock on the
-- Cohort row before it checks for a closeout, and the close already takes FOR
-- UPDATE on the same row. Whichever command wins the row decides the order, so
-- a cost either belongs to the snapshot or is refused outright.

create function public.gf029_reject_cost_after_close() returns trigger
language plpgsql
set search_path=pg_catalog,public as $$
begin
  perform 1 from public.livestock_cohorts c where c.id = new.cohort_id for share;
  if exists (
    select 1 from public.livestock_cohort_closeouts o
     where o.organization_id = new.organization_id
       and o.cohort_id = new.cohort_id
  ) then
    raise exception 'livestock cohort % is closed; no cost can be attributed after the close', new.cohort_id;
  end if;
  return new;
end $$;

create trigger livestock_cohort_cost_attributions_after_close_guard
  before insert on public.livestock_cohort_cost_attributions
  for each row execute function public.gf029_reject_cost_after_close();

comment on function public.gf029_reject_cost_after_close() is
  'Refuses a Cohort cost attribution once the Cohort has a closeout; the Cohort row lock orders it against close_livestock_cohort.';
