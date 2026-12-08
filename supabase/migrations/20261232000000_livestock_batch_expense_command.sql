-- «سجّل مصروف على الدفعة» — one command for the pilot's quick entry.
--
-- Why one command: the money screens read livestock_batch_expenses_read, which
-- only counts a cost that has BOTH a posted journal line and a cohort
-- attribution (see record_livestock_head_cost, which writes neither and so
-- never moves the money numbers). Recording an expense therefore has to do the
-- journal entry, the attribution and the audit record together, or the number
-- the owner typed disappears from the screens he checks.
--
-- The shape follows post_manual_adjustment: validate everything first, insert
-- the batch, insert both lines in ONE statement so the statement-level balance
-- guard sees them together, then the audit event. The whole body runs in one
-- transaction, so a refusal anywhere leaves nothing behind.
--
-- The cash leg is direct: this is money the owner paid out of the project's
-- cash box, so the credit is BANK_CASH on that box. pay_cost_obligation is
-- disabled in this codebase (payments go through payment proposals), and the
-- obligation path would put the expense behind a budget ceiling the pilot does
-- not have. A direct cash expense is what the sheet means, so it is what this
-- command posts.

alter table public.journal_batches drop constraint if exists journal_batches_source_type_check;
alter table public.journal_batches add constraint journal_batches_source_type_check check (source_type in (
  'CONTRIBUTION_CASH_ATTRIBUTION','COST_OBLIGATION','PAYMENT','REVERSAL',
  'PROPERTY_SALE_RECOGNITION','PROPERTY_SALE_COLLECTION',
  'S5_ALLOCATION','S5_DISTRIBUTION_APPROVAL','S5_DISTRIBUTION_PAYMENT',
  'S7_OPENING_IMPORT','AGRICULTURE_SALE_RECOGNITION','AGRICULTURE_SALE_COLLECTION',
  'LIVESTOCK_SALE_RECOGNITION','LIVESTOCK_SALE_COLLECTION',
  'SUPPLIER_CREDIT_NOTE','UNAPPLIED_PAYMENT','PAYMENT_ALLOCATION','SUPPLIER_ADVANCE_APPLICATION',
  'PROPERTY_RENTAL_RECOGNITION','PROPERTY_RENTAL_COLLECTION',
  'MANUAL_ADJUSTMENT','CUSTOMER_INVOICE_ISSUE','CUSTOMER_INVOICE_COLLECTION',
  'LIVESTOCK_BATCH_PARTNER_FUNDING','LIVESTOCK_BATCH_PARTNER_WITHDRAWAL',
  'LIVESTOCK_BOOKING_REVENUE',
  'LIVESTOCK_BATCH_EXPENSE'
));

-- The cohort cost guard only trusted a COST_OBLIGATION batch. A batch expense
-- the owner paid from the cash box is the same kind of fact: a posted debit on
-- PROJECT_EXPENSE, nothing on the credit side, in the batch currency, not
-- reversed. The guard rules stay as they were.
-- The livestock tables are not present in every replay pass, so the guard is
-- only replaced where it exists.
do $guard$
begin
  if to_regclass('public.livestock_cohort_cost_attributions') is null then
    raise notice 'livestock cost attributions absent: the guard is not replaced';
    return;
  end if;
  execute $sql$create or replace function public.gf024_guard_cost_attribution_insert() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
declare
  v_line public.journal_lines%rowtype;
  v_batch public.journal_batches%rowtype;
  v_role text;
  v_existing_amount numeric;
  v_original public.livestock_cohort_cost_attributions%rowtype;
begin
  select * into v_line from public.journal_lines
  where id = new.source_journal_line_id and organization_id = new.organization_id
  for update;
  if not found then raise exception 'authoritative posted cost source not found'; end if;
  select * into v_batch from public.journal_batches
  where id = v_line.batch_id and organization_id = new.organization_id;
  select role into v_role from public.semantic_accounts where id = v_line.account_id;

  if v_line.project_id <> new.project_id or v_batch.project_id <> new.project_id then
    raise exception 'posted cost source does not belong to livestock cohort project';
  end if;
  if v_batch.source_type not in ('COST_OBLIGATION','LIVESTOCK_BATCH_EXPENSE') or v_role <> 'PROJECT_EXPENSE'
     or v_line.debit_minor_units <= 0 or v_line.credit_minor_units <> 0
     or v_line.currency <> new.currency then
    raise exception 'source is not an authoritative posted operating expense';
  end if;
  if exists (select 1 from public.journal_batches r
             where r.reversal_of_batch_id = v_batch.id) then
    raise exception 'posted cost source has been reversed';
  end if;

  if new.reversal_of_attribution_id is not null then
    select * into v_original from public.livestock_cohort_cost_attributions
    where id = new.reversal_of_attribution_id and organization_id = new.organization_id
    for update;
    if not found or v_original.reversal_of_attribution_id is not null then
      raise exception 'livestock cost attribution reversal target is invalid';
    end if;
    if exists (select 1 from public.livestock_cohort_cost_attributions
               where reversal_of_attribution_id = v_original.id) then
      raise exception 'livestock cost attribution is already reversed';
    end if;
    if new.project_id <> v_original.project_id
       or new.cohort_id <> v_original.cohort_id
       or new.source_journal_line_id <> v_original.source_journal_line_id
       or new.attributed_amount_minor_units <> v_original.attributed_amount_minor_units
       or new.currency <> v_original.currency
       or new.cost_category <> v_original.cost_category then
      raise exception 'livestock cost attribution reversal must exactly offset the original attribution';
    end if;
    return new;
  end if;

  select coalesce(sum(a.attributed_amount_minor_units::numeric), 0)
    into v_existing_amount
  from public.livestock_cohort_cost_attributions a
  where a.source_journal_line_id = new.source_journal_line_id
    and a.reversal_of_attribution_id is null
    and not exists (select 1 from public.livestock_cohort_cost_attributions r
                    where r.reversal_of_attribution_id = a.id);
  if v_existing_amount + new.attributed_amount_minor_units > v_line.debit_minor_units then
    raise exception 'livestock cohort cost attribution exceeds authoritative source amount';
  end if;
  return new;
end $$;$sql$;
end $guard$;

create or replace function public.record_livestock_batch_expense(
  p_organization_id uuid,
  p_project_id uuid,
  p_cohort_id uuid,
  p_amount_minor_units bigint,
  p_cost_category text,
  p_effective_on date,
  p_memo text,
  p_idempotency_key text
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_memo text := nullif(trim(coalesce(p_memo, '')), '');
  v_category text := upper(trim(coalesce(p_cost_category, '')));
  v_currency text;
  v_cash_account uuid;
  v_cash_count integer;
  v_batch uuid;
  v_line uuid;
  v_hash text;
  v_existing uuid;
begin
  if v_actor is null then
    raise exception 'authentication required';
  end if;
  if not public.is_active_member(p_organization_id) then
    raise exception 'forbidden';
  end if;
  if char_length(v_key) not between 8 and 120 then
    raise exception 'livestock batch expense needs an idempotency key of 8 to 120 characters';
  end if;
  if p_amount_minor_units is null or p_amount_minor_units <= 0 then
    raise exception 'livestock batch expense amount must be greater than zero';
  end if;
  if v_category not in ('ACQUISITION','FEED','HEALTH','LABOR','FACILITIES','TRANSPORT','OTHER') then
    raise exception 'livestock batch expense category must be one of the farm categories';
  end if;
  if p_effective_on is null then
    raise exception 'livestock batch expense needs a date';
  end if;
  if p_effective_on > current_date then
    raise exception 'livestock batch expense date cannot be in the future';
  end if;
  if v_memo is null or char_length(v_memo) not between 3 and 500 then
    raise exception 'livestock batch expense needs a description of 3 to 500 characters';
  end if;

  select pr.reporting_currency into v_currency
  from public.investment_projects pr
  where pr.id = p_project_id
    and pr.organization_id = p_organization_id
    and pr.sector = 'LIVESTOCK';
  if v_currency is null then
    raise exception 'livestock project not found';
  end if;
  perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);

  -- Replay of the same entry returns the first posting instead of a second one.
  select jl.id into v_existing
  from public.journal_batches jb
  join public.journal_lines jl on jl.batch_id = jb.id
  where jb.organization_id = p_organization_id
    and jb.idempotency_key = v_key
    and jl.debit_minor_units > 0
  limit 1;
  if v_existing is not null then
    return public.attribute_livestock_cohort_cost(
      p_organization_id, p_project_id, p_cohort_id, v_existing, p_amount_minor_units,
      v_category, 'تسجيل مالك', 'إدخال مباشر من التطبيق', v_key || '-attribute');
  end if;

  -- The cash box the money left: the project's own, and only when there is
  -- exactly one. Two boxes means the owner has to say which, and guessing it
  -- would move the wrong balance.
  select count(*) into v_cash_count
  from public.project_cash_accounts ca
  where ca.organization_id = p_organization_id
    and ca.project_id = p_project_id
    and ca.currency = v_currency;
  if v_cash_count = 0 then
    raise exception 'livestock batch expense needs a cash account on the project';
  end if;
  if v_cash_count > 1 then
    raise exception 'livestock batch expense needs one cash account on the project, found several';
  end if;
  select ca.id into v_cash_account
  from public.project_cash_accounts ca
  where ca.organization_id = p_organization_id
    and ca.project_id = p_project_id
    and ca.currency = v_currency;

  v_hash := encode(sha256(convert_to(concat_ws('|', p_organization_id, p_project_id, p_cohort_id,
    p_amount_minor_units, v_category, p_effective_on, v_memo, v_key), 'UTF8')), 'hex');
  v_batch := gen_random_uuid();
  insert into public.journal_batches(
    id, organization_id, project_id, source_type, source_id, transaction_date,
    idempotency_key, request_hash, posted_by
  ) values (
    v_batch, p_organization_id, p_project_id, 'LIVESTOCK_BATCH_EXPENSE', p_cohort_id,
    p_effective_on, v_key, v_hash, v_actor
  );
  -- Both lines in one statement so the balance guard sees a whole entry.
  insert into public.journal_lines(
    batch_id, organization_id, project_id, account_id, debit_minor_units, credit_minor_units,
    currency, cash_account_id, transaction_date
  )
  select v_batch, p_organization_id, p_project_id, sa.id,
         case when l.role = 'PROJECT_EXPENSE' then p_amount_minor_units else 0 end,
         case when l.role = 'BANK_CASH' then p_amount_minor_units else 0 end,
         v_currency,
         case when l.role = 'BANK_CASH' then v_cash_account else null end,
         p_effective_on
  from (values ('PROJECT_EXPENSE'), ('BANK_CASH')) as l(role)
  join public.semantic_accounts sa on sa.role = l.role;

  select jl.id into v_line
  from public.journal_lines jl
  where jl.batch_id = v_batch
    and jl.debit_minor_units > 0
  limit 1;
  if v_line is null then
    raise exception 'livestock batch expense posted without a cost line';
  end if;

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_BATCH_EXPENSE_RECORDED', 'journal_batch', v_batch,
    jsonb_build_object(
      'project_id', p_project_id,
      'cohort_id', p_cohort_id,
      'journal_batch_id', v_batch,
      'journal_line_id', v_line,
      'cash_account_id', v_cash_account,
      'currency', v_currency,
      'amount_minor_units', p_amount_minor_units,
      'cost_category', v_category,
      'effective_on', p_effective_on
    ));

  return public.attribute_livestock_cohort_cost(
    p_organization_id, p_project_id, p_cohort_id, v_line, p_amount_minor_units,
    v_category, 'تسجيل مالك', 'إدخال مباشر من التطبيق', v_key || '-attribute');
end $$;

revoke all on function public.record_livestock_batch_expense(uuid,uuid,uuid,bigint,text,date,text,text)
  from public, anon;
grant execute on function public.record_livestock_batch_expense(uuid,uuid,uuid,bigint,text,date,text,text)
  to authenticated;
