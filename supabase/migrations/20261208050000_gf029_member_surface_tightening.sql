-- GF-029: close two member-level gaps found in the authenticated write surface.
--
-- 1. classify_project_cost and reverse_project_cost_classification let any
--    active member decide that an already-authorized cost is project overhead
--    or is excluded from the management result. Deciding what counts in the
--    result is an owner decision, so both now require the organization owner.
--
-- 2. update_cost_obligation_draft and delete_cost_obligation_draft had no
--    preparer check: any member could edit or delete a draft another member
--    prepared. They now accept the preparer or the organization owner only.
--
-- Behaviour is otherwise unchanged: same validation, same idempotency, same
-- audit events, same return values. No table, column or row is touched.

CREATE OR REPLACE FUNCTION public.classify_project_cost(p_organization_id uuid, p_project_id uuid, p_cost_obligation_id uuid, p_classification text, p_reason text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_hash text;
  v_id uuid;
  v_existing public.project_cost_classifications;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_classification not in ('PROJECT_OVERHEAD','EXCLUDED_FROM_MANAGEMENT_RESULT') then
    raise exception 'invalid cost classification';
  end if;
  if p_reason is null or char_length(trim(p_reason)) not between 3 and 500 then
    raise exception 'a classification reason between 3 and 500 characters is required';
  end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then
    raise exception 'invalid idempotency key';
  end if;

  -- Scope: EXPENSE treatment only. CAPITALIZABLE_WIP obligations post to
  -- DEVELOPMENT_WIP and reach the result through COGS derecognition at disposal;
  -- classifying them here would double count.
  if not exists (
    select 1
    from public.cost_obligation_position_read o
    where o.obligation_id = p_cost_obligation_id
      and o.organization_id = p_organization_id
      and o.project_id = p_project_id
      and o.status = 'AUTHORIZED'
      and o.is_reversed = false
      and o.cost_treatment = 'EXPENSE'
  ) then
    raise exception 'cost obligation is not an active EXPENSE obligation of this project';
  end if;

  v_hash := public.s6_command_request_hash(jsonb_build_object(
    'organization_id', p_organization_id,
    'project_id', p_project_id,
    'cost_obligation_id', p_cost_obligation_id,
    'classification', p_classification,
    'reason', trim(p_reason)
  ));

  select * into v_existing
  from public.project_cost_classifications
  where organization_id = p_organization_id
    and idempotency_key = trim(p_idempotency_key);

  if v_existing.id is not null then
    if v_existing.request_hash <> v_hash then
      raise exception 'idempotency key reuse with a different request';
    end if;
    return v_existing.id;
  end if;

  insert into public.project_cost_classifications (
    organization_id, project_id, cost_obligation_id, classification, reason,
    recorded_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, p_cost_obligation_id, p_classification, trim(p_reason),
    v_actor, trim(p_idempotency_key), v_hash
  ) returning id into v_id;

  insert into public.audit_events (
    organization_id, actor_id, event_type, entity_type, entity_id, payload
  ) values (
    p_organization_id, v_actor, 'PROJECT_COST_CLASSIFIED', 'project_cost_classification', v_id,
    jsonb_build_object(
      'project_id', p_project_id,
      'cost_obligation_id', p_cost_obligation_id,
      'classification', p_classification,
      'reason', trim(p_reason)
    )
  );

  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.reverse_project_cost_classification(p_organization_id uuid, p_project_id uuid, p_classification_id uuid, p_reason text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_hash text;
  v_id uuid;
  v_target public.project_cost_classifications;
  v_existing public.project_cost_classifications;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if p_reason is null or char_length(trim(p_reason)) not between 3 and 500 then
    raise exception 'a reversal reason between 3 and 500 characters is required';
  end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then
    raise exception 'invalid idempotency key';
  end if;

  select * into v_target
  from public.project_cost_classifications
  where id = p_classification_id
    and organization_id = p_organization_id
    and project_id = p_project_id;

  if v_target.id is null then raise exception 'cost classification not found'; end if;
  if v_target.reversal_of_classification_id is not null then
    raise exception 'a reversal row cannot itself be reversed';
  end if;
  if exists (
    select 1 from public.project_cost_classifications r
    where r.reversal_of_classification_id = v_target.id
  ) then
    raise exception 'cost classification is already reversed';
  end if;

  v_hash := public.s6_command_request_hash(jsonb_build_object(
    'organization_id', p_organization_id,
    'project_id', p_project_id,
    'reversal_of_classification_id', p_classification_id,
    'reason', trim(p_reason)
  ));

  select * into v_existing
  from public.project_cost_classifications
  where organization_id = p_organization_id
    and idempotency_key = trim(p_idempotency_key);

  if v_existing.id is not null then
    if v_existing.request_hash <> v_hash then
      raise exception 'idempotency key reuse with a different request';
    end if;
    return v_existing.id;
  end if;

  insert into public.project_cost_classifications (
    organization_id, project_id, cost_obligation_id, classification, reason,
    recorded_by, reversal_of_classification_id, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, v_target.cost_obligation_id, v_target.classification,
    trim(p_reason), v_actor, v_target.id, trim(p_idempotency_key), v_hash
  ) returning id into v_id;

  insert into public.audit_events (
    organization_id, actor_id, event_type, entity_type, entity_id, payload
  ) values (
    p_organization_id, v_actor, 'PROJECT_COST_CLASSIFICATION_REVERSED',
    'project_cost_classification', v_id,
    jsonb_build_object(
      'project_id', p_project_id,
      'reversed_classification_id', v_target.id,
      'cost_obligation_id', v_target.cost_obligation_id,
      'classification', v_target.classification,
      'reason', trim(p_reason)
    )
  );

  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.update_cost_obligation_draft(p_organization_id uuid, p_obligation_id uuid, p_party_id uuid, p_description text, p_amount_minor_units bigint, p_currency text, p_transaction_date date, p_cost_treatment text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_project uuid; v_project_currency text;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if not public.s2_is_owner(p_organization_id)
     and not exists (
       select 1 from public.cost_obligations o
       where o.id = p_obligation_id
         and o.organization_id = p_organization_id
         and o.prepared_by = v_actor
     ) then
    raise exception 'forbidden: only the preparer or the organization owner can edit a draft obligation';
  end if;
  if p_amount_minor_units is null or p_amount_minor_units <= 0 then
    raise exception 'obligation amount must be positive';
  end if;
  if p_cost_treatment not in ('EXPENSE','CAPITALIZABLE_WIP') then
    raise exception 'cost treatment must be EXPENSE or CAPITALIZABLE_WIP';
  end if;
  if p_description is null or char_length(trim(p_description)) not between 3 and 500 then
    raise exception 'description must be 3-500 characters';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'invalid currency'; end if;

  select project_id into v_project
  from public.cost_obligations
  where id = p_obligation_id and organization_id = p_organization_id;
  if v_project is null then raise exception 'obligation not found'; end if;
  select reporting_currency into v_project_currency
  from public.investment_projects
  where id = v_project and organization_id = p_organization_id;
  if p_currency <> v_project_currency then raise exception 'currency must match project currency'; end if;
  if not exists (
    select 1 from public.parties p
    where p.id = p_party_id and p.organization_id = p_organization_id
  ) then raise exception 'supplier party not found'; end if;

  update public.cost_obligations
     set party_id = p_party_id,
         description = trim(p_description),
         amount_minor_units = p_amount_minor_units,
         currency = p_currency,
         transaction_date = p_transaction_date,
         cost_treatment = p_cost_treatment
   where id = p_obligation_id and organization_id = p_organization_id
     and status = 'DRAFT';
  if not found then raise exception 'only a draft obligation can be updated'; end if;

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'OBLIGATION_DRAFT_UPDATED', 'cost_obligation', p_obligation_id,
          jsonb_build_object('project_id', v_project, 'party_id', p_party_id,
                             'amount_minor_units', p_amount_minor_units,
                             'currency', p_currency, 'cost_treatment', p_cost_treatment,
                             'transaction_date', p_transaction_date));
  return p_obligation_id;
end $function$;

CREATE OR REPLACE FUNCTION public.delete_cost_obligation_draft(p_organization_id uuid, p_obligation_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_project uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if not public.s2_is_owner(p_organization_id)
     and not exists (
       select 1 from public.cost_obligations o
       where o.id = p_obligation_id
         and o.organization_id = p_organization_id
         and o.prepared_by = v_actor
     ) then
    raise exception 'forbidden: only the preparer or the organization owner can delete a draft obligation';
  end if;
  select project_id into v_project
  from public.cost_obligations
  where id = p_obligation_id and organization_id = p_organization_id;
  if v_project is null then raise exception 'obligation not found'; end if;
  delete from public.cost_obligations
  where id = p_obligation_id and organization_id = p_organization_id
    and status = 'DRAFT';
  if not found then raise exception 'only a draft obligation can be deleted'; end if;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'OBLIGATION_DRAFT_DELETED', 'cost_obligation', p_obligation_id,
          jsonb_build_object('project_id', v_project));
  return p_obligation_id;
end $function$;
