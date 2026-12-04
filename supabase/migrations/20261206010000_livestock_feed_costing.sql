-- ===========================================================================
-- Livestock feed costing.
--
-- A feed issue is a physical fact (kilograms issued to a Cohort). Until now it
-- carried no value, so a Cohort's feed cost could only be produced by a manual
-- FEED cost attribution that had no relationship to what was actually fed.
--
-- This migration makes the issue the cost event:
--   * the issue carries a unit price and a currency;
--   * the issue is valued (quantity x unit price) and attributed to its Cohort
--     as a FEED cost attribution, in the same transaction, under its own
--     idempotency key;
--   * the currency must equal the project reporting currency, and the posted
--     source line must be in that currency too - otherwise the issue is
--     rejected instead of being summed into a total it does not belong to;
--   * an existing manual FEED attribution on the same source line and Cohort
--     is linked instead of duplicated, and a different amount is a conflict the
--     operator must resolve rather than a silent second cost.
--
-- The attribution stays a memo allocation of an authoritative posted cost: the
-- source line is a posted COST_OBLIGATION expense line, its ceiling still
-- applies through gf024_guard_cost_attribution_insert, and this migration never
-- posts money.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Cost columns on the feed issue. Legacy issues stay valid and uncosted.
-- ---------------------------------------------------------------------------
alter table public.livestock_feed_issues
  add column unit_price_minor_units bigint,
  add column currency text,
  add column source_journal_line_id uuid,
  add column cost_attribution_id uuid,
  add constraint livestock_feed_issue_unit_price_positive
    check (unit_price_minor_units is null or unit_price_minor_units > 0),
  add constraint livestock_feed_issue_currency_shape
    check (currency is null or currency ~ '^[A-Z]{3}$'),
  add constraint livestock_feed_issue_cost_shape check (
    (unit_price_minor_units is null and currency is null and source_journal_line_id is null)
    or (unit_price_minor_units is not null and currency is not null
        and source_journal_line_id is not null)
  ),
  add constraint livestock_feed_issue_source_line_fk
    foreign key (source_journal_line_id, organization_id)
    references public.journal_lines(id, organization_id) on delete restrict,
  add constraint livestock_feed_issue_attribution_fk
    foreign key (cost_attribution_id, organization_id)
    references public.livestock_cohort_cost_attributions(id, organization_id) on delete restrict,
  add constraint livestock_feed_issue_attribution_unique unique (cost_attribution_id);

comment on column public.livestock_feed_issues.unit_price_minor_units is
  'Price per issue unit in minor units, in the project reporting currency.';
comment on column public.livestock_feed_issues.cost_attribution_id is
  'The FEED cost attribution this issue produced or was linked to. One attribution serves one issue.';

-- ---------------------------------------------------------------------------
-- 2. Project-currency authority for every cost attribution, manual or derived.
--
-- The previous body took the currency from the source journal line only, so an
-- attribution in another currency would be summed into a project-currency total.
-- ---------------------------------------------------------------------------
create or replace function public.attribute_livestock_cohort_cost(
  p_organization_id uuid,
  p_project_id uuid,
  p_cohort_id uuid,
  p_source_journal_line_id uuid,
  p_amount_minor_units bigint,
  p_cost_category text,
  p_policy_reference text,
  p_evidence_reference text,
  p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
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
end $$;

-- ---------------------------------------------------------------------------
-- 3. The feed issue command carries the cost and attributes it atomically.
-- ---------------------------------------------------------------------------
drop function public.record_livestock_feed_issue(
  uuid,uuid,uuid,uuid,numeric,text,timestamptz,date,date,text,text,text,text
);

create function public.record_livestock_feed_issue(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid,
  p_feed_item_id uuid, p_quantity numeric, p_unit text, p_effective_at timestamptz,
  p_feeding_period_start date, p_feeding_period_end date,
  p_issued_by_name text, p_evidence_reference text, p_notes text,
  p_idempotency_key text,
  p_unit_price_minor_units bigint default null,
  p_currency text default null,
  p_source_journal_line_id uuid default null
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid:=auth.uid();
  v_hash text;
  v_row record;
  v_id uuid:=gen_random_uuid();
  v_unit text:=upper(trim(coalesce(p_unit,'')));
  v_currency text:=upper(trim(coalesce(p_currency,'')));
  v_project_currency text;
  v_line_currency text;
  v_amount bigint;
  v_attribution uuid;
  v_linked record;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(p_idempotency_key);
  v_hash:=public.gf020_hash(p_project_id::text||'|'||p_cohort_id::text||'|'||p_feed_item_id::text||'|'||coalesce(p_quantity::text,'')||'|'||v_unit||'|'||coalesce(p_effective_at::text,'')||'|'||coalesce(p_feeding_period_start::text,'')||'|'||coalesce(p_feeding_period_end::text,'')||'|'||trim(coalesce(p_issued_by_name,''))||'|'||coalesce(trim(p_evidence_reference),'')||'|'||coalesce(trim(p_notes),'')||'|'||coalesce(p_unit_price_minor_units::text,'')||'|'||v_currency||'|'||coalesce(p_source_journal_line_id::text,''));
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':gf023-feed-issue:'||trim(p_idempotency_key),0));
  select * into v_row from public.livestock_feed_issues where organization_id=p_organization_id and idempotency_key=trim(p_idempotency_key);
  if found then if v_row.request_hash<>v_hash then raise exception 'idempotency key payload mismatch'; end if; return v_row.id; end if;
  perform public.gf020_require_project(p_organization_id,p_project_id);
  if p_quantity is null or p_quantity<=0 then raise exception 'invalid livestock feed quantity'; end if;
  if char_length(trim(coalesce(p_issued_by_name,''))) not between 2 and 160 then raise exception 'invalid livestock feed issue actor'; end if;

  if (p_unit_price_minor_units is null) <> (p_source_journal_line_id is null) then
    raise exception 'feed issue costing requires a unit price and a posted cost source together';
  end if;

  if p_unit_price_minor_units is not null then
    if p_unit_price_minor_units <= 0 then raise exception 'feed issue unit price must be positive'; end if;
    if char_length(v_currency) <> 3 then raise exception 'feed issue currency is required for a costed issue'; end if;
    select p.reporting_currency into v_project_currency
      from public.investment_projects p
     where p.id = p_project_id and p.organization_id = p_organization_id;
    if v_project_currency is null then raise exception 'livestock project not found'; end if;
    if v_currency <> v_project_currency then
      raise exception 'feed issue currency % does not match project currency %',
        v_currency, v_project_currency;
    end if;
    select jl.currency into v_line_currency
      from public.journal_lines jl
     where jl.id = p_source_journal_line_id and jl.organization_id = p_organization_id;
    if v_line_currency is null then raise exception 'posted feed cost source not found'; end if;
    if v_line_currency <> v_project_currency then
      raise exception 'posted feed cost source currency % does not match project currency %',
        v_line_currency, v_project_currency;
    end if;
    if not public.s2_is_owner(p_organization_id) then
      raise exception 'feed issue costing requires an organization owner';
    end if;

    v_amount := round(p_quantity * p_unit_price_minor_units)::bigint;
    if v_amount <= 0 then raise exception 'feed issue cost must be positive'; end if;

    -- One feed cost, one attribution. A manual FEED attribution already on the
    -- same source line for this Cohort is linked when it carries the same
    -- amount; a different amount is a conflict the operator resolves (reverse
    -- it, or record the issue at the amount already attributed).
    select a.* into v_linked
      from public.livestock_cohort_cost_attributions a
     where a.organization_id = p_organization_id
       and a.project_id = p_project_id
       and a.cohort_id = p_cohort_id
       and a.source_journal_line_id = p_source_journal_line_id
       and a.cost_category = 'FEED'
       and a.reversal_of_attribution_id is null
       and not exists (select 1 from public.livestock_cohort_cost_attributions r
                        where r.reversal_of_attribution_id = a.id)
       and not exists (select 1 from public.livestock_feed_issues fi
                        where fi.cost_attribution_id = a.id)
     order by a.recorded_at, a.id
     limit 1;
    if found then
      if v_linked.attributed_amount_minor_units <> v_amount then
        raise exception 'a manual FEED cost attribution of % % already covers this batch on that source line; reverse it or record the issue at that amount',
          v_linked.attributed_amount_minor_units, v_linked.currency;
      end if;
      v_attribution := v_linked.id;
    else
      v_attribution := public.attribute_livestock_cohort_cost(
        p_organization_id, p_project_id, p_cohort_id, p_source_journal_line_id,
        v_amount, 'FEED', 'FEED_ISSUE_VALUATION', 'FEED-ISSUE:'||v_id::text,
        'gf028-feed-'||substring(public.gf020_hash(p_organization_id::text||'|'||trim(p_idempotency_key)) from 1 for 48)
      );
    end if;
  end if;

  insert into public.livestock_feed_issues(
    id,organization_id,project_id,cohort_id,feed_item_id,quantity,unit,effective_at,
    feeding_period_start,feeding_period_end,issued_by_name,evidence_reference,notes,
    recorded_by,idempotency_key,request_hash,
    unit_price_minor_units,currency,source_journal_line_id,cost_attribution_id
  )
  values(
    v_id,p_organization_id,p_project_id,p_cohort_id,p_feed_item_id,p_quantity,v_unit,p_effective_at,
    p_feeding_period_start,p_feeding_period_end,trim(p_issued_by_name),nullif(trim(p_evidence_reference),''),nullif(trim(p_notes),''),
    v_actor,trim(p_idempotency_key),v_hash,
    p_unit_price_minor_units,nullif(v_currency,''),p_source_journal_line_id,v_attribution
  );

  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,payload)
  values(p_organization_id,v_actor,'LIVESTOCK_FEED_ISSUE_RECORDED','livestock_feed_issue',v_id,
    jsonb_build_object('project_id',p_project_id,'cohort_id',p_cohort_id,'feed_item_id',p_feed_item_id,
      'quantity',p_quantity,'unit',v_unit,
      'unit_price_minor_units',p_unit_price_minor_units,
      'currency',nullif(v_currency,''),
      'cost_attribution_id',v_attribution,
      'attributed_amount_minor_units',v_amount,
      'monetary_effect','NONE'));
  return v_id;
end $$;

revoke all on function public.record_livestock_feed_issue(
  uuid,uuid,uuid,uuid,numeric,text,timestamptz,date,date,text,text,text,text,bigint,text,uuid
) from public,anon;
grant execute on function public.record_livestock_feed_issue(
  uuid,uuid,uuid,uuid,numeric,text,timestamptz,date,date,text,text,text,text,bigint,text,uuid
) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Read models: valued issues and cost per kg of gain.
-- ---------------------------------------------------------------------------
create or replace view public.livestock_feed_issues_read with (security_invoker=on) as
select i.id,i.organization_id,i.project_id,i.cohort_id,c.cohort_reference,
       i.feed_item_id,f.item_reference,f.name as feed_item_name,f.feed_category,
       i.quantity::text as quantity,i.unit,i.effective_at,
       i.feeding_period_start,i.feeding_period_end,i.issued_by_name,
       i.evidence_reference,i.notes,i.recorded_by,i.recorded_at,
       i.unit_price_minor_units,
       case when i.unit_price_minor_units is null then null
            else (i.quantity * i.unit_price_minor_units)::bigint end
         as issued_value_minor_units,
       i.currency,i.source_journal_line_id,i.cost_attribution_id,
       case when i.cost_attribution_id is null then null
            else exists(
              select 1 from public.livestock_cohort_cost_attributions a
              where a.id = i.cost_attribution_id
                and a.reversal_of_attribution_id is null
                and not exists (select 1 from public.livestock_cohort_cost_attributions r
                                where r.reversal_of_attribution_id = a.id)
            ) end as cost_attribution_active
from public.livestock_feed_issues i
join public.livestock_cohorts c
  on (c.id,c.organization_id,c.project_id)=(i.cohort_id,i.organization_id,i.project_id)
join public.livestock_feed_items f
  on (f.id,f.organization_id,f.project_id)=(i.feed_item_id,i.organization_id,i.project_id);

-- Cost per kg of gain reuses the FCR window: the same two evidenced cohort
-- weights and the same population and unit conditions decide whether a ratio is
-- allowed at all. The numerator is the valued feed issued inside that window, so
-- numerator and denominator describe the same period. Anything else returns a
-- reason code and NULL, never a fabricated number.
create view public.livestock_feed_cost_metrics with (security_invoker=on) as
with base as (
  select m.*, p.reporting_currency
  from public.livestock_feed_conversion_metrics m
  join public.investment_projects p
    on p.id = m.project_id and p.organization_id = m.organization_id
), window_issues as (
  select b.cohort_id,
         coalesce(sum(i.quantity * i.unit_price_minor_units), 0)::bigint as feed_cost_minor_units,
         count(*) filter (where i.unit_price_minor_units is null) as unvalued_issue_count,
         count(*) filter (where i.unit_price_minor_units is not null
                            and i.currency <> b.reporting_currency) as mismatched_currency_count,
         count(*) filter (where i.cost_attribution_id is not null and not exists (
           select 1 from public.livestock_cohort_cost_attributions a
           where a.id = i.cost_attribution_id
             and a.reversal_of_attribution_id is null
             and not exists (select 1 from public.livestock_cohort_cost_attributions r
                             where r.reversal_of_attribution_id = a.id)
         )) as reversed_cost_count
  from base b
  join public.livestock_feed_issues i
    on i.cohort_id = b.cohort_id
   and i.effective_at > b.previous_weight_at
   and i.effective_at <= b.latest_weight_at
  where b.previous_weight_at is not null
  group by b.cohort_id, b.reporting_currency
), classified as (
  select b.*,
    coalesce(w.feed_cost_minor_units, 0) as feed_cost_minor_units,
    coalesce(w.unvalued_issue_count, 0) as unvalued_issue_count,
    coalesce(w.mismatched_currency_count, 0) as mismatched_currency_count,
    coalesce(w.reversed_cost_count, 0) as reversed_cost_count,
    case
      when b.metric_status <> 'AVAILABLE' then b.metric_status
      when coalesce(w.mismatched_currency_count, 0) > 0 then 'CURRENCY_MISMATCH'
      when coalesce(w.unvalued_issue_count, 0) > 0 then 'INCOMPLETE_FEED_VALUATION'
      when coalesce(w.reversed_cost_count, 0) > 0 then 'FEED_COST_REVERSED'
      when coalesce(w.feed_cost_minor_units, 0) = 0 then 'NO_FEED_COST'
      else 'AVAILABLE'
    end as cost_status
  from base b
  left join window_issues w on w.cohort_id = b.cohort_id
)
select cohort_id,organization_id,project_id,cohort_reference,
       reporting_currency as currency,
       previous_weight_at,latest_weight_at,
       case when cost_status='AVAILABLE' then feed_quantity_kg else null end feed_quantity_kg,
       case when cost_status='AVAILABLE' then weight_gain_kg else null end weight_gain_kg,
       case when cost_status='AVAILABLE' then feed_cost_minor_units else null end feed_cost_minor_units,
       case when cost_status='AVAILABLE'
            then round(feed_cost_minor_units::numeric / (weight_gain_kg::numeric))::bigint
            else null end cost_per_kg_gain_minor_units,
       unvalued_issue_count,mismatched_currency_count,reversed_cost_count,
       cost_status
from classified;

comment on view public.livestock_feed_cost_metrics is
  'Feed cost per kg of gain over the same evidenced window as FCR. NULL plus cost_status is authoritative whenever the evidence is insufficient.';

-- ---------------------------------------------------------------------------
-- 5. Least-privilege grants for the new read model.
-- ---------------------------------------------------------------------------
revoke all on public.livestock_feed_cost_metrics from public,anon;
grant select on public.livestock_feed_cost_metrics to authenticated;
