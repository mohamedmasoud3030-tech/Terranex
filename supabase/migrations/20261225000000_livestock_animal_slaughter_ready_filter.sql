-- The owner asked for a "جاهز للذبح" (ready to slaughter) quick filter on the
-- animal register: a head that reached its target weight, is not inside a
-- medicine withdrawal window and is still in the farm. That fact already lives
-- on livestock_head_readiness_read (GF-030). This migration carries it onto the
-- animal search read model and counts it in the summary, so the filter is one
-- indexed predicate in the database like every other filter on the screen.

do $ready$
begin
  if to_regclass('public.livestock_animal_register_read') is null
     or to_regclass('public.livestock_animal_search_read') is null
     or to_regclass('public.livestock_head_readiness_read') is null then
    raise notice 'livestock animal register or head readiness absent: the ready-to-slaughter filter is not applied';
    return;
  end if;

  -- readiness is appended last so the view keeps every column it already had.
  create or replace view public.livestock_animal_search_read with (security_invoker=on) as
  select r.animal_id, r.organization_id, r.project_id, r.cohort_id, r.cohort_reference, r.species,
         r.owner_number, r.identifier_normalized, r.sex, r.entry_date, r.entry_weight_kg, r.status,
         r.exit_on, r.slaughter_event_id,
         w.withdrawal_ends_at,
         (w.animal_id is not null) as under_treatment,
         hr.readiness
  from public.livestock_animal_register_read r
  left join public.livestock_under_treatment_read w
    on (w.organization_id, w.project_id, w.animal_id) = (r.organization_id, r.project_id, r.animal_id)
  left join public.livestock_head_readiness_read hr
    on (hr.organization_id, hr.project_id, hr.animal_id) = (r.organization_id, r.project_id, r.animal_id);

  create or replace view public.livestock_animal_summary_read with (security_invoker=on) as
  select r.organization_id, r.project_id,
         count(*)::integer as total_count,
         count(*) filter (where r.status = 'ACTIVE')::integer as active_count,
         count(*) filter (where r.status = 'SLAUGHTERED')::integer as slaughtered_count,
         count(*) filter (where r.status = 'SOLD')::integer as sold_count,
         count(*) filter (where r.status = 'DEAD')::integer as dead_count,
         count(*) filter (where hr.readiness = 'READY')::integer as ready_count
  from public.livestock_animal_register_read r
  left join public.livestock_head_readiness_read hr
    on (hr.organization_id, hr.project_id, hr.animal_id) = (r.organization_id, r.project_id, r.animal_id)
  group by r.organization_id, r.project_id;

  revoke all on public.livestock_animal_search_read from public, anon;
  revoke all on public.livestock_animal_summary_read from public, anon;
  grant select on public.livestock_animal_search_read to authenticated;
  grant select on public.livestock_animal_summary_read to authenticated;
end
$ready$;
