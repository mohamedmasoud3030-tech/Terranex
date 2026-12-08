-- The company's share of the profit is part of the deal the participants are
-- told: 20% of the profit after settlement for running the cycle, and the rest
-- split in proportion to what each participant paid. The close function already
-- serves fixed-percentage partners first and shares the remainder pro-rata, so
-- the company only needs to exist as a partner on the batch.
--
-- This adds it automatically when a batch is created, instead of asking the
-- owner to remember to type it. The name comes from the organization unless one
-- is given, so a single-company workspace gets its own name.
create function public.ensure_livestock_company_partner(
  p_organization_id uuid, p_project_id uuid, p_cohort_id uuid,
  p_company_name text, p_share_bps integer
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_name text := nullif(trim(coalesce(p_company_name, '')), '');
  v_party uuid;
  v_partner uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if p_share_bps is null or p_share_bps < 1 or p_share_bps > 10000 then
    raise exception 'livestock company share must be between 1 and 10000 basis points';
  end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);

  if v_name is null then
    select o.name into v_name from public.organizations o where o.id = p_organization_id;
  end if;
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 160 then
    raise exception 'livestock company name must be between 2 and 160 characters';
  end if;

  select p.id into v_party
  from public.parties p
  where p.organization_id = p_organization_id and lower(trim(p.legal_name)) = lower(v_name)
  limit 1;
  if v_party is null then
    insert into public.parties(organization_id, legal_name, party_type)
    values (p_organization_id, v_name, 'ORGANIZATION')
    returning id into v_party;
  end if;

  select bp.id into v_partner
  from public.livestock_batch_partners bp
  where bp.organization_id = p_organization_id
    and bp.cohort_id = p_cohort_id
    and bp.party_id = v_party
  limit 1;
  if v_partner is not null then
    return v_partner;
  end if;

  v_partner := public.add_livestock_batch_partner(
    p_organization_id, p_project_id, p_cohort_id, v_party,
    'OPERATOR', 'FIXED_PROFIT', p_share_bps, current_date,
    'company-share-' || p_cohort_id::text
  );

  return v_partner;
end $$;

revoke all on function
  public.ensure_livestock_company_partner(uuid,uuid,uuid,text,integer)
from public, anon, authenticated;
grant execute on function
  public.ensure_livestock_company_partner(uuid,uuid,uuid,text,integer)
to authenticated;

comment on function public.ensure_livestock_company_partner(uuid,uuid,uuid,text,integer) is
  'GF-030: the company partner that takes its share of profit first, added automatically to a batch so closing it splits company share and participants without hand entry.';
