-- Livestock one-step sale from the Cohort screen.
--
-- Additive wrapper only. It composes the existing, already-tested commands in
-- one transaction and adds no table and no accounting rule:
--   1. record_livestock_weight_event  (measured weight of the animals sold)
--   2. create_livestock_sale          (draft bound to the buyer party)
--   3. approve_livestock_sale
--   4. recognize_livestock_sale       (SALE_OUT + receivable on the buyer party
--                                      against livestock sale revenue)
--   5. collect_livestock_sale_receivable when cash is received now
-- Credit sales stop after step 4 and stay as an open receivable on the party.
-- Every step keeps its own owner check, period lock, quantity guard, currency
-- guard and idempotency. A failure in any step rolls the whole sale back.

create or replace function public.sell_livestock_cohort(
  p_organization_id uuid,
  p_project_id uuid,
  p_cohort_id uuid,
  p_buyer_party_id uuid,
  p_sale_reference text,
  p_sale_date date,
  p_quantity integer,
  p_unit_price_minor_units bigint,
  p_total_weight_kg numeric,
  p_payment_mode text,
  p_cash_account_id uuid,
  p_collected_minor_units bigint,
  p_evidence_reference text,
  p_idempotency_key text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_mode text := upper(trim(coalesce(p_payment_mode, '')));
  v_currency text;
  v_total bigint;
  v_collect bigint;
  v_sale_id uuid;
  v_recognition_id uuid;
  v_effective_at timestamptz;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if char_length(v_key) not between 8 and 100 then raise exception 'invalid idempotency key'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'sale quantity must be positive'; end if;
  if p_unit_price_minor_units is null or p_unit_price_minor_units <= 0 then
    raise exception 'sale unit price must be positive';
  end if;
  if p_total_weight_kg is null or p_total_weight_kg <= 0 then
    raise exception 'sale weight is required';
  end if;
  if p_sale_date is null then raise exception 'sale date required'; end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then
    raise exception 'sale evidence required';
  end if;
  if v_mode not in ('CASH','CREDIT','PARTIAL') then raise exception 'invalid sale payment mode'; end if;

  select reporting_currency into v_currency from public.investment_projects
  where id = p_project_id and organization_id = p_organization_id and sector = 'LIVESTOCK';
  if v_currency is null then raise exception 'livestock project not found'; end if;

  v_total := p_quantity::bigint * p_unit_price_minor_units;
  v_collect := case v_mode
    when 'CASH' then v_total
    when 'CREDIT' then 0
    else coalesce(p_collected_minor_units, 0)
  end;
  if v_mode = 'PARTIAL' and (v_collect <= 0 or v_collect >= v_total) then
    raise exception 'partial collection must be between zero and the sale total';
  end if;
  if v_collect > 0 and p_cash_account_id is null then
    raise exception 'collection cash account required';
  end if;

  v_effective_at := p_sale_date::timestamp without time zone at time zone 'UTC';

  -- Weight of the animals being sold, measured at the sale instant.
  perform public.record_livestock_weight_event(
    p_organization_id, p_project_id, p_cohort_id, v_effective_at,
    'INDIVIDUAL_MEASURED', p_total_weight_kg, 'KG', p_quantity, null,
    trim(p_evidence_reference), 'وزن الرؤوس المباعة وقت البيع',
    'sell-' || v_key || '-w'
  );

  v_sale_id := public.create_livestock_sale(
    p_organization_id, p_project_id, p_buyer_party_id, trim(p_sale_reference), null,
    p_sale_date, v_currency, null, trim(p_evidence_reference),
    array[p_cohort_id], array[p_quantity], array[p_unit_price_minor_units],
    'sell-' || v_key || '-s'
  );
  perform public.approve_livestock_sale(p_organization_id, v_sale_id, 'sell-' || v_key || '-a');
  v_recognition_id := public.recognize_livestock_sale(
    p_organization_id, v_sale_id, p_sale_date, trim(p_evidence_reference), 'sell-' || v_key || '-r'
  );
  if v_collect > 0 then
    perform public.collect_livestock_sale_receivable(
      p_organization_id, v_recognition_id, p_cash_account_id, v_collect, p_sale_date,
      trim(p_evidence_reference), 'sell-' || v_key || '-c'
    );
  end if;
  return v_sale_id;
end $$;

revoke all on function public.sell_livestock_cohort(
  uuid,uuid,uuid,uuid,text,date,integer,bigint,numeric,text,uuid,bigint,text,text
) from public, anon;
grant execute on function public.sell_livestock_cohort(
  uuid,uuid,uuid,uuid,text,date,integer,bigint,numeric,text,uuid,bigint,text,text
) to authenticated;
