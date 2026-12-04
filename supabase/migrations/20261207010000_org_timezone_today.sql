-- Org-local "today": date checks used the database clock (UTC), so between 00:00 and 02:00 Cairo time today's date was refused as future.
-- Additive: new organizations.timezone (default Africa/Cairo), public.org_today(), and the date checks use it. No data changes.

alter table public.organizations add column if not exists timezone text not null default 'Africa/Cairo';

create or replace function public.local_date_at(p_instant timestamptz, p_timezone text)
returns date language sql immutable parallel safe set search_path = pg_catalog as $$
  select (p_instant at time zone p_timezone)::date
$$;

create or replace function public.org_today(p_organization_id uuid)
returns date language sql stable security definer set search_path = pg_catalog, public as $$
  select public.local_date_at(
    now(),
    coalesce((select o.timezone from public.organizations o where o.id = p_organization_id), 'Africa/Cairo'))
$$;
revoke all on function public.org_today(uuid) from public, anon;
grant execute on function public.org_today(uuid) to authenticated, service_role;
grant execute on function public.local_date_at(timestamptz, text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.collect_agriculture_sale_receivable(p_organization_id uuid, p_recognition_id uuid, p_cash_account_id uuid, p_amount_minor_units bigint, p_collection_date date, p_evidence_reference text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid:=auth.uid(); v_rec public.agriculture_sale_recognitions%rowtype;
  v_sale public.agriculture_sales%rowtype; v_existing public.agriculture_sale_collections%rowtype;
  v_hash text; v_collected numeric; v_collection_id uuid:=gen_random_uuid();
  v_batch_id uuid:=gen_random_uuid(); v_cash uuid; v_receivable uuid; v_account record;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_amount_minor_units is null or p_amount_minor_units<=0 then raise exception 'collection amount must be positive'; end if;
  if p_collection_date is null or p_collection_date>public.org_today(p_organization_id) then raise exception 'collection date must be effective'; end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then raise exception 'collection evidence required'; end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  select encode(extensions.digest(jsonb_build_object('recognition_id',p_recognition_id,
    'cash_account_id',p_cash_account_id,'amount_minor_units',p_amount_minor_units,
    'collection_date',p_collection_date,'evidence_reference',trim(p_evidence_reference))::text,'sha256'),'hex') into v_hash;
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':gf018-collection:'||trim(p_idempotency_key),0));
  select * into v_existing from public.agriculture_sale_collections
  where organization_id=p_organization_id and idempotency_key=trim(p_idempotency_key);
  if found then
    if v_existing.recognition_id<>p_recognition_id or v_existing.request_hash<>v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;
  select * into v_rec from public.agriculture_sale_recognitions
  where id=p_recognition_id and organization_id=p_organization_id for update;
  if not found then raise exception 'agriculture sale recognition not found'; end if;
  select * into v_sale from public.agriculture_sales where id=v_rec.sale_id;
  if p_collection_date<v_rec.recognition_date then raise exception 'collection cannot precede recognition'; end if;
  select * into v_account from public.project_cash_accounts
  where id=p_cash_account_id and organization_id=p_organization_id;
  if not found or v_account.project_id<>v_rec.project_id or v_account.currency<>v_rec.currency then
    raise exception 'cash account must belong to the same project and currency';
  end if;
  select coalesce(sum(amount_minor_units::numeric),0) into v_collected
  from public.agriculture_sale_collections where recognition_id=p_recognition_id;
  if v_collected+p_amount_minor_units>v_rec.recognized_revenue_minor_units then
    raise exception 'collection exceeds outstanding agriculture receivable';
  end if;
  select id into v_cash from public.semantic_accounts where role='BANK_CASH';
  select id into v_receivable from public.semantic_accounts where role='CUSTOMER_RECEIVABLE';
  insert into public.journal_batches(
    id,organization_id,project_id,source_type,source_id,transaction_date,
    idempotency_key,request_hash,posted_by
  ) values(
    v_batch_id,p_organization_id,v_rec.project_id,'AGRICULTURE_SALE_COLLECTION',
    v_collection_id,p_collection_date,'gf018-collection-batch-'||v_collection_id::text,v_hash,v_actor
  );
  insert into public.journal_lines(
    batch_id,organization_id,project_id,account_id,debit_minor_units,credit_minor_units,
    currency,cash_account_id,party_id,transaction_date
  ) values
    (v_batch_id,p_organization_id,v_rec.project_id,v_cash,p_amount_minor_units,0,v_rec.currency,p_cash_account_id,null,p_collection_date),
    (v_batch_id,p_organization_id,v_rec.project_id,v_receivable,0,p_amount_minor_units,v_rec.currency,null,v_sale.buyer_party_id,p_collection_date);
  insert into public.agriculture_sale_collections(
    id,organization_id,project_id,recognition_id,sale_id,cash_account_id,
    amount_minor_units,currency,collection_date,evidence_reference,journal_batch_id,
    collected_by,idempotency_key,request_hash
  ) values(
    v_collection_id,p_organization_id,v_rec.project_id,p_recognition_id,v_rec.sale_id,
    p_cash_account_id,p_amount_minor_units,v_rec.currency,p_collection_date,
    trim(p_evidence_reference),v_batch_id,v_actor,trim(p_idempotency_key),v_hash
  );
  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,payload)
  values(p_organization_id,v_actor,'AGRICULTURE_SALE_COLLECTION_POSTED','agriculture_sale_collection',v_collection_id,
    jsonb_build_object('project_id',v_rec.project_id,'sale_id',v_rec.sale_id,
      'recognition_id',p_recognition_id,'cash_account_id',p_cash_account_id,
      'journal_batch_id',v_batch_id,'amount_minor_units',p_amount_minor_units,
      'currency',v_rec.currency,'revenue_effect','NONE'));
  return v_collection_id;
end $function$;

CREATE OR REPLACE FUNCTION public.collect_customer_invoice(p_organization_id uuid, p_invoice_id uuid, p_cash_account_id uuid, p_amount_minor_units bigint, p_collection_date date, p_evidence_reference text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid:=auth.uid(); v_invoice public.customer_invoices%rowtype;
  v_existing record; v_hash text; v_collection_id uuid:=gen_random_uuid(); v_batch_id uuid:=gen_random_uuid();
  v_cash_account record; v_cash uuid; v_receivable uuid; v_collected numeric;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  if p_amount_minor_units is null or p_amount_minor_units<=0 then raise exception 'collection amount must be positive'; end if;
  if p_collection_date is null or p_collection_date>public.org_today(p_organization_id) then raise exception 'collection date must be effective'; end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then raise exception 'collection evidence required'; end if;
  v_hash:=public.r5_sha256(jsonb_build_object(
    'invoice_id',p_invoice_id,'cash_account_id',p_cash_account_id,
    'amount_minor_units',p_amount_minor_units,'collection_date',p_collection_date,
    'evidence_reference',trim(p_evidence_reference)
  )::text);
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':ci-collect:'||trim(p_idempotency_key),0));
  select * into v_existing from public.customer_invoice_collections
  where organization_id=p_organization_id and idempotency_key=trim(p_idempotency_key);
  if found then
    if v_existing.invoice_id<>p_invoice_id or v_existing.request_hash<>v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':ci-invoice:'||p_invoice_id::text,0));
  select * into v_invoice from public.customer_invoices
  where id=p_invoice_id and organization_id=p_organization_id for update;
  if not found then raise exception 'customer invoice not found'; end if;
  if exists(select 1 from public.journal_batches rb where rb.reversal_of_batch_id=v_invoice.journal_batch_id) then
    raise exception 'cannot collect a reversed customer invoice';
  end if;
  if p_collection_date<v_invoice.invoice_date then raise exception 'collection cannot precede the invoice date'; end if;
  select id,project_id,currency into v_cash_account from public.project_cash_accounts
  where id=p_cash_account_id and organization_id=p_organization_id;
  if not found or v_cash_account.project_id<>v_invoice.project_id or v_cash_account.currency<>v_invoice.currency then
    raise exception 'collection cash account must belong to the same project and currency';
  end if;
  select coalesce(sum(c.amount_minor_units),0) into v_collected
  from public.customer_invoice_collections c
  join public.journal_batches jb on jb.id=c.journal_batch_id
  where c.invoice_id=p_invoice_id
    and jb.reversal_of_batch_id is null
    and not exists(select 1 from public.journal_batches rb where rb.reversal_of_batch_id=jb.id);
  if v_collected+p_amount_minor_units>v_invoice.amount_minor_units then
    raise exception 'collection exceeds outstanding receivable';
  end if;

  select id into v_cash from public.semantic_accounts where role='BANK_CASH';
  select id into v_receivable from public.semantic_accounts where role='CUSTOMER_RECEIVABLE';
  insert into public.journal_batches(
    id,organization_id,project_id,source_type,source_id,transaction_date,idempotency_key,request_hash,posted_by
  ) values(
    v_batch_id,p_organization_id,v_invoice.project_id,'CUSTOMER_INVOICE_COLLECTION',v_collection_id,
    p_collection_date,'ci-collection-batch-'||v_collection_id::text,v_hash,v_actor
  );
  insert into public.journal_lines(
    batch_id,organization_id,project_id,account_id,debit_minor_units,credit_minor_units,
    currency,cash_account_id,party_id,transaction_date
  ) values
    (v_batch_id,p_organization_id,v_invoice.project_id,v_cash,p_amount_minor_units,0,v_invoice.currency,p_cash_account_id,null,p_collection_date),
    (v_batch_id,p_organization_id,v_invoice.project_id,v_receivable,0,p_amount_minor_units,v_invoice.currency,null,v_invoice.customer_party_id,p_collection_date);
  insert into public.customer_invoice_collections(
    id,organization_id,project_id,invoice_id,cash_account_id,amount_minor_units,currency,
    collection_date,evidence_reference,journal_batch_id,collected_by,idempotency_key,request_hash
  ) values(
    v_collection_id,p_organization_id,v_invoice.project_id,p_invoice_id,p_cash_account_id,
    p_amount_minor_units,v_invoice.currency,p_collection_date,trim(p_evidence_reference),v_batch_id,
    v_actor,trim(p_idempotency_key),v_hash
  );
  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,payload)
  values(p_organization_id,v_actor,'CUSTOMER_INVOICE_COLLECTION_POSTED','customer_invoice_collection',v_collection_id,
    jsonb_build_object('project_id',v_invoice.project_id,'invoice_id',p_invoice_id,
      'cash_account_id',p_cash_account_id,'amount_minor_units',p_amount_minor_units,
      'currency',v_invoice.currency,'journal_batch_id',v_batch_id));
  return v_collection_id;
end $function$;

CREATE OR REPLACE FUNCTION public.collect_livestock_sale_receivable(p_organization_id uuid, p_recognition_id uuid, p_cash_account_id uuid, p_amount_minor_units bigint, p_collection_date date, p_evidence_reference text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_rec public.livestock_sale_recognitions%rowtype;
  v_sale public.livestock_sales%rowtype;
  v_existing public.livestock_sale_collections%rowtype;
  v_hash text;
  v_collected numeric;
  v_collection_id uuid := gen_random_uuid();
  v_batch_id uuid := gen_random_uuid();
  v_cash uuid;
  v_receivable uuid;
  v_account record;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_amount_minor_units is null or p_amount_minor_units <= 0 then
    raise exception 'collection amount must be positive';
  end if;
  if p_collection_date is null or p_collection_date > public.org_today(p_organization_id) then
    raise exception 'collection date must be effective';
  end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then
    raise exception 'collection evidence required';
  end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then
    raise exception 'invalid idempotency key';
  end if;

  v_hash := public.gf020_hash(
    p_recognition_id::text || '|' || p_cash_account_id::text || '|' ||
    p_amount_minor_units::text || '|' || p_collection_date::text || '|' ||
    trim(p_evidence_reference)
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf024-collection:' || trim(p_idempotency_key), 0
  ));
  select * into v_existing from public.livestock_sale_collections
  where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_existing.recognition_id <> p_recognition_id or v_existing.request_hash <> v_hash then
      raise exception 'idempotency key payload mismatch';
    end if;
    return v_existing.id;
  end if;

  select * into v_rec from public.livestock_sale_recognitions
  where id = p_recognition_id and organization_id = p_organization_id for update;
  if not found then raise exception 'livestock sale recognition not found'; end if;
  select * into v_sale from public.livestock_sales where id = v_rec.sale_id;
  if p_collection_date < v_rec.recognition_date then
    raise exception 'collection cannot precede recognition';
  end if;
  select * into v_account from public.project_cash_accounts
  where id = p_cash_account_id and organization_id = p_organization_id;
  if not found or v_account.project_id <> v_rec.project_id or v_account.currency <> v_rec.currency then
    raise exception 'cash account must belong to the same project and currency';
  end if;
  select coalesce(sum(amount_minor_units::numeric), 0) into v_collected
  from public.livestock_sale_collections where recognition_id = p_recognition_id;
  if v_collected + p_amount_minor_units > v_rec.recognized_revenue_minor_units then
    raise exception 'collection exceeds outstanding livestock receivable';
  end if;

  select id into v_cash from public.semantic_accounts where role = 'BANK_CASH';
  select id into v_receivable from public.semantic_accounts where role = 'CUSTOMER_RECEIVABLE';

  insert into public.journal_batches(
    id, organization_id, project_id, source_type, source_id, transaction_date,
    idempotency_key, request_hash, posted_by
  ) values (
    v_batch_id, p_organization_id, v_rec.project_id, 'LIVESTOCK_SALE_COLLECTION',
    v_collection_id, p_collection_date, 'gf024-collection-batch-' || v_collection_id::text,
    v_hash, v_actor
  );
  insert into public.journal_lines(
    batch_id, organization_id, project_id, account_id, debit_minor_units, credit_minor_units,
    currency, cash_account_id, party_id, transaction_date
  ) values
    (v_batch_id, p_organization_id, v_rec.project_id, v_cash, p_amount_minor_units, 0,
     v_rec.currency, p_cash_account_id, null, p_collection_date),
    (v_batch_id, p_organization_id, v_rec.project_id, v_receivable, 0, p_amount_minor_units,
     v_rec.currency, null, v_sale.buyer_party_id, p_collection_date);

  insert into public.livestock_sale_collections(
    id, organization_id, project_id, recognition_id, sale_id, cash_account_id,
    amount_minor_units, currency, collection_date, evidence_reference, journal_batch_id,
    collected_by, idempotency_key, request_hash
  ) values (
    v_collection_id, p_organization_id, v_rec.project_id, p_recognition_id, v_rec.sale_id,
    p_cash_account_id, p_amount_minor_units, v_rec.currency, p_collection_date,
    trim(p_evidence_reference), v_batch_id, v_actor, trim(p_idempotency_key), v_hash
  );

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_SALE_COLLECTION_POSTED',
    'livestock_sale_collection', v_collection_id,
    jsonb_build_object('project_id', v_rec.project_id, 'sale_id', v_rec.sale_id,
      'recognition_id', p_recognition_id, 'cash_account_id', p_cash_account_id,
      'journal_batch_id', v_batch_id, 'amount_minor_units', p_amount_minor_units,
      'currency', v_rec.currency, 'revenue_effect', 'NONE'));
  return v_collection_id;
end $function$;

CREATE OR REPLACE FUNCTION public.collect_property_rental_receivable(p_organization_id uuid, p_recognition_id uuid, p_cash_account_id uuid, p_amount_minor_units bigint, p_collection_date date, p_evidence_reference text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid:=auth.uid(); v_rec public.property_rental_income_recognitions%rowtype;
  v_existing record; v_hash text; v_collection_id uuid:=gen_random_uuid(); v_batch_id uuid:=gen_random_uuid();
  v_cash_account record; v_cash uuid; v_receivable uuid; v_collected numeric;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  if p_amount_minor_units is null or p_amount_minor_units<=0 then raise exception 'rental collection amount must be positive'; end if;
  if p_collection_date is null or p_collection_date>public.org_today(p_organization_id) then raise exception 'rental collection date must be effective'; end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then raise exception 'rental collection evidence required'; end if;
  v_hash:=public.r5_sha256(jsonb_build_object(
    'recognition_id',p_recognition_id,'cash_account_id',p_cash_account_id,
    'amount_minor_units',p_amount_minor_units,'collection_date',p_collection_date,
    'evidence_reference',trim(p_evidence_reference)
  )::text);
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':r5-rental-collection:'||trim(p_idempotency_key),0));
  select * into v_existing from public.property_rental_collections
  where organization_id=p_organization_id and idempotency_key=trim(p_idempotency_key);
  if found then
    if v_existing.recognition_id<>p_recognition_id or v_existing.request_hash<>v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;

  select * into v_rec from public.property_rental_income_recognitions
  where id=p_recognition_id and organization_id=p_organization_id for update;
  if not found then raise exception 'rental recognition not found'; end if;
  if exists(select 1 from public.journal_batches rb where rb.reversal_of_batch_id=v_rec.journal_batch_id) then
    raise exception 'cannot collect a reversed rental recognition';
  end if;
  if p_collection_date<v_rec.recognition_date then raise exception 'rental collection cannot precede recognition'; end if;
  select id,project_id,currency into v_cash_account from public.project_cash_accounts
  where id=p_cash_account_id and organization_id=p_organization_id;
  if not found or v_cash_account.project_id<>v_rec.project_id or v_cash_account.currency<>v_rec.currency then
    raise exception 'rental collection cash account must belong to the same project and currency';
  end if;
  select coalesce(sum(c.amount_minor_units),0) into v_collected
  from public.property_rental_collections c
  join public.journal_batches jb on jb.id=c.journal_batch_id
  where c.recognition_id=p_recognition_id
    and jb.reversal_of_batch_id is null
    and not exists(select 1 from public.journal_batches rb where rb.reversal_of_batch_id=jb.id);
  if v_collected+p_amount_minor_units>v_rec.recognized_amount_minor_units then
    raise exception 'rental collection exceeds outstanding receivable';
  end if;

  select id into v_cash from public.semantic_accounts where role='BANK_CASH';
  select id into v_receivable from public.semantic_accounts where role='CUSTOMER_RECEIVABLE';
  insert into public.journal_batches(
    id,organization_id,project_id,source_type,source_id,transaction_date,idempotency_key,request_hash,posted_by
  ) values(
    v_batch_id,p_organization_id,v_rec.project_id,'PROPERTY_RENTAL_COLLECTION',v_collection_id,
    p_collection_date,'r5-rental-collection-batch-'||v_collection_id::text,v_hash,v_actor
  );
  insert into public.journal_lines(
    batch_id,organization_id,project_id,account_id,debit_minor_units,credit_minor_units,
    currency,cash_account_id,party_id,transaction_date
  ) values
    (v_batch_id,p_organization_id,v_rec.project_id,v_cash,p_amount_minor_units,0,v_rec.currency,p_cash_account_id,null,p_collection_date),
    (v_batch_id,p_organization_id,v_rec.project_id,v_receivable,0,p_amount_minor_units,v_rec.currency,null,v_rec.tenant_party_id,p_collection_date);
  insert into public.property_rental_collections(
    id,organization_id,project_id,recognition_id,cash_account_id,amount_minor_units,currency,
    collection_date,evidence_reference,journal_batch_id,collected_by,idempotency_key,request_hash
  ) values(
    v_collection_id,p_organization_id,v_rec.project_id,p_recognition_id,p_cash_account_id,
    p_amount_minor_units,v_rec.currency,p_collection_date,trim(p_evidence_reference),v_batch_id,
    v_actor,trim(p_idempotency_key),v_hash
  );
  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,payload)
  values(p_organization_id,v_actor,'PROPERTY_RENTAL_COLLECTION_POSTED','property_rental_collection',v_collection_id,
    jsonb_build_object('project_id',v_rec.project_id,'property_asset_id',v_rec.property_asset_id,
      'recognition_id',p_recognition_id,'cash_account_id',p_cash_account_id,
      'amount_minor_units',p_amount_minor_units,'currency',v_rec.currency,'journal_batch_id',v_batch_id));
  return v_collection_id;
end $function$;

CREATE OR REPLACE FUNCTION public.collect_property_sale_receivable(p_organization_id uuid, p_recognition_id uuid, p_cash_account_id uuid, p_amount_minor_units bigint, p_collection_date date, p_evidence_reference text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid:=auth.uid(); v_rec record; v_disp record; v_existing record; v_hash text;
  v_collection_id uuid:=gen_random_uuid(); v_batch_id uuid:=gen_random_uuid();
  v_cash uuid; v_receivable uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  if p_amount_minor_units is null or p_amount_minor_units<=0 then raise exception 'collection amount must be positive'; end if;
  if p_collection_date is null or p_collection_date>public.org_today(p_organization_id) then raise exception 'collection date must be effective'; end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then raise exception 'collection evidence required'; end if;
  select encode(extensions.digest(jsonb_build_object(
    'recognition_id',p_recognition_id,'cash_account_id',p_cash_account_id,
    'amount_minor_units',p_amount_minor_units,'collection_date',p_collection_date,
    'evidence_reference',trim(p_evidence_reference))::text,'sha256'),'hex') into v_hash;
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':s4-sale-collection:'||trim(p_idempotency_key),0));
  select * into v_existing from public.property_sale_collections
  where organization_id=p_organization_id and idempotency_key=trim(p_idempotency_key);
  if found then
    if v_existing.recognition_id<>p_recognition_id or v_existing.request_hash<>v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;
  select * into v_rec from public.property_sale_recognitions
  where id=p_recognition_id and organization_id=p_organization_id for update;
  if not found then raise exception 'sale recognition not found'; end if;
  select * into v_disp from public.property_dispositions where id=v_rec.disposition_id;
  if p_collection_date<v_rec.recognition_date then raise exception 'collection cannot precede recognition'; end if;

  insert into public.property_sale_collections(
    id,organization_id,project_id,recognition_id,disposition_id,cash_account_id,
    amount_minor_units,currency,collection_date,evidence_reference,collected_by,
    idempotency_key,request_hash
  ) values(
    v_collection_id,p_organization_id,v_rec.project_id,p_recognition_id,v_rec.disposition_id,p_cash_account_id,
    p_amount_minor_units,v_rec.currency,p_collection_date,trim(p_evidence_reference),v_actor,
    trim(p_idempotency_key),v_hash
  );
  select id into v_cash from public.semantic_accounts where role='BANK_CASH';
  select id into v_receivable from public.semantic_accounts where role='CUSTOMER_RECEIVABLE';
  insert into public.journal_batches(
    id,organization_id,project_id,source_type,source_id,transaction_date,idempotency_key,request_hash,posted_by
  ) values(
    v_batch_id,p_organization_id,v_rec.project_id,'PROPERTY_SALE_COLLECTION',v_collection_id,
    p_collection_date,'s4-collection-batch-'||v_collection_id::text,v_hash,v_actor
  );
  insert into public.journal_lines(
    batch_id,organization_id,project_id,account_id,debit_minor_units,credit_minor_units,
    currency,cash_account_id,party_id,transaction_date
  ) values
    (v_batch_id,p_organization_id,v_rec.project_id,v_cash,p_amount_minor_units,0,v_rec.currency,p_cash_account_id,null,p_collection_date),
    (v_batch_id,p_organization_id,v_rec.project_id,v_receivable,0,p_amount_minor_units,v_rec.currency,null,v_disp.buyer_party_id,p_collection_date);
  update public.property_sale_collections set journal_batch_id=v_batch_id where id=v_collection_id;
  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,payload)
  values(p_organization_id,v_actor,'PROPERTY_SALE_COLLECTION_POSTED','property_sale_collection',v_collection_id,
    jsonb_build_object('project_id',v_rec.project_id,'property_asset_id',v_rec.property_asset_id,
      'recognition_id',p_recognition_id,'cash_account_id',p_cash_account_id,'journal_batch_id',v_batch_id,
      'amount_minor_units',p_amount_minor_units,'currency',v_rec.currency));
  return v_collection_id;
end $function$;

CREATE OR REPLACE FUNCTION public.confirm_property_control_transfer(p_organization_id uuid, p_disposition_id uuid, p_control_transfer_date date, p_evidence_reference text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_actor uuid:=auth.uid(); v_disp record; v_existing record; v_hash text;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  if p_control_transfer_date is null or p_control_transfer_date>public.org_today(p_organization_id) then raise exception 'control transfer date must be effective'; end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then raise exception 'control transfer evidence required'; end if;
  select encode(extensions.digest(jsonb_build_object('disposition_id',p_disposition_id,
    'control_transfer_date',p_control_transfer_date,'evidence_reference',trim(p_evidence_reference))::text,'sha256'),'hex') into v_hash;
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':s4-control-transfer:'||trim(p_idempotency_key),0));
  select * into v_existing from public.property_dispositions
  where organization_id=p_organization_id and transfer_idempotency_key=trim(p_idempotency_key);
  if found then
    if v_existing.id<>p_disposition_id or v_existing.transfer_request_hash<>v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;
  select * into v_disp from public.property_dispositions
  where id=p_disposition_id and organization_id=p_organization_id for update;
  if not found then raise exception 'disposition not found'; end if;
  if v_disp.status<>'APPROVED' then raise exception 'control transfer requires an approved disposition'; end if;
  if p_control_transfer_date<v_disp.agreement_date then raise exception 'control transfer cannot precede agreement'; end if;
  if public.s3_current_property_state(v_disp.property_asset_id)<>'EXITING' then
    raise exception 'control transfer requires the property to be explicitly EXITING';
  end if;
  if not public.s3_has_current_effective_control(v_disp.property_asset_id,'TITLE')
     or not public.s3_has_current_effective_control(v_disp.property_asset_id,'POSSESSION') then
    raise exception 'control transfer requires current effective title and possession evidence';
  end if;
  if exists(
    select 1 from public.development_phases p where p.property_asset_id=v_disp.property_asset_id
      and public.s3_current_phase_state(p.id)='ACTIVE'
  ) then raise exception 'control transfer requires no active development phase'; end if;
  update public.property_dispositions set status='CONTROL_TRANSFERRED',
    control_transfer_date=p_control_transfer_date,
    control_transfer_evidence_reference=trim(p_evidence_reference),
    control_transferred_by=v_actor,control_transferred_at=now(),
    transfer_idempotency_key=trim(p_idempotency_key),transfer_request_hash=v_hash
  where id=p_disposition_id;
  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,payload)
  values(p_organization_id,v_actor,'PROPERTY_CONTROL_TRANSFERRED','property_disposition',p_disposition_id,
    jsonb_build_object('project_id',v_disp.project_id,'property_asset_id',v_disp.property_asset_id,
      'control_transfer_date',p_control_transfer_date,'evidence_reference',trim(p_evidence_reference),
      'accounting_effect','NONE'));
  return p_disposition_id;
end $function$;

CREATE OR REPLACE FUNCTION public.issue_customer_invoice(p_organization_id uuid, p_project_id uuid, p_customer_party_id uuid, p_invoice_reference text, p_description text, p_amount_minor_units bigint, p_invoice_date date, p_evidence_reference text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid:=auth.uid(); v_hash text; v_existing record;
  v_project_currency text; v_invoice_id uuid:=gen_random_uuid(); v_batch_id uuid:=gen_random_uuid();
  v_receivable uuid; v_revenue uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  if p_invoice_reference is null or char_length(trim(p_invoice_reference)) not between 1 and 120 then raise exception 'invoice reference required'; end if;
  if p_description is not null and char_length(trim(p_description)) not between 2 and 1000 then raise exception 'invalid invoice description'; end if;
  if p_amount_minor_units is null or p_amount_minor_units<=0 then raise exception 'invoice amount must be positive'; end if;
  if p_invoice_date is null or p_invoice_date>public.org_today(p_organization_id) then raise exception 'invoice date must be effective'; end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then raise exception 'invoice evidence required'; end if;

  select reporting_currency into v_project_currency from public.investment_projects
  where id=p_project_id and organization_id=p_organization_id;
  if v_project_currency is null then raise exception 'project not found'; end if;
  if not exists(select 1 from public.parties where id=p_customer_party_id and organization_id=p_organization_id) then
    raise exception 'customer party not found';
  end if;

  v_hash:=public.r5_sha256(jsonb_build_object(
    'project_id',p_project_id,'customer_party_id',p_customer_party_id,
    'invoice_reference',trim(p_invoice_reference),'description',nullif(trim(coalesce(p_description,'')),''),
    'amount_minor_units',p_amount_minor_units,'invoice_date',p_invoice_date,
    'evidence_reference',trim(p_evidence_reference)
  )::text);

  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':ci-issue:'||trim(p_idempotency_key),0));
  select * into v_existing from public.customer_invoices
  where organization_id=p_organization_id and idempotency_key=trim(p_idempotency_key);
  if found then
    if v_existing.request_hash<>v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text||':ci-ref:'||p_project_id::text||':'||lower(trim(p_invoice_reference)),0));
  if exists(select 1 from public.customer_invoices
    where organization_id=p_organization_id and project_id=p_project_id
      and lower(invoice_reference)=lower(trim(p_invoice_reference))) then
    raise exception 'customer invoice reference already exists in this project';
  end if;

  select id into v_receivable from public.semantic_accounts where role='CUSTOMER_RECEIVABLE';
  select id into v_revenue from public.semantic_accounts where role='GENERAL_SALE_REVENUE';
  insert into public.journal_batches(
    id,organization_id,project_id,source_type,source_id,transaction_date,idempotency_key,request_hash,posted_by
  ) values(
    v_batch_id,p_organization_id,p_project_id,'CUSTOMER_INVOICE_ISSUE',v_invoice_id,
    p_invoice_date,'ci-issue-batch-'||v_invoice_id::text,v_hash,v_actor
  );
  insert into public.journal_lines(
    batch_id,organization_id,project_id,account_id,debit_minor_units,credit_minor_units,
    currency,party_id,transaction_date
  ) values
    (v_batch_id,p_organization_id,p_project_id,v_receivable,p_amount_minor_units,0,v_project_currency,p_customer_party_id,p_invoice_date),
    (v_batch_id,p_organization_id,p_project_id,v_revenue,0,p_amount_minor_units,v_project_currency,p_customer_party_id,p_invoice_date);
  insert into public.customer_invoices(
    id,organization_id,project_id,customer_party_id,invoice_reference,description,
    invoice_date,currency,amount_minor_units,evidence_reference,journal_batch_id,
    issued_by,idempotency_key,request_hash
  ) values(
    v_invoice_id,p_organization_id,p_project_id,p_customer_party_id,trim(p_invoice_reference),
    nullif(trim(coalesce(p_description,'')),''),
    p_invoice_date,v_project_currency,p_amount_minor_units,trim(p_evidence_reference),v_batch_id,
    v_actor,trim(p_idempotency_key),v_hash
  );
  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,payload)
  values(p_organization_id,v_actor,'CUSTOMER_INVOICE_ISSUED','customer_invoice',v_invoice_id,
    jsonb_build_object('project_id',p_project_id,'customer_party_id',p_customer_party_id,
      'invoice_reference',trim(p_invoice_reference),'amount_minor_units',p_amount_minor_units,
      'currency',v_project_currency,'journal_batch_id',v_batch_id));
  return v_invoice_id;
end $function$;

CREATE OR REPLACE FUNCTION public.post_manual_adjustment(p_organization_id uuid, p_project_id uuid, p_entry_date date, p_currency text, p_memo text, p_evidence_reference text, p_lines jsonb, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_project_currency text;
  v_hash text; v_existing record;
  v_id uuid := gen_random_uuid(); v_batch uuid := gen_random_uuid();
  v_line jsonb; v_role text; v_side text; v_amount bigint; v_account uuid;
  v_debit bigint := 0; v_credit bigint := 0; v_count int := 0;
  v_allowed text[] := array['PROJECT_EXPENSE','DEVELOPMENT_WIP','PREPAID_ASSET'];
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then
    raise exception 'invalid idempotency key';
  end if;
  if p_memo is null or char_length(trim(p_memo)) not between 5 and 500 then raise exception 'memo required'; end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then
    raise exception 'evidence reference required';
  end if;
  if p_entry_date is null or p_entry_date > public.org_today(p_organization_id) then raise exception 'invalid entry date'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'invalid currency'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 2 and 20 then
    raise exception 'between 2 and 20 lines required';
  end if;

  select reporting_currency into v_project_currency from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;
  if v_project_currency is null then raise exception 'project not found'; end if;
  if p_currency <> v_project_currency then raise exception 'currency must match project reporting currency'; end if;

  v_hash := public.r5_sha256(jsonb_build_object(
    'project_id', p_project_id, 'entry_date', p_entry_date, 'currency', p_currency,
    'memo', trim(p_memo), 'evidence', trim(p_evidence_reference), 'lines', p_lines
  )::text);

  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':manual-adjustment:' || trim(p_idempotency_key), 0));
  select * into v_existing from public.manual_adjustments
   where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_existing.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;

  -- Validate every line before writing anything.
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_role := v_line->>'account_role';
    v_side := v_line->>'side';
    if v_role is null or not (v_role = any (v_allowed)) then
      raise exception 'account role not postable by hand';
    end if;
    if v_side not in ('DEBIT','CREDIT') then raise exception 'side must be DEBIT or CREDIT'; end if;
    begin
      v_amount := (v_line->>'amount_minor_units')::bigint;
    exception when others then raise exception 'invalid amount';
    end;
    if v_amount is null or v_amount <= 0 then raise exception 'amount must be positive'; end if;
    if v_side = 'DEBIT' then v_debit := v_debit + v_amount; else v_credit := v_credit + v_amount; end if;
    v_count := v_count + 1;
  end loop;
  if v_debit <> v_credit or v_debit <= 0 then raise exception 'entry must balance'; end if;

  insert into public.journal_batches(
    id, organization_id, project_id, source_type, source_id, transaction_date,
    idempotency_key, request_hash, posted_by
  ) values (
    v_batch, p_organization_id, p_project_id, 'MANUAL_ADJUSTMENT', v_id, p_entry_date,
    'manual-adjustment-batch-' || v_id::text, v_hash, v_actor
  );
  -- All lines in one statement so the statement-level balance guard sees them together.
  insert into public.journal_lines(
    batch_id, organization_id, project_id, account_id, debit_minor_units, credit_minor_units,
    currency, transaction_date
  )
  select v_batch, p_organization_id, p_project_id, sa.id,
         case when l->>'side' = 'DEBIT' then (l->>'amount_minor_units')::bigint else 0 end,
         case when l->>'side' = 'CREDIT' then (l->>'amount_minor_units')::bigint else 0 end,
         p_currency, p_entry_date
  from jsonb_array_elements(p_lines) l
  join public.semantic_accounts sa on sa.role = l->>'account_role';

  insert into public.manual_adjustments(
    id, organization_id, project_id, entry_date, currency, memo, evidence_reference,
    journal_batch_id, idempotency_key, request_hash, created_by
  ) values (
    v_id, p_organization_id, p_project_id, p_entry_date, p_currency, trim(p_memo),
    trim(p_evidence_reference), v_batch, trim(p_idempotency_key), v_hash, v_actor
  );
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'MANUAL_ADJUSTMENT_POSTED', 'manual_adjustment', v_id,
    jsonb_build_object('project_id', p_project_id, 'journal_batch_id', v_batch,
      'currency', p_currency, 'line_count', v_count, 'total_minor_units', v_debit));
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.recognize_agriculture_sale(p_organization_id uuid, p_sale_id uuid, p_control_transfer_date date, p_evidence_reference text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid:=auth.uid(); v_sale public.agriculture_sales%rowtype;
  v_existing public.agriculture_sale_recognitions%rowtype; v_hash text;
  v_recognition_id uuid:=gen_random_uuid(); v_batch_id uuid:=gen_random_uuid();
  v_line record; v_total numeric; v_receivable uuid; v_revenue uuid; v_movement_id uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_control_transfer_date is null or p_control_transfer_date>public.org_today(p_organization_id) then raise exception 'control transfer date must be effective'; end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then raise exception 'control transfer evidence required'; end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  select encode(extensions.digest(jsonb_build_object('sale_id',p_sale_id,
    'control_transfer_date',p_control_transfer_date,'evidence_reference',trim(p_evidence_reference))::text,'sha256'),'hex') into v_hash;
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':gf018-sale-recognize:'||trim(p_idempotency_key),0));
  select * into v_existing from public.agriculture_sale_recognitions
  where organization_id=p_organization_id and idempotency_key=trim(p_idempotency_key);
  if found then
    if v_existing.sale_id<>p_sale_id or v_existing.request_hash<>v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;

  select * into v_sale from public.agriculture_sales
  where id=p_sale_id and organization_id=p_organization_id for update;
  if not found then raise exception 'agriculture sale not found'; end if;
  if v_sale.status<>'APPROVED' then raise exception 'agriculture sale must be approved before control transfer'; end if;
  if p_control_transfer_date<v_sale.sale_date then raise exception 'control transfer cannot precede sale date'; end if;
  -- Lock every source lot in deterministic order before checking any balance.
  perform 1 from public.harvest_lots l
  join public.agriculture_sale_lines sl on sl.harvest_lot_id=l.id
  where sl.sale_id=p_sale_id order by l.id for update of l;
  for v_line in select * from public.agriculture_sale_lines where sale_id=p_sale_id order by line_no loop
    if p_control_transfer_date<(select harvest_date from public.harvest_lots where id=v_line.harvest_lot_id) then
      raise exception 'sale issue cannot precede harvest';
    end if;
    if public.harvest_lot_storage_balance(v_line.harvest_lot_id,v_line.source_storage_id)<v_line.quantity then
      raise exception 'insufficient inventory for agriculture sale line %',v_line.line_no;
    end if;
  end loop;
  select sum(line_amount_minor_units::numeric) into v_total from public.agriculture_sale_lines where sale_id=p_sale_id;
  if v_total is null or v_total<=0 or v_total>9223372036854775807 then raise exception 'invalid agriculture sale total'; end if;

  -- Physical dispatch, control-transfer sale fact and financial recognition are
  -- one transaction. Any later failure rolls back every SALE_ISSUE.
  for v_line in select * from public.agriculture_sale_lines where sale_id=p_sale_id order by line_no loop
    v_movement_id:=gen_random_uuid();
    insert into public.harvest_inventory_movements(
      id,organization_id,project_id,harvest_lot_id,movement_type,movement_date,
      quantity,unit,from_storage_id,to_storage_id,reason,evidence_reference,
      recorded_by,idempotency_key,request_hash,agriculture_sale_line_id
    ) values(
      v_movement_id,p_organization_id,v_sale.project_id,v_line.harvest_lot_id,'SALE_ISSUE',
      p_control_transfer_date,v_line.quantity,v_line.unit,v_line.source_storage_id,null,
      'بيع وتسليم '||v_sale.sale_reference,trim(p_evidence_reference),v_actor,
      'gf018-sale-issue-'||v_line.id::text,
      encode(extensions.digest(jsonb_build_object('sale_line_id',v_line.id,
        'control_transfer_date',p_control_transfer_date)::text,'sha256'),'hex'),v_line.id
    );
  end loop;
  select id into v_receivable from public.semantic_accounts where role='CUSTOMER_RECEIVABLE';
  select id into v_revenue from public.semantic_accounts where role='AGRICULTURE_SALE_REVENUE';
  insert into public.journal_batches(
    id,organization_id,project_id,source_type,source_id,transaction_date,
    idempotency_key,request_hash,posted_by
  ) values(
    v_batch_id,p_organization_id,v_sale.project_id,'AGRICULTURE_SALE_RECOGNITION',
    v_recognition_id,p_control_transfer_date,'gf018-sale-batch-'||v_recognition_id::text,v_hash,v_actor
  );
  insert into public.journal_lines(
    batch_id,organization_id,project_id,account_id,debit_minor_units,credit_minor_units,
    currency,party_id,transaction_date
  ) values
    (v_batch_id,p_organization_id,v_sale.project_id,v_receivable,v_total::bigint,0,v_sale.currency,v_sale.buyer_party_id,p_control_transfer_date),
    (v_batch_id,p_organization_id,v_sale.project_id,v_revenue,0,v_total::bigint,v_sale.currency,v_sale.buyer_party_id,p_control_transfer_date);
  insert into public.agriculture_sale_recognitions(
    id,organization_id,project_id,sale_id,recognized_revenue_minor_units,currency,
    recognition_date,journal_batch_id,recognized_by,idempotency_key,request_hash
  ) values(
    v_recognition_id,p_organization_id,v_sale.project_id,p_sale_id,v_total::bigint,v_sale.currency,
    p_control_transfer_date,v_batch_id,v_actor,trim(p_idempotency_key),v_hash
  );
  update public.agriculture_sales set status='CONTROL_TRANSFERRED',
    control_transfer_date=p_control_transfer_date,
    control_transfer_evidence_reference=trim(p_evidence_reference),
    control_transferred_by=v_actor,control_transferred_at=now(),
    transfer_idempotency_key=trim(p_idempotency_key),transfer_request_hash=v_hash
  where id=p_sale_id;
  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,payload)
  values(p_organization_id,v_actor,'AGRICULTURE_SALE_RECOGNIZED','agriculture_sale_recognition',v_recognition_id,
    jsonb_build_object('project_id',v_sale.project_id,'sale_id',p_sale_id,
      'journal_batch_id',v_batch_id,'recognized_revenue_minor_units',v_total::bigint,
      'currency',v_sale.currency,'physical_issue','SALE_ISSUE','cogs_effect','NONE'));
  return v_recognition_id;
end $function$;

CREATE OR REPLACE FUNCTION public.recognize_livestock_sale(p_organization_id uuid, p_sale_id uuid, p_control_transfer_date date, p_evidence_reference text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_sale public.livestock_sales%rowtype;
  v_existing public.livestock_sale_recognitions%rowtype;
  v_hash text;
  v_recognition_id uuid := gen_random_uuid();
  v_batch_id uuid := gen_random_uuid();
  v_line record;
  v_total bigint;
  v_receivable uuid;
  v_revenue uuid;
  v_effective_at timestamptz;
  v_current integer;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_control_transfer_date is null or p_control_transfer_date > public.org_today(p_organization_id) then
    raise exception 'control transfer date must be effective';
  end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then
    raise exception 'control transfer evidence required';
  end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then
    raise exception 'invalid idempotency key';
  end if;

  v_hash := public.gf020_hash(
    p_sale_id::text || '|' || p_control_transfer_date::text || '|' || trim(p_evidence_reference)
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf024-sale-recognize:' || trim(p_idempotency_key), 0
  ));
  select * into v_existing from public.livestock_sale_recognitions
  where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_existing.sale_id <> p_sale_id or v_existing.request_hash <> v_hash then
      raise exception 'idempotency key payload mismatch';
    end if;
    return v_existing.id;
  end if;

  select * into v_sale from public.livestock_sales
  where id = p_sale_id and organization_id = p_organization_id for update;
  if not found then raise exception 'livestock sale not found'; end if;
  if v_sale.status <> 'APPROVED' then
    raise exception 'livestock sale must be approved before control transfer';
  end if;
  if p_control_transfer_date < v_sale.sale_date then
    raise exception 'control transfer cannot precede sale date';
  end if;

  -- The control-transfer quantity instant is the transfer date at UTC midnight,
  -- the same date-only boundary the GF-022 inception resolver uses. A sale can
  -- therefore never consume animals supplied only by a later event.
  v_effective_at := p_control_transfer_date::timestamp without time zone at time zone 'UTC';

  -- Lock every source Cohort (row lock and advisory lock) in deterministic id
  -- order, then recheck the as-of derived quantity under that lock so
  -- concurrent sales/mortality/split serialize without deadlock and cannot
  -- oversell.
  perform 1 from public.livestock_cohorts c
  join public.livestock_sale_lines sl on sl.cohort_id = c.id
  where sl.sale_id = p_sale_id order by c.id for update of c;
  for v_line in
    select distinct sl.cohort_id from public.livestock_sale_lines sl
    where sl.sale_id = p_sale_id order by sl.cohort_id
  loop
    perform public.gf022_lock_cohort_quantity(v_line.cohort_id);
  end loop;
  for v_line in
    select * from public.livestock_sale_lines where sale_id = p_sale_id order by line_no
  loop
    v_current := public.livestock_cohort_quantity_as_of(v_line.cohort_id, v_effective_at);
    if v_line.quantity > v_current then
      raise exception 'insufficient livestock quantity for sale line % (% available)',
        v_line.line_no, v_current;
    end if;
  end loop;

  select sum(line_amount_minor_units::numeric)::bigint into v_total
  from public.livestock_sale_lines where sale_id = p_sale_id;
  if v_total is null or v_total <= 0 then raise exception 'invalid livestock sale total'; end if;

  -- Physical SALE_OUT issue and financial recognition are one transaction.
  for v_line in
    select * from public.livestock_sale_lines where sale_id = p_sale_id order by line_no
  loop
    insert into public.livestock_quantity_events(
      organization_id, project_id, cohort_id, event_type, quantity, effective_at,
      evidence_reference, notes, recorded_by, idempotency_key, request_hash
    ) values (
      p_organization_id, v_sale.project_id, v_line.cohort_id, 'SALE_OUT', v_line.quantity,
      v_effective_at, trim(p_evidence_reference), null, v_actor,
      'gf024-sale-out-' || v_line.id::text,
      public.gf020_hash(v_line.id::text || '|SALE_OUT')
    );
  end loop;

  select id into v_receivable from public.semantic_accounts where role = 'CUSTOMER_RECEIVABLE';
  select id into v_revenue from public.semantic_accounts where role = 'LIVESTOCK_SALE_REVENUE';

  insert into public.journal_batches(
    id, organization_id, project_id, source_type, source_id, transaction_date,
    idempotency_key, request_hash, posted_by
  ) values (
    v_batch_id, p_organization_id, v_sale.project_id, 'LIVESTOCK_SALE_RECOGNITION',
    v_recognition_id, p_control_transfer_date, 'gf024-sale-batch-' || v_recognition_id::text,
    v_hash, v_actor
  );
  insert into public.journal_lines(
    batch_id, organization_id, project_id, account_id, debit_minor_units, credit_minor_units,
    currency, party_id, transaction_date
  ) values
    (v_batch_id, p_organization_id, v_sale.project_id, v_receivable, v_total, 0,
     v_sale.currency, v_sale.buyer_party_id, p_control_transfer_date),
    (v_batch_id, p_organization_id, v_sale.project_id, v_revenue, 0, v_total,
     v_sale.currency, v_sale.buyer_party_id, p_control_transfer_date);

  insert into public.livestock_sale_recognitions(
    id, organization_id, project_id, sale_id, recognized_revenue_minor_units, currency,
    recognition_date, journal_batch_id, recognized_by, idempotency_key, request_hash
  ) values (
    v_recognition_id, p_organization_id, v_sale.project_id, p_sale_id, v_total,
    v_sale.currency, p_control_transfer_date, v_batch_id, v_actor,
    trim(p_idempotency_key), v_hash
  );

  update public.livestock_sales
     set status = 'CONTROL_TRANSFERRED',
         control_transfer_date = p_control_transfer_date,
         control_transfer_evidence_reference = trim(p_evidence_reference),
         control_transferred_by = v_actor, control_transferred_at = now(),
         transfer_idempotency_key = trim(p_idempotency_key), transfer_request_hash = v_hash
   where id = p_sale_id;

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_SALE_RECOGNIZED', 'livestock_sale_recognition',
    v_recognition_id,
    jsonb_build_object('project_id', v_sale.project_id, 'sale_id', p_sale_id,
      'journal_batch_id', v_batch_id, 'recognized_revenue_minor_units', v_total,
      'currency', v_sale.currency, 'physical_issue', 'SALE_OUT', 'cogs_effect', 'NONE'));
  return v_recognition_id;
end $function$;

CREATE OR REPLACE FUNCTION public.recognize_property_rental_income(p_organization_id uuid, p_project_id uuid, p_property_asset_id uuid, p_tenant_party_id uuid, p_contract_reference text, p_rental_period_start date, p_rental_period_end date, p_amount_minor_units bigint, p_currency text, p_recognition_date date, p_evidence_reference text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid:=auth.uid(); v_hash text; v_business_key text; v_existing record; v_latest record;
  v_project_currency text; v_recognition_id uuid:=gen_random_uuid(); v_batch_id uuid:=gen_random_uuid();
  v_receivable uuid; v_revenue uuid; v_revision integer; v_replaces uuid; v_state text;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  if p_contract_reference is null or char_length(trim(p_contract_reference)) not between 2 and 160 then raise exception 'rental contract reference required'; end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then raise exception 'rental evidence required'; end if;
  if p_rental_period_start is null or p_rental_period_end is null or p_rental_period_end<p_rental_period_start then raise exception 'invalid rental period'; end if;
  if p_amount_minor_units is null or p_amount_minor_units<=0 then raise exception 'rental amount must be positive'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'invalid rental currency'; end if;
  if p_recognition_date is null or p_recognition_date<p_rental_period_start or p_recognition_date>public.org_today(p_organization_id) then raise exception 'rental recognition date must be effective and not precede the rental period'; end if;

  select reporting_currency into v_project_currency from public.investment_projects
  where id=p_project_id and organization_id=p_organization_id and sector='REAL_ESTATE';
  if v_project_currency is null then raise exception 'real-estate project not found'; end if;
  if p_currency<>v_project_currency then raise exception 'rental currency must match project reporting currency'; end if;
  if not exists(select 1 from public.property_assets where id=p_property_asset_id
    and organization_id=p_organization_id and project_id=p_project_id) then
    raise exception 'rental property not found in project';
  end if;
  v_state:=public.s3_current_property_state(p_property_asset_id);
  if v_state is distinct from 'HELD' then raise exception 'rental income requires a property in HELD state'; end if;
  if not exists(select 1 from public.parties where id=p_tenant_party_id and organization_id=p_organization_id) then
    raise exception 'rental counterparty not found';
  end if;

  v_business_key:=public.r5_sha256(jsonb_build_object(
    'property_asset_id',p_property_asset_id,'tenant_party_id',p_tenant_party_id,
    'contract_reference',lower(trim(p_contract_reference)),
    'rental_period_start',p_rental_period_start,'rental_period_end',p_rental_period_end
  )::text);
  v_hash:=public.r5_sha256(jsonb_build_object(
    'project_id',p_project_id,'property_asset_id',p_property_asset_id,'tenant_party_id',p_tenant_party_id,
    'contract_reference',trim(p_contract_reference),'rental_period_start',p_rental_period_start,
    'rental_period_end',p_rental_period_end,'amount_minor_units',p_amount_minor_units,
    'currency',p_currency,'recognition_date',p_recognition_date,
    'evidence_reference',trim(p_evidence_reference)
  )::text);

  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':r5-rental-recognize:'||trim(p_idempotency_key),0));
  select * into v_existing from public.property_rental_income_recognitions
  where organization_id=p_organization_id and idempotency_key=trim(p_idempotency_key);
  if found then
    if v_existing.request_hash<>v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':r5-rental-business:'||v_business_key,0));
  select r.* into v_latest from public.property_rental_income_recognitions r
  where r.organization_id=p_organization_id and r.business_key_hash=v_business_key
  order by r.revision_no desc limit 1;
  if found then
    if not exists(select 1 from public.journal_batches rb where rb.reversal_of_batch_id=v_latest.journal_batch_id) then
      raise exception 'active rental recognition already exists for this contract period';
    end if;
    v_revision:=v_latest.revision_no+1; v_replaces:=v_latest.id;
  else
    v_revision:=1; v_replaces:=null;
  end if;

  select id into v_receivable from public.semantic_accounts where role='CUSTOMER_RECEIVABLE';
  select id into v_revenue from public.semantic_accounts where role='REAL_ESTATE_RENTAL_REVENUE';
  insert into public.journal_batches(
    id,organization_id,project_id,source_type,source_id,transaction_date,idempotency_key,request_hash,posted_by
  ) values(
    v_batch_id,p_organization_id,p_project_id,'PROPERTY_RENTAL_RECOGNITION',v_recognition_id,
    p_recognition_date,'r5-rental-recognition-batch-'||v_recognition_id::text,v_hash,v_actor
  );
  insert into public.journal_lines(
    batch_id,organization_id,project_id,account_id,debit_minor_units,credit_minor_units,
    currency,party_id,transaction_date
  ) values
    (v_batch_id,p_organization_id,p_project_id,v_receivable,p_amount_minor_units,0,p_currency,p_tenant_party_id,p_recognition_date),
    (v_batch_id,p_organization_id,p_project_id,v_revenue,0,p_amount_minor_units,p_currency,p_tenant_party_id,p_recognition_date);
  insert into public.property_rental_income_recognitions(
    id,organization_id,project_id,property_asset_id,tenant_party_id,contract_reference,
    rental_period_start,rental_period_end,recognized_amount_minor_units,currency,recognition_date,
    evidence_reference,journal_batch_id,business_key_hash,revision_no,replaces_recognition_id,
    recognized_by,idempotency_key,request_hash
  ) values(
    v_recognition_id,p_organization_id,p_project_id,p_property_asset_id,p_tenant_party_id,
    trim(p_contract_reference),p_rental_period_start,p_rental_period_end,p_amount_minor_units,p_currency,
    p_recognition_date,trim(p_evidence_reference),v_batch_id,v_business_key,v_revision,v_replaces,
    v_actor,trim(p_idempotency_key),v_hash
  );
  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,payload)
  values(p_organization_id,v_actor,'PROPERTY_RENTAL_INCOME_RECOGNIZED','property_rental_income_recognition',v_recognition_id,
    jsonb_build_object('project_id',p_project_id,'property_asset_id',p_property_asset_id,
      'tenant_party_id',p_tenant_party_id,'rental_period_start',p_rental_period_start,
      'rental_period_end',p_rental_period_end,'amount_minor_units',p_amount_minor_units,
      'currency',p_currency,'journal_batch_id',v_batch_id,'revision_no',v_revision));
  return v_recognition_id;
end $function$;

CREATE OR REPLACE FUNCTION public.recognize_property_sale(p_organization_id uuid, p_disposition_id uuid, p_recognition_date date, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid:=auth.uid(); v_disp record; v_existing record; v_hash text;
  v_recognition_id uuid:=gen_random_uuid(); v_batch_id uuid:=gen_random_uuid();
  v_receivable uuid; v_revenue uuid; v_cost_of_sale uuid; v_wip uuid;
  v_carrying bigint; v_source_count bigint;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  if p_recognition_date is null or p_recognition_date>public.org_today(p_organization_id) then raise exception 'recognition date must be effective'; end if;
  select encode(extensions.digest(jsonb_build_object('disposition_id',p_disposition_id,'recognition_date',p_recognition_date)::text,'sha256'),'hex') into v_hash;
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':s4-sale-recognize:'||trim(p_idempotency_key),0));
  select * into v_existing from public.property_sale_recognitions
  where organization_id=p_organization_id and idempotency_key=trim(p_idempotency_key);
  if found then
    if v_existing.disposition_id<>p_disposition_id or v_existing.request_hash<>v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;
  select * into v_disp from public.property_dispositions
  where id=p_disposition_id and organization_id=p_organization_id for update;
  if not found then raise exception 'disposition not found'; end if;
  if v_disp.status<>'CONTROL_TRANSFERRED' then raise exception 'sale recognition requires confirmed control transfer'; end if;
  if p_recognition_date<v_disp.control_transfer_date then raise exception 'recognition cannot precede control transfer'; end if;
  if public.s3_current_property_state(v_disp.property_asset_id)<>'EXITING' then
    raise exception 'sale recognition requires the property to remain EXITING';
  end if;
  if exists(select 1 from public.property_sale_recognitions where disposition_id=p_disposition_id or property_asset_id=v_disp.property_asset_id) then
    raise exception 'property sale is already recognized';
  end if;

  select coalesce(sum(jl.debit_minor_units-jl.credit_minor_units),0),count(*)
    into v_carrying,v_source_count
  from public.property_cost_items pci
  join public.cost_obligations o on o.id=pci.cost_obligation_id and o.cost_treatment='CAPITALIZABLE_WIP'
  join public.journal_batches jb on jb.organization_id=o.organization_id
    and jb.source_type='COST_OBLIGATION' and jb.source_id=o.id
    and not exists(select 1 from public.journal_batches rb where rb.reversal_of_batch_id=jb.id)
  join public.journal_lines jl on jl.batch_id=jb.id and jl.obligation_id=o.id
  join public.semantic_accounts sa on sa.id=jl.account_id and sa.role='DEVELOPMENT_WIP'
  where pci.property_asset_id=v_disp.property_asset_id
    and pci.organization_id=p_organization_id and jl.currency=v_disp.currency;
  if v_source_count=0 or v_carrying<=0 then
    raise exception 'authoritative posted carrying cost cannot be derived for this property';
  end if;

  select id into v_receivable from public.semantic_accounts where role='CUSTOMER_RECEIVABLE';
  select id into v_revenue from public.semantic_accounts where role='REAL_ESTATE_SALE_REVENUE';
  select id into v_cost_of_sale from public.semantic_accounts where role='REAL_ESTATE_COST_OF_SALE';
  select id into v_wip from public.semantic_accounts where role='DEVELOPMENT_WIP';

  insert into public.journal_batches(
    id,organization_id,project_id,source_type,source_id,transaction_date,idempotency_key,request_hash,posted_by
  ) values(
    v_batch_id,p_organization_id,v_disp.project_id,'PROPERTY_SALE_RECOGNITION',v_recognition_id,
    p_recognition_date,'s4-sale-batch-'||v_recognition_id::text,v_hash,v_actor
  );
  insert into public.journal_lines(
    batch_id,organization_id,project_id,account_id,debit_minor_units,credit_minor_units,
    currency,party_id,transaction_date
  ) values
    (v_batch_id,p_organization_id,v_disp.project_id,v_receivable,v_disp.agreed_proceeds_minor_units,0,v_disp.currency,v_disp.buyer_party_id,p_recognition_date),
    (v_batch_id,p_organization_id,v_disp.project_id,v_revenue,0,v_disp.agreed_proceeds_minor_units,v_disp.currency,v_disp.buyer_party_id,p_recognition_date),
    (v_batch_id,p_organization_id,v_disp.project_id,v_cost_of_sale,v_carrying,0,v_disp.currency,null,p_recognition_date),
    (v_batch_id,p_organization_id,v_disp.project_id,v_wip,0,v_carrying,v_disp.currency,null,p_recognition_date);

  insert into public.property_sale_recognitions(
    id,organization_id,project_id,property_asset_id,disposition_id,
    recognized_proceeds_minor_units,carrying_cost_minor_units,currency,recognition_date,
    journal_batch_id,recognized_by,idempotency_key,request_hash
  ) values(
    v_recognition_id,p_organization_id,v_disp.project_id,v_disp.property_asset_id,p_disposition_id,
    v_disp.agreed_proceeds_minor_units,v_carrying,v_disp.currency,p_recognition_date,
    v_batch_id,v_actor,trim(p_idempotency_key),v_hash
  );

  insert into public.property_sale_carrying_cost_sources(
    organization_id,project_id,recognition_id,property_cost_item_id,obligation_id,
    journal_batch_id,journal_line_id,amount_minor_units,currency,policy_reference
  )
  select p_organization_id,v_disp.project_id,v_recognition_id,pci.id,o.id,jb.id,jl.id,
    jl.debit_minor_units-jl.credit_minor_units,jl.currency,pci.policy_reference
  from public.property_cost_items pci
  join public.cost_obligations o on o.id=pci.cost_obligation_id and o.cost_treatment='CAPITALIZABLE_WIP'
  join public.journal_batches jb on jb.organization_id=o.organization_id
    and jb.source_type='COST_OBLIGATION' and jb.source_id=o.id
    and not exists(select 1 from public.journal_batches rb where rb.reversal_of_batch_id=jb.id)
  join public.journal_lines jl on jl.batch_id=jb.id and jl.obligation_id=o.id
    and jl.debit_minor_units>jl.credit_minor_units
  join public.semantic_accounts sa on sa.id=jl.account_id and sa.role='DEVELOPMENT_WIP'
  where pci.property_asset_id=v_disp.property_asset_id
    and pci.organization_id=p_organization_id and jl.currency=v_disp.currency;

  if (select sum(amount_minor_units) from public.property_sale_carrying_cost_sources where recognition_id=v_recognition_id)<>v_carrying then
    raise exception 'carrying-cost provenance does not reconcile to derecognition';
  end if;
  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,payload)
  values(p_organization_id,v_actor,'PROPERTY_SALE_RECOGNIZED','property_sale_recognition',v_recognition_id,
    jsonb_build_object('project_id',v_disp.project_id,'property_asset_id',v_disp.property_asset_id,
      'disposition_id',p_disposition_id,'journal_batch_id',v_batch_id,
      'recognized_proceeds_minor_units',v_disp.agreed_proceeds_minor_units,
      'carrying_cost_minor_units',v_carrying,'currency',v_disp.currency));
  return v_recognition_id;
end $function$;

CREATE OR REPLACE FUNCTION public.record_project_decision(p_organization_id uuid, p_project_id uuid, p_title text, p_decision_text text, p_rationale text, p_decision_date date, p_evidence_reference text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid:=auth.uid(); v_id uuid:=gen_random_uuid(); v_hash text; v_existing record;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if not exists(select 1 from public.investment_projects p where p.id=p_project_id and p.organization_id=p_organization_id) then
    raise exception 'project not found';
  end if;
  if p_title is null or char_length(trim(p_title)) not between 3 and 160 then raise exception 'invalid decision title'; end if;
  if p_decision_text is null or char_length(trim(p_decision_text)) not between 3 and 4000 then raise exception 'invalid decision text'; end if;
  if p_rationale is not null and char_length(trim(p_rationale)) not between 3 and 4000 then raise exception 'invalid decision rationale'; end if;
  if p_decision_date is null or p_decision_date>public.org_today(p_organization_id) then raise exception 'decision date must be effective'; end if;
  if p_evidence_reference is null or char_length(trim(p_evidence_reference)) not between 3 and 200 then raise exception 'decision evidence reference required'; end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;

  v_hash:=encode(extensions.digest(
    p_project_id::text||'|'||trim(p_title)||'|'||trim(p_decision_text)||'|'||coalesce(trim(p_rationale),'')||'|'||
    p_decision_date::text||'|'||trim(p_evidence_reference),'sha256'),'hex');
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':r2-decision:'||trim(p_idempotency_key),0));
  select * into v_existing from public.project_decision_records
  where organization_id=p_organization_id and idempotency_key=trim(p_idempotency_key);
  if found then
    if v_existing.request_hash<>v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;

  insert into public.project_decision_records(
    id,organization_id,project_id,title,decision_text,rationale,decision_date,evidence_reference,
    recorded_by,idempotency_key,request_hash
  ) values(
    v_id,p_organization_id,p_project_id,trim(p_title),trim(p_decision_text),nullif(trim(p_rationale),''),
    p_decision_date,trim(p_evidence_reference),v_actor,trim(p_idempotency_key),v_hash
  );
  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,payload)
  values(p_organization_id,v_actor,'PROJECT_DECISION_RECORDED','project_decision_record',v_id,
    jsonb_build_object('project_id',p_project_id,'decision_date',p_decision_date,'evidence_reference',trim(p_evidence_reference)));
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.reverse_journal_batch(p_organization_id uuid, p_batch_id uuid, p_reason text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_batch record; v_reversal_id uuid; v_hash text; v_existing record;
  v_reason text; v_reversal_date date := public.org_today(p_organization_id);
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then
    raise exception 'idempotency key must be 8-120 characters';
  end if;
  v_reason := trim(coalesce(p_reason, ''));
  if char_length(v_reason) not between 3 and 500 then
    raise exception 'reversal reason must be 3-500 characters';
  end if;

  select encode(extensions.digest(
    p_batch_id::text || '|' || v_reason, 'sha256'), 'hex') into v_hash;

  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':reversal:' || trim(p_idempotency_key), 0));
  select * into v_existing
  from public.journal_batches
  where organization_id = p_organization_id
    and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_existing.request_hash <> v_hash
       or v_existing.source_type <> 'REVERSAL'
       or v_existing.source_id <> p_batch_id then
      raise exception 'idempotency key payload mismatch';
    end if;
    return v_existing.id;
  end if;

  select * into v_batch
  from public.journal_batches
  where id = p_batch_id and organization_id = p_organization_id
  for update;
  if not found then raise exception 'journal batch not found'; end if;
  if v_batch.source_type = 'REVERSAL' then
    raise exception 'a reversal batch cannot be reversed';
  end if;
  if exists (
    select 1 from public.journal_batches jb
    where jb.reversal_of_batch_id = p_batch_id
  ) then raise exception 'journal batch is already reversed'; end if;

  -- Downstream dependency rules (reversal order).
  if v_batch.source_type = 'COST_OBLIGATION' then
    if exists (
      select 1 from public.project_payments pp
      join public.journal_batches jb
        on jb.source_type = 'PAYMENT' and jb.source_id = pp.id
      where pp.obligation_id = v_batch.source_id
        and pp.organization_id = p_organization_id
        and not exists (
          select 1 from public.journal_batches rb
          where rb.reversal_of_batch_id = jb.id
        )
    ) then raise exception 'obligation has active payments; reverse payments first'; end if;
  end if;
  if v_batch.source_type = 'PAYMENT' then
    if exists (
      select 1 from public.reconciliation_matches m
      where m.payment_id = v_batch.source_id
        and m.organization_id = p_organization_id
        and m.voided_at is null
    ) then raise exception 'payment has an active reconciliation; void it first'; end if;
  end if;

  insert into public.journal_batches(
    organization_id, project_id, source_type, source_id, transaction_date,
    idempotency_key, request_hash, reversal_of_batch_id, posted_by
  ) values (
    p_organization_id, v_batch.project_id, 'REVERSAL', p_batch_id,
    v_reversal_date, trim(p_idempotency_key), v_hash, p_batch_id, v_actor
  ) returning id into v_reversal_id;

  -- Exact inverse of every original line, with the same dimensions.
  insert into public.journal_lines(
    batch_id, organization_id, project_id, account_id, debit_minor_units,
    credit_minor_units, currency, cash_account_id, obligation_id, party_id, transaction_date
  )
  select v_reversal_id, organization_id, project_id, account_id,
         credit_minor_units, debit_minor_units, currency,
         cash_account_id, obligation_id, party_id, v_reversal_date
  from public.journal_lines
  where batch_id = p_batch_id;

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'JOURNAL_BATCH_REVERSED', 'journal_batch', v_batch.id,
          jsonb_build_object('project_id', v_batch.project_id,
                             'reversal_batch_id', v_reversal_id,
                             'source_type', v_batch.source_type,
                             'reason', v_reason));
  return v_reversal_id;
end $function$;

CREATE OR REPLACE FUNCTION public.create_purchase_order(p_organization_id uuid, p_project_id uuid, p_internal_reference text, p_supplier_id uuid, p_source_purchase_request_id uuid, p_description text, p_expected_delivery_date date, p_currency text, p_commercial_reference text, p_lines jsonb, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
  v_hash text;
  v_existing record;
  v_line jsonb;
  v_quantity numeric;
  v_unit_price bigint;
  v_project_currency text;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  if p_internal_reference is null or char_length(trim(p_internal_reference)) not between 1 and 80 then raise exception 'invalid internal reference'; end if;
  if p_supplier_id is null or not exists (
    select 1 from public.procurement_suppliers s
    where s.id = p_supplier_id and s.organization_id = p_organization_id
      and s.status = 'ACTIVE' and s.party_id is not null
  ) then raise exception 'active financially linked supplier not found'; end if;
  select reporting_currency into v_project_currency
    from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;
  if v_project_currency is null then raise exception 'project not found'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'invalid currency'; end if;
  if p_currency <> v_project_currency then raise exception 'currency must match project currency'; end if;
  if p_commercial_reference is null or char_length(trim(p_commercial_reference)) not between 3 and 200 then
    raise exception 'commercial evidence reference is required';
  end if;
  if p_source_purchase_request_id is not null and not exists (
    select 1 from public.purchase_requests r
     where r.id = p_source_purchase_request_id and r.organization_id = p_organization_id
       and r.project_id = p_project_id and r.status = 'APPROVED'
  ) then raise exception 'source purchase request must belong to the same project and be approved'; end if;
  if p_expected_delivery_date is not null and p_expected_delivery_date < public.org_today(p_organization_id) then
    raise exception 'expected delivery date cannot be in the past';
  end if;
  if p_description is not null and char_length(trim(p_description)) > 2000 then raise exception 'invalid description'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'at least one order line is required'; end if;
  if jsonb_array_length(p_lines) > 50 then raise exception 'too many order lines'; end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    if (v_line->>'item_description') is null
       or char_length(trim(v_line->>'item_description')) not between 2 and 160 then raise exception 'invalid order line item description'; end if;
    begin
      v_quantity := (v_line->>'quantity')::numeric;
      v_unit_price := (v_line->>'unit_price_minor_units')::bigint;
    exception when others then
      raise exception 'invalid order line commercial amount';
    end;
    if v_quantity is null or v_quantity <= 0 then raise exception 'invalid order line quantity'; end if;
    if v_unit_price is null or v_unit_price <= 0 then raise exception 'invalid order line unit price'; end if;
    if v_quantity * v_unit_price <> trunc(v_quantity * v_unit_price) then
      raise exception 'order line amount must resolve to exact minor units';
    end if;
    if (v_line->>'unit') is null or char_length(trim(v_line->>'unit')) not between 1 and 20 then raise exception 'invalid order line unit'; end if;
  end loop;

  v_hash := encode(extensions.digest(
    p_project_id::text || '|' || trim(p_internal_reference) || '|' || p_supplier_id::text || '|'
    || coalesce(p_source_purchase_request_id::text, '') || '|' || coalesce(trim(p_description), '') || '|'
    || coalesce(p_expected_delivery_date::text, '') || '|' || p_currency || '|'
    || trim(p_commercial_reference) || '|' || p_lines::text, 'sha256'), 'hex');
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf025-po:' || trim(p_idempotency_key), 0));

  select * into v_existing from public.purchase_orders
   where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_existing.request_hash IS DISTINCT FROM v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;

  insert into public.purchase_orders(
    organization_id, project_id, internal_reference, supplier_id, source_purchase_request_id,
    description, expected_delivery_date, currency, commercial_reference,
    requested_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, trim(p_internal_reference), p_supplier_id, p_source_purchase_request_id,
    nullif(trim(p_description), ''), p_expected_delivery_date, p_currency, trim(p_commercial_reference),
    v_actor, trim(p_idempotency_key), v_hash
  ) returning id into v_id;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    insert into public.purchase_order_lines(
      organization_id, project_id, purchase_order_id, item_description, quantity, unit,
      unit_price_minor_units, notes
    ) values (
      p_organization_id, p_project_id, v_id, trim(v_line->>'item_description'),
      (v_line->>'quantity')::numeric, trim(v_line->>'unit'),
      (v_line->>'unit_price_minor_units')::bigint,
      nullif(trim(coalesce(v_line->>'notes','')), '')
    );
  end loop;

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'PURCHASE_ORDER_CREATED', 'purchase_order', v_id,
    jsonb_build_object('project_id', p_project_id, 'internal_reference', trim(p_internal_reference),
      'supplier_id', p_supplier_id, 'currency', p_currency,
      'commercial_total_minor_units', (select sum(line_amount_minor_units) from public.purchase_order_lines where purchase_order_id = v_id)));
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.gf027_validate_due_closure()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_item record; v_event record;
begin
  select * into v_item from public.livestock_health_due_items
   where id = new.due_item_id
     and organization_id = new.organization_id
     and project_id = new.project_id;
  if not found then raise exception 'livestock due item not found'; end if;

  if new.closed_on > public.org_today(new.organization_id) then
    raise exception 'a due closure date cannot be in the future';
  end if;

  if new.closure_kind = 'COMPLETED' and v_item.due_kind in ('VACCINATION', 'BOOSTER') then
    if new.health_event_id is null then
      raise exception 'completing a vaccination due item requires the vaccination event';
    end if;
    select * into v_event from public.livestock_health_events
     where id = new.health_event_id
       and organization_id = new.organization_id
       and project_id = new.project_id;
    if not found
       or v_event.event_type <> 'VACCINATION'
       or v_event.cohort_id <> v_item.cohort_id
       or (v_item.animal_id is not null and v_event.animal_id is distinct from v_item.animal_id) then
      raise exception 'a due closure must link a vaccination of the same Cohort';
    end if;
  end if;
  return new;
end $function$;
