-- GF-029: a closed livestock cohort cannot take a new cost attribution.
--
-- close_livestock_cohort freezes a cohort's profitability at closed_at, but
-- nothing stopped attribute_livestock_cohort_cost from adding a cost to that
-- same cohort afterwards: the insert guard checked the source authority and the
-- ceiling, never the closeout. The cohort's reported result then changed after
-- it had been signed off as closed.
--
-- This guard refuses any attribution once a closeout exists for the cohort. The
-- refusal names the close so an operator knows why. A correction after the
-- close is a reversal or an adjustment, never a new cost entry. Nothing else
-- changes: the existing source-authority, ceiling and append-only guards stay
-- as they are, and no row, column or table is touched.

create function public.gf029_guard_closed_cohort_cost() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  if exists (
    select 1 from public.livestock_cohort_closeouts c
    where c.organization_id = new.organization_id
      and c.cohort_id = new.cohort_id
  ) then
    raise exception 'cohort is closed; a cost cannot be attributed after the closeout';
  end if;
  return new;
end $$;

drop trigger if exists livestock_cohort_cost_attributions_closed_guard
  on public.livestock_cohort_cost_attributions;
create trigger livestock_cohort_cost_attributions_closed_guard
before insert on public.livestock_cohort_cost_attributions
for each row execute function public.gf029_guard_closed_cohort_cost();

CREATE OR REPLACE FUNCTION public.attribute_livestock_cohort_cost(p_organization_id uuid, p_project_id uuid, p_cohort_id uuid, p_source_journal_line_id uuid, p_amount_minor_units bigint, p_cost_category text, p_policy_reference text, p_evidence_reference text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
  v_hash text;
  v_existing public.livestock_cohort_cost_attributions%rowtype;
  v_currency text;
  v_project_currency text;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then
    raise exception 'invalid idempotency key';
  end if;
  if p_amount_minor_units is null or p_amount_minor_units <= 0 then
    raise exception 'attributed cost amount must be positive';
  end if;
  if p_cost_category not in ('ACQUISITION','FEED','HEALTH','LABOR','FACILITIES','TRANSPORT','OTHER') then
    raise exception 'invalid livestock cost category';
  end if;
  if p_policy_reference is null or char_length(trim(p_policy_reference)) not between 3 and 200 then
    raise exception 'cost attribution policy reference is required';
  end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then
    raise exception 'cost attribution evidence is required';
  end if;

  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_cohort_id::text || '|' ||
    p_source_journal_line_id::text || '|' || p_amount_minor_units::text || '|' ||
    p_cost_category || '|' || trim(p_policy_reference) || '|' || trim(p_evidence_reference)
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf024-cost:' || trim(p_idempotency_key), 0
  ));
  select * into v_existing from public.livestock_cohort_cost_attributions
  where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_existing.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;

  if not exists (select 1 from public.investment_projects p
                 where p.id = p_project_id and p.organization_id = p_organization_id
                   and p.sector = 'LIVESTOCK') then
    raise exception 'livestock project not found';
  end if;
  if not exists (select 1 from public.livestock_cohorts c
                 where c.id = p_cohort_id and c.organization_id = p_organization_id
                   and c.project_id = p_project_id) then
    raise exception 'livestock cohort not found in project';
  end if;
  -- Serialize with close_livestock_cohort, which holds this same row lock: once
  -- it commits, the insert below runs on a fresh snapshot and sees the closeout.
  perform 1 from public.livestock_cohorts c
  where c.id = p_cohort_id and c.organization_id = p_organization_id
    and c.project_id = p_project_id for update;
  select jl.currency into v_currency from public.journal_lines jl
  where jl.id = p_source_journal_line_id and jl.organization_id = p_organization_id;
  if v_currency is null then raise exception 'authoritative posted cost source not found'; end if;

  -- A Cohort total is reported in one currency. Refuse a source line in any
  -- other currency instead of summing incomparable amounts.
  select p.reporting_currency into v_project_currency
  from public.investment_projects p
  where p.id = p_project_id and p.organization_id = p_organization_id;
  if v_project_currency is null then raise exception 'livestock project not found'; end if;
  if v_currency <> v_project_currency then
    raise exception 'cost source currency % does not match project currency %',
      v_currency, v_project_currency;
  end if;

  insert into public.livestock_cohort_cost_attributions(
    organization_id, project_id, cohort_id, source_journal_line_id,
    attributed_amount_minor_units, currency, cost_category, policy_reference,
    evidence_reference, recorded_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, p_cohort_id, p_source_journal_line_id,
    p_amount_minor_units, v_currency, p_cost_category, trim(p_policy_reference),
    trim(p_evidence_reference), v_actor, trim(p_idempotency_key), v_hash
  ) returning id into v_id;

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_COHORT_COST_ATTRIBUTED',
    'livestock_cohort_cost_attribution', v_id,
    jsonb_build_object('project_id', p_project_id, 'cohort_id', p_cohort_id,
      'source_journal_line_id', p_source_journal_line_id,
      'attributed_amount_minor_units', p_amount_minor_units, 'currency', v_currency,
      'cost_category', p_cost_category, 'monetary_effect', 'NONE'));
  return v_id;
end $function$;
