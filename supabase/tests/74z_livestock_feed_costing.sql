-- Livestock feed costing.
--
-- Proves that a feed issue carries kilograms, a price per kilogram and a
-- currency; that it becomes a FEED cost attribution on its Cohort in the same
-- transaction; that a currency other than the project currency is refused
-- instead of being summed; that the posted source ceiling still holds; that an
-- existing manual FEED attribution is linked rather than duplicated, and that a
-- different amount is a conflict; and that cost per kg of gain is NULL with a
-- reason whenever the evidence is insufficient.
--
-- Runs after 71_gf023/71_gf024, whose GF-020 fixtures (project GF020-LS-A,
-- herd HERD-A, site SITE-A, owner user ...0001) it reuses.

select id as fc_project from public.investment_projects where internal_reference='GF020-LS-A' \gset
select id as fc_herd from public.livestock_herds
 where internal_reference='HERD-A' and project_id=:'fc_project' \gset
select id as fc_site from public.livestock_sites
 where internal_reference='SITE-A' and project_id=:'fc_project' \gset

select 1/case when (
  select reporting_currency = 'EGP' from public.investment_projects where id = :'fc_project'
) then 1 else 0 end as feed_cost_project_currency_is_egp;

-- ---------------------------------------------------------------------------
-- 1. Fixture: supplier, an ACTIVE Cohort, one feed item, posted cost lines.
-- ---------------------------------------------------------------------------
select gf24_run('00000000-0000-4000-8000-000000000001',
  $$select public.create_party('10000000-0000-4000-8000-000000000001','مورد علف FC','ORGANIZATION')$$)
  as fc_supplier \gset
select gf24_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L,
    'دفعة تكلفة العلف', 'PURCHASED', date '2026-09-01', 40, 'MIXED', null,
    null, null, null, null, null, 'fc-cohort-main'
  )$q$, :'fc_project', :'fc_herd', :'fc_site')) fc_cohort \gset
select gf24_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.transition_livestock_cohort(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'PLANNED', 'ACTIVE',
    'تفعيل دفعة تكلفة العلف', null, 'fc-activate-main'
  )$q$, :'fc_project', :'fc_cohort')) fc_cohort_active \gset
select gf24_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_livestock_feed_item(
    '10000000-0000-4000-8000-000000000001', %L, 'FC-FEED','علف تكلفة','CONCENTRATE','KG',null,'fc-feed-item'
  )$q$, :'fc_project')) fc_feed_item \gset

select gf24_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_cost_obligation(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'علف مرحّل FC', 200000, 'EGP',
    current_date, 'EXPENSE', 'fc-cost-obligation-egp'
  )$q$, :'fc_project', :'fc_supplier')) fc_obligation_egp \gset
select gf24_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.authorize_cost_obligation('10000000-0000-4000-8000-000000000001',%L,'fc-cost-authorize-egp')$q$,
  :'fc_obligation_egp')) fc_batch_egp \gset
select id as fc_line_egp from public.journal_lines
 where batch_id=:'fc_batch_egp' and debit_minor_units=200000 limit 1 \gset

select (select count(*) from public.journal_batches) fc_batches_before,
       (select count(*) from public.journal_lines) fc_lines_before \gset

-- ---------------------------------------------------------------------------
-- 2. A costed issue values itself and attributes FEED in the same command.
-- ---------------------------------------------------------------------------
select gf24_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_weight_event(
    '10000000-0000-4000-8000-000000000001',%L,%L,current_date::timestamptz-interval '3 days',
    'COHORT_TOTAL',1000,'KG',null,null,'ميزان بداية FC','إذن وزن FC','fc-weight-start')
$q$, :'fc_project', :'fc_cohort')) fc_weight_start \gset

select gf24_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_feed_issue(
    '10000000-0000-4000-8000-000000000001',%L,%L,%L,100,'KG',
    current_date::timestamptz-interval '2 days',null,null,
    'عامل التغذية','إذن صرف FC',null,'fc-feed-issue-costed',
    1500,'EGP',%L
  )$q$, :'fc_project', :'fc_cohort', :'fc_feed_item', :'fc_line_egp')) fc_issue_costed \gset

select 1/case when (
  select unit_price_minor_units = 1500 and currency = 'EGP'
     and issued_value_minor_units = 150000
     and source_journal_line_id = :'fc_line_egp'
     and cost_attribution_id is not null
     and cost_attribution_active
  from public.livestock_feed_issues_read where id = :'fc_issue_costed'
) then 1 else 0 end as feed_issue_carries_value_and_attribution;

select 1/case when (
  select count(*) = 1 and bool_and(
    a.attributed_amount_minor_units = 150000 and a.currency = 'EGP'
    and a.cost_category = 'FEED'
    and a.policy_reference = 'FEED_ISSUE_VALUATION'
    and a.source_journal_line_id = :'fc_line_egp'
    and a.cohort_id = :'fc_cohort'
  )
  from public.livestock_cohort_cost_attributions a
  where a.cohort_id = :'fc_cohort'
) then 1 else 0 end as feed_issue_writes_one_feed_attribution;

select 1/case when (
  select fi.cost_attribution_id = a.id and a.recorded_by = '00000000-0000-4000-8000-000000000001'
  from public.livestock_feed_issues fi
  join public.livestock_cohort_cost_attributions a on a.id = fi.cost_attribution_id
  where fi.id = :'fc_issue_costed'
) then 1 else 0 end as feed_issue_links_its_own_attribution;

-- The attribution is memo: an issue posts no journal batch and no line.
select 1/case when (
  (select count(*) from public.journal_batches) = :'fc_batches_before'
  and (select count(*) from public.journal_lines) = :'fc_lines_before'
) then 1 else 0 end as feed_issue_posts_no_money;

-- Replay under the same key returns the same issue and never a second cost.
select 1/case when gf24_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_feed_issue(
    '10000000-0000-4000-8000-000000000001',%L,%L,%L,100,'KG',
    current_date::timestamptz-interval '2 days',null,null,
    'عامل التغذية','إذن صرف FC',null,'fc-feed-issue-costed',
    1500,'EGP',%L
  )$q$, :'fc_project', :'fc_cohort', :'fc_feed_item', :'fc_line_egp')) = :'fc_issue_costed'
then 1 else 0 end as feed_issue_costed_replay_is_idempotent;

select 1/case when (
  select count(*) = 1 from public.livestock_cohort_cost_attributions
  where cohort_id = :'fc_cohort'
) then 1 else 0 end as replay_creates_no_second_attribution;

-- ---------------------------------------------------------------------------
-- 3. Cost per kg of gain from the same evidenced window as FCR.
-- ---------------------------------------------------------------------------
select gf24_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_weight_event(
    '10000000-0000-4000-8000-000000000001',%L,%L,current_date::timestamptz,
    'COHORT_TOTAL',1050,'KG',null,null,'ميزان نهاية FC','إذن وزن FC','fc-weight-end')
$q$, :'fc_project', :'fc_cohort')) fc_weight_end \gset

select 1/case when (
  select cost_status = 'AVAILABLE'
     and feed_cost_minor_units = 150000
     and weight_gain_kg = '50.000'
     and feed_quantity_kg = '100.000'
     and cost_per_kg_gain_minor_units = 3000
     and currency = 'EGP'
  from public.livestock_feed_cost_metrics where cohort_id = :'fc_cohort'
) then 1 else 0 end as cost_per_kg_gain_available;

select 1/case when (
  select count(*) > 0 and bool_and(cost_status is not null)
  from public.livestock_feed_cost_metrics where project_id = :'fc_project'
) then 1 else 0 end as every_cohort_has_a_cost_status;

select 1/case when (
  select count(*) = 0 from public.livestock_feed_cost_metrics
  where cost_status <> 'AVAILABLE' and cost_per_kg_gain_minor_units is not null
) then 1 else 0 end as no_ratio_without_complete_evidence;

-- ---------------------------------------------------------------------------
-- 4. Currency authority: neither the issue nor a manual attribution may leave
--    the project currency.
-- ---------------------------------------------------------------------------
select 1/case when gf24_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_feed_issue(
    '10000000-0000-4000-8000-000000000001',%L,%L,%L,10,'KG',
    current_date::timestamptz,null,null,'عامل التغذية',null,null,'fc-feed-issue-usd',
    1000,'USD',%L
  )$q$, :'fc_project', :'fc_cohort', :'fc_feed_item', :'fc_line_egp')) like '%does not match project currency%'
then 1 else 0 end as feed_issue_foreign_currency_rejected;

-- A foreign-currency source line cannot even exist: the finance core refuses a
-- cost obligation in a currency other than the project's. The attribution guard
-- in this migration is defence in depth behind that rule.
select 1/case when gf24_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.create_cost_obligation(
    '10000000-0000-4000-8000-000000000001', %L, %L, 'علف بعملة أخرى FC', 100000, 'USD',
    current_date, 'EXPENSE', 'fc-cost-obligation-usd'
  )$q$, :'fc_project', :'fc_supplier')) like '%currency must match project currency%'
then 1 else 0 end as finance_core_already_refuses_a_foreign_cost_line;

select 1/case when (
  select count(*) = 1 from public.livestock_cohort_cost_attributions
  where cohort_id = :'fc_cohort'
) then 1 else 0 end as rejected_paths_wrote_nothing;

-- ---------------------------------------------------------------------------
-- 5. Costing shape and source ceiling.
-- ---------------------------------------------------------------------------
select 1/case when gf24_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_feed_issue(
    '10000000-0000-4000-8000-000000000001',%L,%L,%L,10,'KG',
    current_date::timestamptz,null,null,'عامل التغذية',null,null,'fc-feed-issue-price-only',
    1000,'EGP',null
  )$q$, :'fc_project', :'fc_cohort', :'fc_feed_item')) like '%requires a unit price and a posted cost source together%'
then 1 else 0 end as partial_costing_rejected;

select 1/case when gf24_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_feed_issue(
    '10000000-0000-4000-8000-000000000001',%L,%L,%L,100,'KG',
    current_date::timestamptz,null,null,'عامل التغذية',null,null,'fc-feed-issue-over-ceiling',
    1000,'EGP',%L
  )$q$, :'fc_project', :'fc_cohort', :'fc_feed_item', :'fc_line_egp')) like '%exceeds authoritative source amount%'
then 1 else 0 end as attribution_ceiling_still_holds;

select 1/case when (
  select count(*) = 1 from public.livestock_feed_issues where cohort_id = :'fc_cohort'
) then 1 else 0 end as ceiling_rejection_rolled_back_the_issue;

-- ---------------------------------------------------------------------------
-- 6. Duplicate prevention: a manual FEED attribution on the same source line is
--    linked, and a different amount is refused instead of stacked.
-- ---------------------------------------------------------------------------
select gf24_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.attribute_livestock_cohort_cost(
    '10000000-0000-4000-8000-000000000001', %L, %L, %L, 40000,
    'FEED', 'تحميل يدوي FC', 'مذكرة يدوية FC', 'fc-manual-attribution'
  )$q$, :'fc_project', :'fc_cohort', :'fc_line_egp')) fc_manual \gset

select 1/case when gf24_catch('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_feed_issue(
    '10000000-0000-4000-8000-000000000001',%L,%L,%L,30,'KG',
    current_date::timestamptz-interval '1 day',null,null,
    'عامل التغذية',null,null,'fc-feed-issue-conflict',
    2000,'EGP',%L
  )$q$, :'fc_project', :'fc_cohort', :'fc_feed_item', :'fc_line_egp')) like '%already covers this batch%'
then 1 else 0 end as conflicting_manual_amount_refused;

select gf24_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_feed_issue(
    '10000000-0000-4000-8000-000000000001',%L,%L,%L,20,'KG',
    current_date::timestamptz-interval '1 day',null,null,
    'عامل التغذية','إذن صرف FC',null,'fc-feed-issue-linked',
    2000,'EGP',%L
  )$q$, :'fc_project', :'fc_cohort', :'fc_feed_item', :'fc_line_egp')) fc_issue_linked \gset

select 1/case when (
  select cost_attribution_id = :'fc_manual' from public.livestock_feed_issues
  where id = :'fc_issue_linked'
) then 1 else 0 end as manual_attribution_linked_not_duplicated;

select 1/case when (
  select count(*) = 2 from public.livestock_cohort_cost_attributions
  where cohort_id = :'fc_cohort'
) then 1 else 0 end as neither_path_added_a_third_attribution;

-- ---------------------------------------------------------------------------
-- 7. Insufficient evidence returns a reason, never a number.
-- ---------------------------------------------------------------------------
select gf24_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.record_livestock_feed_issue(
    '10000000-0000-4000-8000-000000000001',%L,%L,%L,5,'KG',
    current_date::timestamptz-interval '6 hours',null,null,
    'عامل التغذية','إذن صرف بلا سعر',null,'fc-feed-issue-unvalued'
  )$q$, :'fc_project', :'fc_cohort', :'fc_feed_item')) fc_issue_unvalued \gset

select 1/case when (
  select cost_status = 'INCOMPLETE_FEED_VALUATION'
     and cost_per_kg_gain_minor_units is null
     and unvalued_issue_count = 1
  from public.livestock_feed_cost_metrics where cohort_id = :'fc_cohort'
) then 1 else 0 end as unvalued_issue_blocks_the_ratio_with_a_reason;

-- A Cohort whose window holds only unpriced feed reports a reason, not zero.
select 1/case when (
  select bool_and(cost_status is not null and cost_per_kg_gain_minor_units is null)
  from public.livestock_feed_cost_metrics
  where project_id = :'fc_project' and cohort_id <> :'fc_cohort'
) then 1 else 0 end as cohorts_without_valued_feed_report_a_reason;

-- ---------------------------------------------------------------------------
-- 8. Append-only backstop: the cost columns cannot be rewritten after the fact.
-- ---------------------------------------------------------------------------
select 1/case when gf24_owner_catch(format(
  $q$update public.livestock_feed_issues set unit_price_minor_units = 1 where id = %L$q$,
  :'fc_issue_costed')) like '%append-only%'
then 1 else 0 end as feed_issue_cost_columns_are_append_only;
