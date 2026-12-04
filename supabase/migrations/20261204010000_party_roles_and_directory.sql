-- Party roles — the organization's own classification of who a party is:
-- feed supplier, customer, vet, transporter, other.
--
-- Until now a party's role was only *implied* by the flow that created it
-- (investor in terms/funding, supplier in procurement, customer in invoices),
-- so a livestock operator had no way to record a vet or a transporter at all,
-- and the party directory could only say "not used yet" for a party whose
-- relationship is real but not financial.
--
-- Roles recorded here are descriptive master data. Financial role facts keep
-- coming from their authoritative read models (project_participants, cost
-- obligations, customer invoices, supplier invoices) — this table never
-- recomputes money and never becomes a second source of a balance.
--
-- Writes stay behind command RPCs, exactly like the rest of the master data:
-- parties and party_roles carry no browser write policy.

-- 1. Idempotency for party creation, the same contract create_supplier uses:
--    one logical create owns one key, and a replay returns the same party
--    instead of a second one.
alter table public.parties add column if not exists idempotency_key text;
create unique index if not exists parties_org_idempotency_key
  on public.parties(organization_id, idempotency_key)
  where idempotency_key is not null;

-- 2. The role registry. One row per (party, role): a feed merchant that also
--    transports is a SUPPLIER and a TRANSPORTER, not a fourth kind of party.
create table if not exists public.party_roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  party_id uuid not null,
  role text not null check (role in ('SUPPLIER','CUSTOMER','VET','TRANSPORTER','OTHER')),
  created_at timestamptz not null default now(),
  unique (organization_id, party_id, role),
  foreign key (party_id, organization_id)
    references public.parties(id, organization_id) on delete cascade
);
create index if not exists party_roles_org_party_idx
  on public.party_roles(organization_id, party_id);

-- 3. Create a party together with its roles, atomically and idempotently.
--    Kept separate from create_party(uuid,text,text) rather than widening it,
--    so the existing callers (investors, procurement, customer invoices) keep
--    their exact contract and an overload cannot be mis-resolved.
create or replace function public.create_party_with_roles(
  p_organization_id uuid,
  p_legal_name text,
  p_party_type text,
  p_roles text[],
  p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
  v_hash text;
  v_existing record;
  v_roles text[];
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if p_legal_name is null or char_length(trim(p_legal_name)) not between 2 and 160 then
    raise exception 'invalid party name';
  end if;
  if p_party_type is null or p_party_type not in ('PERSON','ORGANIZATION') then
    raise exception 'invalid party type';
  end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 120 then
    raise exception 'invalid idempotency key';
  end if;

  select array_agg(distinct r order by r) into v_roles from unnest(coalesce(p_roles, '{}'::text[])) as r;
  if v_roles is null or cardinality(v_roles) = 0 then raise exception 'party roles required'; end if;
  if exists (
    select 1 from unnest(v_roles) as r
     where r not in ('SUPPLIER','CUSTOMER','VET','TRANSPORTER','OTHER')
  ) then raise exception 'invalid party role'; end if;

  v_hash := encode(digest(
    trim(p_legal_name) || '|' || p_party_type || '|' || array_to_string(v_roles, ','), 'sha256'), 'hex');
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':party-create:' || trim(p_idempotency_key), 0));

  select * into v_existing from public.parties
   where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_existing.legal_name is distinct from trim(p_legal_name)
       or v_existing.party_type is distinct from p_party_type then
      raise exception 'idempotency key payload mismatch';
    end if;
    if exists (
      select 1 from unnest(v_roles) as r
       where not exists (
         select 1 from public.party_roles pr
          where pr.organization_id = p_organization_id
            and pr.party_id = v_existing.id
            and pr.role = r
       )
    ) then raise exception 'idempotency key payload mismatch'; end if;
    return v_existing.id;
  end if;

  insert into public.parties(organization_id, legal_name, party_type, idempotency_key)
  values (p_organization_id, trim(p_legal_name), p_party_type, trim(p_idempotency_key))
  returning id into v_id;

  insert into public.party_roles(organization_id, party_id, role)
  select p_organization_id, v_id, r from unnest(v_roles) as r;

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'PARTY_CREATED', 'party', v_id,
    jsonb_build_object('legal_name', trim(p_legal_name), 'party_type', p_party_type, 'roles', v_roles));
  return v_id;
end $$;

-- 4. Edit a party's name, kind and roles in one command. Roles are replaced as
--    a set: the operator states the whole classification, so a removed role is
--    a real statement rather than an omission to be inferred.
create or replace function public.update_party(
  p_organization_id uuid,
  p_party_id uuid,
  p_legal_name text,
  p_party_type text,
  p_roles text[]
) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_roles text[];
  v_before text[];
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if not exists (
    select 1 from public.parties where id = p_party_id and organization_id = p_organization_id
  ) then raise exception 'party not found'; end if;
  if p_legal_name is null or char_length(trim(p_legal_name)) not between 2 and 160 then
    raise exception 'invalid party name';
  end if;
  if p_party_type is null or p_party_type not in ('PERSON','ORGANIZATION') then
    raise exception 'invalid party type';
  end if;

  select array_agg(distinct r order by r) into v_roles from unnest(coalesce(p_roles, '{}'::text[])) as r;
  if v_roles is null or cardinality(v_roles) = 0 then raise exception 'party roles required'; end if;
  if exists (
    select 1 from unnest(v_roles) as r
     where r not in ('SUPPLIER','CUSTOMER','VET','TRANSPORTER','OTHER')
  ) then raise exception 'invalid party role'; end if;

  select array_agg(role order by role) into v_before
    from public.party_roles
   where organization_id = p_organization_id and party_id = p_party_id;

  update public.parties
     set legal_name = trim(p_legal_name), party_type = p_party_type
   where id = p_party_id and organization_id = p_organization_id;

  delete from public.party_roles
   where organization_id = p_organization_id and party_id = p_party_id;
  insert into public.party_roles(organization_id, party_id, role)
  select p_organization_id, p_party_id, r from unnest(v_roles) as r;

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'PARTY_UPDATED', 'party', p_party_id,
    jsonb_build_object(
      'legal_name', trim(p_legal_name),
      'party_type', p_party_type,
      'roles_before', coalesce(v_before, '{}'::text[]),
      'roles_after', v_roles));
end $$;

-- 5. RLS / grants. Members read the classification; every write goes through
--    the two command RPCs above.
alter table public.party_roles enable row level security;
alter table public.party_roles force row level security;

drop policy if exists party_roles_read on public.party_roles;
create policy party_roles_read
  on public.party_roles for select to authenticated
  using (public.is_active_member(organization_id));

revoke all on public.party_roles from public,anon,authenticated;
grant select on public.party_roles to authenticated;

revoke all on function public.create_party_with_roles(uuid,text,text,text[],text) from public,anon;
revoke all on function public.update_party(uuid,uuid,text,text,text[]) from public,anon;
grant execute on function public.create_party_with_roles(uuid,text,text,text[],text),
  public.update_party(uuid,uuid,text,text,text[]) to authenticated;
