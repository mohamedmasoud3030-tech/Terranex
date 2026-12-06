-- DRAFT — the investor split under a working assumption, not an approved policy.
--
-- The owner's recorded inputs so far: investors join per project, never the
-- whole portfolio, and terms may differ per project (BD-003); the split he is
-- considering is pro rata to invested capital. None of that is a recorded
-- decision yet, so this migration deliberately creates NO policy row, NO
-- command, NO allocation run and NO distribution. It adds one read-only view
-- that answers a single question — "if the split were pro rata to contributed
-- capital, what would each investor's share of this project's management
-- result be?" — so the arithmetic can be reviewed before anything is adopted.
--
-- Nothing here can post, allocate or pay: the S5 write tables stay behind their
-- policy gates (20260816062000_pre_owner_policy_safety.sql) and
-- policy_authority stays empty. `policy_availability` is carried through from
-- the result view, which already states INVESTOR_ENTITLEMENT_NOT_ACTIVATED
-- while no approved INVESTOR_ECONOMICS policy exists.

-- The forward-upgrade replay applies this chain to a database where the finance
-- reporting core was never created (a livestock-only install). A draft view
-- over a result view that does not exist is nothing to do, not a failure.
do $draft$
begin
  if to_regclass('public.project_operating_result_read') is null then
    raise notice 'project operating result absent: the draft investor split view is not created';
    return;
  end if;

create view public.project_investor_split_draft_read with (security_invoker=on) as
with contributed as (
  select c.organization_id, c.project_id, c.currency, c.participant_id,
         sum(c.contribution_minor_units)::bigint as contributed_minor_units
    from public.contributions c
   group by c.organization_id, c.project_id, c.currency, c.participant_id
),
project_total as (
  select t.organization_id, t.project_id, t.currency,
         sum(t.contributed_minor_units)::bigint as total_contributed_minor_units
    from contributed t
   group by t.organization_id, t.project_id, t.currency
),
project_result as (
  select r.organization_id, r.project_id, r.currency,
         (r.management_result->>'amount_minor_units')::bigint as operating_result_minor_units,
         r.management_result->'policy_availability' as policy_availability
    from public.project_operating_result_read r
),
ratio as (
  select c.organization_id, c.project_id, c.currency, c.participant_id,
         c.contributed_minor_units,
         t.total_contributed_minor_units,
         pr.operating_result_minor_units,
         pr.policy_availability,
         c.contributed_minor_units::numeric
           / t.total_contributed_minor_units::numeric as share_ratio
    from contributed c
    join project_total t
      on (t.organization_id, t.project_id, t.currency)
       = (c.organization_id, c.project_id, c.currency)
    left join project_result pr
      on (pr.organization_id, pr.project_id, pr.currency)
       = (c.organization_id, c.project_id, c.currency)
   where t.total_contributed_minor_units > 0
)
select
  s.organization_id,
  s.project_id,
  s.participant_id,
  pp.party_id,
  p.legal_name as party_name,
  s.currency,
  s.contributed_minor_units,
  s.total_contributed_minor_units,
  -- Exact proportion, stated in millionths so nothing is lost to a decimal cast.
  round(s.share_ratio * 1000000)::bigint as share_per_million,
  s.operating_result_minor_units,
  case
    when s.operating_result_minor_units is not null
    then round(s.share_ratio * s.operating_result_minor_units::numeric)::bigint
  end as pro_rata_result_minor_units,
  -- Rounded shares cannot always add back to the exact total. The difference is
  -- published instead of being pushed onto one investor by an invented rule.
  s.operating_result_minor_units - sum(
    case
      when s.operating_result_minor_units is not null
      then round(s.share_ratio * s.operating_result_minor_units::numeric)::bigint
    end
  ) over (partition by s.organization_id, s.project_id, s.currency) as rounding_residual_minor_units,
  'CONTRIBUTED_CAPITAL'::text as split_basis,
  'WORKING_ASSUMPTION_NOT_APPROVED'::text as assumption_status,
  s.policy_availability
from ratio s
join public.project_participants pp
  on (pp.organization_id, pp.id) = (s.organization_id, s.participant_id)
join public.parties p
  on (p.organization_id, p.id) = (pp.organization_id, pp.party_id);

comment on view public.project_investor_split_draft_read is
  'DRAFT read model. Pro rata to contributed capital, a working assumption awaiting a recorded owner decision (BD-003/BD-004/BD-006). Read-only: it posts nothing, allocates nothing, pays nothing, and does not activate INVESTOR_ECONOMICS.';

revoke all on public.project_investor_split_draft_read from public, anon;
grant select on public.project_investor_split_draft_read to authenticated;

end $draft$;
