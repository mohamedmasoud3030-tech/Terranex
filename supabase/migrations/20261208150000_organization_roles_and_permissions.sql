-- Organization roles and database-enforced permissions.
--
-- Four roles, one vocabulary shared by memberships and invites:
--   OWNER        everything, including money, profit and owner-only commands.
--   MEMBER       office access: money and operations read, owner-only commands
--                unchanged (a MEMBER never gains an owner command by this file).
--   FARM_WORKER  farm operations: weight, feed, vaccination/health, births,
--                mortality, movement, closeout. No money and no profit.
--   VET          health only: vaccination, treatment, observation, withdrawal.
--                No weight, no feed, no money.
--
-- Enforcement is PostgreSQL, not the interface: a role gate on every financial
-- read policy, and write guards on the livestock and financial tables. The
-- application hides what a role cannot use; the database refuses it.

-- ---------------------------------------------------------------------------
-- 1. Role vocabulary
-- ---------------------------------------------------------------------------
alter table public.memberships drop constraint memberships_role_check;
alter table public.memberships add constraint memberships_role_check
  check (role in ('OWNER','MEMBER','FARM_WORKER','VET'));

alter table public.organization_invites drop constraint organization_invites_role_check;
alter table public.organization_invites add constraint organization_invites_role_check
  check (role in ('MEMBER','FARM_WORKER','VET'));

-- ---------------------------------------------------------------------------
-- 2. Role helpers
-- ---------------------------------------------------------------------------
create or replace function public.active_member_role(p_organization_id uuid)
returns text language sql stable security definer
set search_path=pg_catalog,public as $$
  select m.role
  from public.memberships m
  where m.organization_id = p_organization_id
    and m.user_id = auth.uid()
    and m.status = 'ACTIVE'
$$;
revoke all on function public.active_member_role(uuid) from public, anon;
grant execute on function public.active_member_role(uuid) to authenticated;

create or replace function public.has_org_role(p_organization_id uuid, p_roles text[])
returns boolean language sql stable security definer
set search_path=pg_catalog,public as $$
  select coalesce(public.active_member_role(p_organization_id) = any (p_roles), false)
$$;
revoke all on function public.has_org_role(uuid, text[]) from public, anon;
grant execute on function public.has_org_role(uuid, text[]) to authenticated;

-- Money, profit, invoices, capital and cash: owner and office member only.
create or replace function public.can_view_money(p_organization_id uuid)
returns boolean language sql stable security definer
set search_path=pg_catalog,public as $$
  select public.has_org_role(p_organization_id, array['OWNER','MEMBER']::text[])
$$;
revoke all on function public.can_view_money(uuid) from public, anon;
grant execute on function public.can_view_money(uuid) to authenticated;

-- Daily farm operations: owner, office member and farm worker.
create or replace function public.can_operate_livestock(p_organization_id uuid)
returns boolean language sql stable security definer
set search_path=pg_catalog,public as $$
  select public.has_org_role(p_organization_id, array['OWNER','MEMBER','FARM_WORKER']::text[])
$$;
revoke all on function public.can_operate_livestock(uuid) from public, anon;
grant execute on function public.can_operate_livestock(uuid) to authenticated;

-- Health records: every operational role, including the vet.
create or replace function public.can_record_health(p_organization_id uuid)
returns boolean language sql stable security definer
set search_path=pg_catalog,public as $$
  select public.has_org_role(p_organization_id, array['OWNER','MEMBER','FARM_WORKER','VET']::text[])
$$;
revoke all on function public.can_record_health(uuid) from public, anon;
grant execute on function public.can_record_health(uuid) to authenticated;

create or replace function public.require_money_access(p_organization_id uuid)
returns void language plpgsql stable security definer
set search_path=pg_catalog,public as $$
begin
  if not public.can_view_money(p_organization_id) then
    raise exception 'forbidden: money requires an owner or office member role';
  end if;
end $$;
revoke all on function public.require_money_access(uuid) from public, anon;
grant execute on function public.require_money_access(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Read gate: financial tables stop answering farm roles
--
-- Every existing SELECT policy on an organization-scoped table keeps its own
-- condition and gains `can_view_money`. The operational allowlist below stays
-- readable by every active member; everything else — ledgers, invoices, costs,
-- capital, distributions, results — is money and is withheld from FARM_WORKER
-- and VET. Deny is the default: a table added later without being listed here
-- is money until someone says otherwise.
-- ---------------------------------------------------------------------------
do $role_read_gate$
declare
  r record;
  v_rewritten integer := 0;
  v_operational text[] := array[
    'organizations','memberships','investment_projects',
    'livestock_sites','livestock_herds','livestock_cohorts','livestock_animals',
    'livestock_animal_memberships','livestock_weight_events','livestock_health_events',
    'livestock_health_due_items','livestock_health_due_closures','livestock_medicine_products',
    'livestock_reproduction_events','livestock_feed_items','livestock_feed_issues',
    'livestock_quantity_events','livestock_quantity_operations','livestock_cohort_movements',
    'livestock_cohort_lineage','livestock_cohort_current_placement',
    'livestock_cohort_initial_placements','livestock_cohort_state_history',
    'livestock_project_profiles',
    'farms','fields','storage_locations','input_items','input_lots','input_applications',
    'field_activities','harvest_events','harvest_lots','harvest_inventory_movements',
    'parties','party_roles'
  ];
begin
  for r in
    select c.relname as table_name, p.polname, pg_get_expr(p.polqual, p.polrelid) as using_expr
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and p.polcmd in ('r','*')
      and pg_get_expr(p.polqual, p.polrelid) is not null
      and pg_get_expr(p.polqual, p.polrelid) not like '%can_view_money%'
      and c.relname <> all (v_operational)
      and exists (
        select 1 from information_schema.columns col
        where col.table_schema = 'public'
          and col.table_name = c.relname
          and col.column_name = 'organization_id'
      )
    order by c.relname, p.polname
  loop
    execute format(
      'alter policy %I on public.%I using ((%s) and public.can_view_money(organization_id))',
      r.polname, r.table_name, r.using_expr
    );
    v_rewritten := v_rewritten + 1;
  end loop;
  if v_rewritten = 0 then
    raise exception 'role read gate rewrote no policy; the financial tables are not protected';
  end if;
  raise notice 'role read gate applied to % policies', v_rewritten;
end
$role_read_gate$;

-- ---------------------------------------------------------------------------
-- 4. Write guards
--
-- The commands are SECURITY DEFINER, so a role check inside the interface
-- would be the only defence. These triggers run on the tables themselves and
-- therefore hold for every write path, present and future. A system context
-- with no authenticated user (migrations, fixtures, service jobs) is not a
-- role and is left alone.
-- ---------------------------------------------------------------------------
create or replace function public.role_guard_livestock_operation()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public as $$
begin
  if auth.uid() is null then return new; end if;
  if not public.can_operate_livestock(new.organization_id) then
    raise exception 'forbidden: livestock operations require an owner, member or farm worker role';
  end if;
  return new;
end $$;

create or replace function public.role_guard_health_record()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public as $$
begin
  if auth.uid() is null then return new; end if;
  if not public.can_record_health(new.organization_id) then
    raise exception 'forbidden: health records require an owner, member, farm worker or vet role';
  end if;
  return new;
end $$;

create or replace function public.role_guard_money_write()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public as $$
begin
  if auth.uid() is null then return new; end if;
  if not public.can_view_money(new.organization_id) then
    raise exception 'forbidden: money writes require an owner or office member role';
  end if;
  return new;
end $$;

-- Trigger functions run as the table owner; no session role needs to call
-- them directly, and none may.
revoke all on function public.role_guard_livestock_operation() from public, anon, authenticated;
revoke all on function public.role_guard_health_record() from public, anon, authenticated;
revoke all on function public.role_guard_money_write() from public, anon, authenticated;

do $role_write_guards$
declare
  t text;
begin
  foreach t in array array[
    'livestock_cohorts','livestock_animals','livestock_weight_events','livestock_feed_issues',
    'livestock_quantity_events','livestock_reproduction_events','livestock_cohort_movements',
    'livestock_cohort_closeouts','livestock_sites','livestock_herds'
  ] loop
    -- Forward-upgrade replays apply this file to an older schema where a later
    -- slice's tables do not exist yet; a missing table is not an error here.
    if to_regclass(format('public.%I', t)) is null then continue; end if;
    execute format(
      'drop trigger if exists %I on public.%I', t || '_role_guard', t);
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function public.role_guard_livestock_operation()',
      t || '_role_guard', t);
  end loop;

  foreach t in array array[
    'livestock_health_events','livestock_health_due_items','livestock_health_due_closures',
    'livestock_medicine_products'
  ] loop
    -- Forward-upgrade replays apply this file to an older schema where a later
    -- slice's tables do not exist yet; a missing table is not an error here.
    if to_regclass(format('public.%I', t)) is null then continue; end if;
    execute format(
      'drop trigger if exists %I on public.%I', t || '_role_guard', t);
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function public.role_guard_health_record()',
      t || '_role_guard', t);
  end loop;

  foreach t in array array[
    'livestock_sales','livestock_sale_lines','livestock_sale_collections',
    'livestock_purchases','livestock_purchase_lines','livestock_cohort_cost_attributions',
    'customer_invoices','customer_invoice_collections','supplier_invoices',
    'supplier_invoice_lines','cost_obligations','project_cash_accounts'
  ] loop
    -- Forward-upgrade replays apply this file to an older schema where a later
    -- slice's tables do not exist yet; a missing table is not an error here.
    if to_regclass(format('public.%I', t)) is null then continue; end if;
    execute format(
      'drop trigger if exists %I on public.%I', t || '_role_guard', t);
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function public.role_guard_money_write()',
      t || '_role_guard', t);
  end loop;
end
$role_write_guards$;

-- ---------------------------------------------------------------------------
-- 5. Owner commands: invite a user with a role, and change a member's role
-- ---------------------------------------------------------------------------
create or replace function public.create_organization_role_invite(
  p_organization_id uuid,
  p_role text,
  p_note text,
  p_idempotency_key text
) returns text language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_role text := upper(trim(coalesce(p_role, '')));
  v_existing record;
  v_invite_id uuid := gen_random_uuid();
  v_token text;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if v_role not in ('MEMBER','FARM_WORKER','VET') then
    raise exception 'invalid organization role';
  end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then
    raise exception 'invalid idempotency key';
  end if;
  if p_note is not null and char_length(trim(p_note)) not between 1 and 200 then
    raise exception 'invalid invite note';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_organization_id::text || ':org-role-invite:' || trim(p_idempotency_key), 0));

  select * into v_existing from public.organization_invites
  where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_existing.role = v_role
      and v_existing.note is not distinct from nullif(trim(coalesce(p_note, '')), '') then
      -- The raw token is deliberately not recoverable; an empty return tells
      -- the caller this invite already exists.
      return '';
    end if;
    raise exception 'idempotency key payload mismatch';
  end if;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  insert into public.organization_invites(
    id, organization_id, token_hash, role, note, created_by, expires_at, idempotency_key
  ) values (
    v_invite_id, p_organization_id,
    encode(digest(v_token, 'sha256'), 'hex'),
    v_role, nullif(trim(coalesce(p_note, '')), ''), v_actor,
    now() + interval '7 days', trim(p_idempotency_key)
  );

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'ORGANIZATION_ROLE_INVITE_CREATED', 'organization_invite', v_invite_id,
    jsonb_build_object('role', v_role, 'note', nullif(trim(coalesce(p_note, '')), '')));
  return v_token;
end $$;
revoke all on function public.create_organization_role_invite(uuid, text, text, text) from public, anon;
grant execute on function public.create_organization_role_invite(uuid, text, text, text) to authenticated;

create or replace function public.set_organization_member_role(
  p_organization_id uuid,
  p_user_id uuid,
  p_role text
) returns void language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_role text := upper(trim(coalesce(p_role, '')));
  v_current text;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.s2_require_owner(p_organization_id);
  if v_role not in ('MEMBER','FARM_WORKER','VET') then
    raise exception 'invalid organization role';
  end if;
  if p_user_id = v_actor then
    raise exception 'an owner cannot change their own role';
  end if;
  select role into v_current from public.memberships
  where organization_id = p_organization_id and user_id = p_user_id
  for update;
  if not found then raise exception 'organization member not found'; end if;
  if v_current = 'OWNER' then
    raise exception 'an owner role is not changed here';
  end if;
  if v_current = v_role then return; end if;

  update public.memberships
    set role = v_role
  where organization_id = p_organization_id and user_id = p_user_id;

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'ORGANIZATION_MEMBER_ROLE_CHANGED', 'membership', p_user_id,
    jsonb_build_object('from_role', v_current, 'to_role', v_role));
end $$;
revoke all on function public.set_organization_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.set_organization_member_role(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. pgcrypto portability (hosted Supabase installs digest in `extensions`)
-- ---------------------------------------------------------------------------
do $role_invite_pgcrypto_compat$
declare
  v_pgcrypto_schema text;
  v_definition text;
  v_rewritten text;
  r record;
begin
  select n.nspname into v_pgcrypto_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto';
  if v_pgcrypto_schema is null then
    raise exception 'pgcrypto extension is required';
  end if;
  for r in
    select p.oid, p.oid::regprocedure::text as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('create_organization_role_invite')
      and p.prokind = 'f'
      and pg_get_functiondef(p.oid) ~ '(^|[^[:alnum:]_.])digest[[:space:]]*\('
    order by p.oid::regprocedure::text
  loop
    v_definition := pg_get_functiondef(r.oid);
    v_rewritten := regexp_replace(
      v_definition,
      '(^|[^[:alnum:]_.])digest[[:space:]]*\(',
      E'\\1' || quote_ident(v_pgcrypto_schema) || '.digest(',
      'g'
    );
    if v_rewritten = v_definition then
      raise exception 'failed to qualify pgcrypto digest in %', r.signature;
    end if;
    execute v_rewritten;
  end loop;
end
$role_invite_pgcrypto_compat$;
