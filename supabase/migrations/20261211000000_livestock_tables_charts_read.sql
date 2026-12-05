-- Tables and charts read models for the farm screens.
-- Additive, read-only views. Every total and every chart point is summed or
-- averaged here, in the database; the page only renders the rows it gets.
-- Nothing here writes, and no existing view is changed.

create view public.livestock_animal_totals_read with (security_invoker=on) as
select organization_id, project_id,
  count(*)::integer as total_animals,
  (count(*) filter (where status = 'ACTIVE'))::integer as active_animals,
  (count(*) filter (where status = 'SOLD'))::integer as sold_animals,
  (count(*) filter (where status = 'SLAUGHTERED'))::integer as slaughtered_animals,
  (count(*) filter (where status = 'DEAD'))::integer as dead_animals
from public.livestock_animal_register_read
group by organization_id, project_id;

create view public.livestock_booking_totals_read with (security_invoker=on) as
select organization_id, project_id, currency,
  (count(*) filter (where status <> 'CANCELED'))::integer as booking_count,
  coalesce(sum(deposit_minor_units) filter (where status <> 'CANCELED'), 0)::text as deposit_minor_units,
  coalesce(sum(total_minor_units) filter (where status = 'DELIVERED'), 0)::text as delivered_total_minor_units,
  coalesce(sum(remaining_minor_units) filter (where status = 'DELIVERED'), 0)::text as delivered_remaining_minor_units
from public.livestock_slaughter_bookings
group by organization_id, project_id, currency;

create view public.livestock_partner_totals_read with (security_invoker=on) as
select organization_id, project_id, currency,
  count(*)::integer as partner_count,
  coalesce(sum(paid_in_minor_units::bigint), 0)::text as paid_in_minor_units,
  coalesce(sum(drawn_minor_units::bigint), 0)::text as drawn_minor_units,
  coalesce(sum(share_minor_units::bigint), 0)::text as share_minor_units
from public.livestock_batch_partners_read
group by organization_id, project_id, currency;

create view public.livestock_expense_by_category_read with (security_invoker=on) as
select organization_id, project_id, currency, cost_category,
  sum(amount_minor_units)::text as amount_minor_units,
  sum(attribution_count)::integer as entry_count
from public.livestock_batch_expenses_read
group by organization_id, project_id, currency, cost_category;

create view public.livestock_expense_totals_read with (security_invoker=on) as
select organization_id, project_id, currency,
  sum(amount_minor_units)::text as total_minor_units,
  sum(attribution_count)::integer as entry_count
from public.livestock_batch_expenses_read
group by organization_id, project_id, currency;

-- Average weight of one head at each weighing. A sampled average is already
-- per head; a measured total is divided by the heads that were measured.
-- A whole-cohort total carries no head count on the weighing, and an estimate
-- is not a measurement, so both are left out rather than guessed.
create view public.livestock_head_weight_series_read with (security_invoker=on) as
select organization_id, project_id, cohort_id, cohort_reference, effective_at,
  case when method = 'SAMPLED_AVERAGE' then round(weight_value::numeric, 1)
       else round(weight_value::numeric / measured_animal_count, 1) end::text as head_weight_kg
from public.livestock_weight_events_read
where weight_unit = 'KG'
  and ((method = 'SAMPLED_AVERAGE')
    or (method = 'INDIVIDUAL_MEASURED' and coalesce(measured_animal_count, 0) > 0));

-- Cost of one head against the average price a head actually sold for.
create view public.livestock_head_cost_vs_price_read with (security_invoker=on) as
with cost as (
  select cohort_id, organization_id, project_id, currency,
    max(head_cost_minor_units) as head_cost_minor_units
  from public.livestock_animal_cost_read
  where head_cost_minor_units is not null
  group by cohort_id, organization_id, project_id, currency
)
select c.organization_id, c.project_id, c.cohort_id, r.cohort_reference, c.currency,
  c.head_cost_minor_units::text as head_cost_minor_units,
  r.realized_average_selling_price_minor_units::text as sale_price_minor_units
from cost c
join public.livestock_cohort_results_read r
  on r.cohort_id = c.cohort_id and r.currency = c.currency
where r.realized_average_selling_price_minor_units is not null;

revoke all on
  public.livestock_animal_totals_read, public.livestock_booking_totals_read,
  public.livestock_partner_totals_read, public.livestock_expense_by_category_read,
  public.livestock_expense_totals_read, public.livestock_head_weight_series_read,
  public.livestock_head_cost_vs_price_read
from public, anon;
grant select on
  public.livestock_animal_totals_read, public.livestock_booking_totals_read,
  public.livestock_partner_totals_read, public.livestock_expense_by_category_read,
  public.livestock_expense_totals_read, public.livestock_head_weight_series_read,
  public.livestock_head_cost_vs_price_read
to authenticated;
