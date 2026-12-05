-- ===========================================================================
-- Livestock feed and medicine inventory (GF-031).
--
-- The farm buys feed (bags), concentrate feed, medicine and vaccines (bottles)
-- and uses them every day. Until now a feed issue was a fact about a Cohort
-- with no stock behind it, and medicine had no stock at all. This migration
-- adds a stock ledger:
--
--   * an ITEM is something the farm keeps in stock: kind (feed, concentrate,
--     medicine, vaccine), unit (bag, kg, bottle), last purchase price, supplier
--     and a reorder level;
--   * a MOVEMENT is a fact: PURCHASE (in), CONSUMPTION (out, on a Cohort or on
--     one Animal) or ADJUSTMENT_OUT (out, damaged or counted short, no head);
--   * the BALANCE is never written anywhere. It is received minus issued,
--     computed by the view from the movements;
--   * a trigger takes a row lock on the item and refuses any out-movement that
--     is larger than the balance, so stock can never go negative, even for two
--     people issuing at the same time or for a direct insert;
--   * the price of an out-movement is the weighted average purchase price at
--     that moment, fixed on the row by the trigger, so the cost of what was fed
--     never changes when a later purchase is cheaper or dearer;
--   * coverage days = balance / average daily use over the last 14 days. It is
--     NULL (not a number) when nothing was used, because "never runs out" is
--     not a fact the farm has;
--   * actual feed and medicine cost per head = what the head used x unit price,
--     plus its share of what was issued to its Cohort as a whole.
--
-- This is an operational (memo) valuation. It posts no journal entry and moves
-- no cash. The purchase itself stays in procurement and finance; the existing
-- feed-issue costing (posted cost line attribution) is untouched.
--
-- Additive only. No existing table, function or view is changed.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Items.
-- ---------------------------------------------------------------------------
create table public.livestock_inventory_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  name text not null check (char_length(trim(name)) between 2 and 160),
  kind text not null check (kind in ('FEED','CONCENTRATE','MEDICINE','VACCINE')),
  unit text not null check (unit in ('BAG','KG','BOTTLE')),
  unit_price_minor_units bigint not null check (unit_price_minor_units > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  supplier_name text check (supplier_name is null or char_length(trim(supplier_name)) between 2 and 160),
  reorder_level numeric(18,3) not null default 0 check (reorder_level >= 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (id, organization_id, project_id),
  unique (organization_id, idempotency_key),
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict,
  -- Feed is counted in bags or kilograms, medicine and vaccines in bottles.
  constraint livestock_inventory_kind_unit check (
    (kind in ('FEED','CONCENTRATE') and unit in ('BAG','KG'))
    or (kind in ('MEDICINE','VACCINE') and unit = 'BOTTLE')
  )
);
create unique index livestock_inventory_items_name_idx
  on public.livestock_inventory_items(organization_id, project_id, lower(trim(name)));
create index livestock_inventory_items_project_idx
  on public.livestock_inventory_items(project_id, kind);

-- ---------------------------------------------------------------------------
-- 2. Movements. One row per fact, never edited, never deleted.
-- ---------------------------------------------------------------------------
create table public.livestock_inventory_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  item_id uuid not null,
  movement_kind text not null check (movement_kind in ('PURCHASE','CONSUMPTION','ADJUSTMENT_OUT')),
  quantity numeric(18,3) not null check (quantity > 0),
  -- PURCHASE: the price paid per unit. Out-movements: stamped by the trigger.
  unit_price_minor_units bigint not null check (unit_price_minor_units > 0),
  cohort_id uuid,
  animal_id uuid,
  supplier_name text check (supplier_name is null or char_length(trim(supplier_name)) between 2 and 160),
  effective_at timestamptz not null,
  note text check (note is null or char_length(trim(note)) between 2 and 500),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (id, organization_id, project_id),
  unique (organization_id, idempotency_key),
  foreign key (item_id, organization_id, project_id)
    references public.livestock_inventory_items(id, organization_id, project_id) on delete restrict,
  foreign key (cohort_id, organization_id, project_id)
    references public.livestock_cohorts(id, organization_id, project_id) on delete restrict,
  foreign key (animal_id, organization_id, project_id)
    references public.livestock_animals(id, organization_id, project_id) on delete restrict,
  constraint livestock_inventory_movement_shape check (
    case movement_kind
      when 'PURCHASE' then cohort_id is null and animal_id is null
      when 'CONSUMPTION' then cohort_id is not null
      else cohort_id is null and animal_id is null and note is not null
    end
  ),
  constraint livestock_inventory_supplier_on_purchase check (
    supplier_name is null or movement_kind = 'PURCHASE'
  )
);
create index livestock_inventory_movements_item_idx
  on public.livestock_inventory_movements(item_id, effective_at desc);
create index livestock_inventory_movements_cohort_idx
  on public.livestock_inventory_movements(cohort_id, animal_id) where cohort_id is not null;

-- ---------------------------------------------------------------------------
-- 3. The balance guard. This is the rule, not the screen.
--
-- Every insert locks the item row first, so two issues of the last bag cannot
-- both read "1 bag left". The out-movement price is the weighted average
-- purchase price (a bigint in minor units), and it is stamped here so a caller
-- cannot choose it.
-- ---------------------------------------------------------------------------
create function public.gf031_inventory_movement_guard() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_item public.livestock_inventory_items%rowtype;
  v_in numeric;
  v_out numeric;
  v_in_value numeric;
  v_balance numeric;
begin
  select * into v_item from public.livestock_inventory_items
   where id = new.item_id and organization_id = new.organization_id and project_id = new.project_id
   for update;
  if not found then raise exception 'inventory item not found'; end if;

  if new.effective_at > clock_timestamp() + interval '5 minutes' then
    raise exception 'inventory movement date cannot be in the future';
  end if;

  select coalesce(sum(quantity) filter (where movement_kind = 'PURCHASE'), 0),
         coalesce(sum(quantity) filter (where movement_kind <> 'PURCHASE'), 0),
         coalesce(sum(quantity * unit_price_minor_units) filter (where movement_kind = 'PURCHASE'), 0)
    into v_in, v_out, v_in_value
    from public.livestock_inventory_movements where item_id = new.item_id;
  v_balance := v_in - v_out;

  if new.movement_kind = 'PURCHASE' then
    return new;
  end if;

  if new.quantity > v_balance then
    raise exception 'inventory balance is not enough: balance % requested %', v_balance, new.quantity;
  end if;
  new.unit_price_minor_units := greatest(1, round(v_in_value / v_in)::bigint);
  return new;
end $$;
create trigger livestock_inventory_movement_guard
  before insert on public.livestock_inventory_movements
  for each row execute function public.gf031_inventory_movement_guard();

create function public.gf031_inventory_movement_immutable() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  raise exception 'inventory movements are immutable: record a new movement instead';
end $$;
create trigger livestock_inventory_movement_no_change
  before update or delete on public.livestock_inventory_movements
  for each row execute function public.gf031_inventory_movement_immutable();

-- Items: only price, supplier and reorder level move, through the commands.
create function public.gf031_inventory_item_guard() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  if tg_op = 'DELETE' then raise exception 'inventory items cannot be deleted'; end if;
  if (new.organization_id, new.project_id, new.name, new.kind, new.unit, new.currency, new.created_by, new.created_at)
     is distinct from
     (old.organization_id, old.project_id, old.name, old.kind, old.unit, old.currency, old.created_by, old.created_at) then
    raise exception 'inventory item identity is immutable';
  end if;
  return new;
end $$;
create trigger livestock_inventory_item_no_identity_change
  before update or delete on public.livestock_inventory_items
  for each row execute function public.gf031_inventory_item_guard();

-- ---------------------------------------------------------------------------
-- 4. Commands. Every one needs an active membership; creates are idempotent.
-- ---------------------------------------------------------------------------
create function public.create_livestock_inventory_item(
  p_organization_id uuid, p_project_id uuid, p_name text, p_kind text, p_unit text,
  p_unit_price_minor_units bigint, p_supplier_name text, p_reorder_level numeric,
  p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_hash text;
  v_row public.livestock_inventory_items%rowtype;
  v_id uuid := gen_random_uuid();
  v_currency text;
  v_kind text := upper(trim(coalesce(p_kind,'')));
  v_unit text := upper(trim(coalesce(p_unit,'')));
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(p_idempotency_key);
  v_hash := public.gf020_hash(p_project_id::text||'|'||trim(coalesce(p_name,''))||'|'||v_kind||'|'||v_unit||'|'||
    coalesce(p_unit_price_minor_units::text,'')||'|'||trim(coalesce(p_supplier_name,''))||'|'||coalesce(p_reorder_level::text,'0'));
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':gf031-item:'||trim(p_idempotency_key),0));
  select * into v_row from public.livestock_inventory_items
   where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if char_length(trim(coalesce(p_name,''))) not between 2 and 160 then raise exception 'invalid inventory item name'; end if;
  if v_kind not in ('FEED','CONCENTRATE','MEDICINE','VACCINE') then raise exception 'invalid inventory item kind'; end if;
  if v_unit not in ('BAG','KG','BOTTLE') then raise exception 'invalid inventory item unit'; end if;
  if (v_kind in ('FEED','CONCENTRATE') and v_unit = 'BOTTLE') or (v_kind in ('MEDICINE','VACCINE') and v_unit <> 'BOTTLE') then
    raise exception 'inventory item unit does not fit its kind';
  end if;
  if p_unit_price_minor_units is null or p_unit_price_minor_units <= 0 then raise exception 'inventory unit price must be positive'; end if;
  if p_reorder_level is null or p_reorder_level < 0 then raise exception 'inventory reorder level cannot be negative'; end if;
  if exists (select 1 from public.livestock_inventory_items i
              where i.organization_id = p_organization_id and i.project_id = p_project_id
                and lower(trim(i.name)) = lower(trim(p_name))) then
    raise exception 'inventory item name already exists';
  end if;
  select reporting_currency into v_currency from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;
  insert into public.livestock_inventory_items(
    id, organization_id, project_id, name, kind, unit, unit_price_minor_units, currency,
    supplier_name, reorder_level, created_by, idempotency_key, request_hash)
  values (v_id, p_organization_id, p_project_id, trim(p_name), v_kind, v_unit, p_unit_price_minor_units,
    v_currency, nullif(trim(p_supplier_name),''), p_reorder_level, v_actor, trim(p_idempotency_key), v_hash);
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_INVENTORY_ITEM_CREATED', 'livestock_inventory_item', v_id,
    jsonb_build_object('project_id', p_project_id, 'kind', v_kind, 'unit', v_unit,
      'unit_price_minor_units', p_unit_price_minor_units, 'monetary_effect', 'NONE'));
  return v_id;
end $$;

create function public.set_livestock_inventory_reorder_level(
  p_organization_id uuid, p_project_id uuid, p_item_id uuid, p_reorder_level numeric
) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if p_reorder_level is null or p_reorder_level < 0 then raise exception 'inventory reorder level cannot be negative'; end if;
  update public.livestock_inventory_items set reorder_level = p_reorder_level, updated_at = now()
   where id = p_item_id and organization_id = p_organization_id and project_id = p_project_id;
  if not found then raise exception 'inventory item not found'; end if;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_INVENTORY_REORDER_LEVEL_SET', 'livestock_inventory_item', p_item_id,
    jsonb_build_object('project_id', p_project_id, 'reorder_level', p_reorder_level, 'monetary_effect', 'NONE'));
end $$;

create function public.record_livestock_inventory_purchase(
  p_organization_id uuid, p_project_id uuid, p_item_id uuid, p_quantity numeric,
  p_unit_price_minor_units bigint, p_supplier_name text, p_effective_at timestamptz,
  p_note text, p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_hash text;
  v_row public.livestock_inventory_movements%rowtype;
  v_item public.livestock_inventory_items%rowtype;
  v_id uuid := gen_random_uuid();
  v_price bigint;
  v_supplier text := nullif(trim(coalesce(p_supplier_name,'')),'');
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(p_idempotency_key);
  v_hash := public.gf020_hash(p_project_id::text||'|PURCHASE|'||p_item_id::text||'|'||coalesce(p_quantity::text,'')||'|'||
    coalesce(p_unit_price_minor_units::text,'')||'|'||coalesce(v_supplier,'')||'|'||coalesce(p_effective_at::text,'')||'|'||
    coalesce(trim(p_note),''));
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':gf031-move:'||trim(p_idempotency_key),0));
  select * into v_row from public.livestock_inventory_movements
   where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  select * into v_item from public.livestock_inventory_items
   where id = p_item_id and organization_id = p_organization_id and project_id = p_project_id;
  if not found then raise exception 'inventory item not found'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'invalid inventory quantity'; end if;
  if p_effective_at is null then raise exception 'invalid inventory movement date'; end if;
  v_price := coalesce(p_unit_price_minor_units, v_item.unit_price_minor_units);
  if v_price <= 0 then raise exception 'inventory unit price must be positive'; end if;
  insert into public.livestock_inventory_movements(
    id, organization_id, project_id, item_id, movement_kind, quantity, unit_price_minor_units,
    supplier_name, effective_at, note, recorded_by, idempotency_key, request_hash)
  values (v_id, p_organization_id, p_project_id, p_item_id, 'PURCHASE', p_quantity, v_price,
    coalesce(v_supplier, v_item.supplier_name), p_effective_at, nullif(trim(p_note),''),
    v_actor, trim(p_idempotency_key), v_hash);
  -- The item keeps the latest purchase price and supplier as the default for
  -- the next purchase. Past issues keep the price they were stamped with.
  update public.livestock_inventory_items
     set unit_price_minor_units = v_price,
         supplier_name = coalesce(v_supplier, supplier_name),
         updated_at = now()
   where id = p_item_id;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_INVENTORY_PURCHASED', 'livestock_inventory_movement', v_id,
    jsonb_build_object('project_id', p_project_id, 'item_id', p_item_id, 'quantity', p_quantity,
      'unit_price_minor_units', v_price, 'monetary_effect', 'NONE'));
  return v_id;
end $$;

create function public.record_livestock_inventory_issue(
  p_organization_id uuid, p_project_id uuid, p_item_id uuid, p_cohort_id uuid, p_animal_id uuid,
  p_quantity numeric, p_effective_at timestamptz, p_note text, p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_hash text;
  v_row public.livestock_inventory_movements%rowtype;
  v_id uuid := gen_random_uuid();
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(p_idempotency_key);
  v_hash := public.gf020_hash(p_project_id::text||'|CONSUMPTION|'||p_item_id::text||'|'||coalesce(p_cohort_id::text,'')||'|'||
    coalesce(p_animal_id::text,'')||'|'||coalesce(p_quantity::text,'')||'|'||coalesce(p_effective_at::text,'')||'|'||
    coalesce(trim(p_note),''));
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':gf031-move:'||trim(p_idempotency_key),0));
  select * into v_row from public.livestock_inventory_movements
   where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if not exists (select 1 from public.livestock_inventory_items
                  where id = p_item_id and organization_id = p_organization_id and project_id = p_project_id) then
    raise exception 'inventory item not found';
  end if;
  if p_cohort_id is null then raise exception 'inventory issue needs a Cohort or an Animal'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'invalid inventory quantity'; end if;
  -- Active Cohort with heads on that date; the Animal, when given, belongs to it.
  perform public.gf023_validate_operational_target(
    p_organization_id, p_project_id, p_cohort_id, p_animal_id, p_effective_at, false);
  if p_animal_id is not null and exists (
       select 1 from public.livestock_animal_exits x
        where x.animal_id = p_animal_id and x.exit_on <= (p_effective_at at time zone 'UTC')::date
     ) then
    raise exception 'inventory cannot be issued to an Animal that already left the farm';
  end if;
  insert into public.livestock_inventory_movements(
    id, organization_id, project_id, item_id, movement_kind, quantity, unit_price_minor_units,
    cohort_id, animal_id, effective_at, note, recorded_by, idempotency_key, request_hash)
  values (v_id, p_organization_id, p_project_id, p_item_id, 'CONSUMPTION', p_quantity, 1,
    p_cohort_id, p_animal_id, p_effective_at, nullif(trim(p_note),''), v_actor, trim(p_idempotency_key), v_hash);
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_INVENTORY_ISSUED', 'livestock_inventory_movement', v_id,
    jsonb_build_object('project_id', p_project_id, 'item_id', p_item_id, 'cohort_id', p_cohort_id,
      'animal_id', p_animal_id, 'quantity', p_quantity, 'monetary_effect', 'NONE'));
  return v_id;
end $$;

create function public.record_livestock_inventory_adjustment(
  p_organization_id uuid, p_project_id uuid, p_item_id uuid, p_quantity numeric,
  p_effective_at timestamptz, p_note text, p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_hash text;
  v_row public.livestock_inventory_movements%rowtype;
  v_id uuid := gen_random_uuid();
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf023_require_idempotency_key(p_idempotency_key);
  v_hash := public.gf020_hash(p_project_id::text||'|ADJUSTMENT_OUT|'||p_item_id::text||'|'||coalesce(p_quantity::text,'')||'|'||
    coalesce(p_effective_at::text,'')||'|'||coalesce(trim(p_note),''));
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':gf031-move:'||trim(p_idempotency_key),0));
  select * into v_row from public.livestock_inventory_movements
   where organization_id = p_organization_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);
  if not exists (select 1 from public.livestock_inventory_items
                  where id = p_item_id and organization_id = p_organization_id and project_id = p_project_id) then
    raise exception 'inventory item not found';
  end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'invalid inventory quantity'; end if;
  if p_effective_at is null then raise exception 'invalid inventory movement date'; end if;
  if char_length(trim(coalesce(p_note,''))) < 2 then raise exception 'inventory adjustment needs a reason'; end if;
  insert into public.livestock_inventory_movements(
    id, organization_id, project_id, item_id, movement_kind, quantity, unit_price_minor_units,
    effective_at, note, recorded_by, idempotency_key, request_hash)
  values (v_id, p_organization_id, p_project_id, p_item_id, 'ADJUSTMENT_OUT', p_quantity, 1,
    p_effective_at, trim(p_note), v_actor, trim(p_idempotency_key), v_hash);
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_INVENTORY_ADJUSTED', 'livestock_inventory_movement', v_id,
    jsonb_build_object('project_id', p_project_id, 'item_id', p_item_id, 'quantity', p_quantity, 'monetary_effect', 'NONE'));
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Read models. Balance and coverage are computed here, from the movements.
-- ---------------------------------------------------------------------------
create view public.livestock_inventory_balance_read with (security_invoker=on) as
select
  i.id as item_id, i.organization_id, i.project_id, i.name, i.kind, i.unit,
  i.unit_price_minor_units, i.currency, i.supplier_name,
  i.reorder_level::text as reorder_level,
  coalesce(m.received, 0)::text as received_quantity,
  coalesce(m.issued, 0)::text as issued_quantity,
  (coalesce(m.received, 0) - coalesce(m.issued, 0))::text as balance,
  case when coalesce(m.received, 0) > 0
       then round(coalesce(m.received_value, 0) / m.received)::bigint end as average_cost_minor_units,
  case when coalesce(m.received, 0) > 0
       then round((coalesce(m.received, 0) - coalesce(m.issued, 0)) * (m.received_value / m.received))::bigint end
    as stock_value_minor_units,
  m.last_movement_at,
  case
    when coalesce(m.received, 0) - coalesce(m.issued, 0) <= 0 then 'OUT'
    when i.reorder_level > 0 and coalesce(m.received, 0) - coalesce(m.issued, 0) <= i.reorder_level then 'LOW'
    else 'OK'
  end as stock_status
from public.livestock_inventory_items i
left join lateral (
  select sum(quantity) filter (where movement_kind = 'PURCHASE') as received,
         sum(quantity) filter (where movement_kind <> 'PURCHASE') as issued,
         sum(quantity * unit_price_minor_units) filter (where movement_kind = 'PURCHASE') as received_value,
         max(effective_at) as last_movement_at
    from public.livestock_inventory_movements x where x.item_id = i.id
) m on true;

-- Days of cover: balance / average daily consumption over the last 14 days (or
-- over the days since the first consumption when that is shorter). NULL when
-- nothing was consumed in the window: the farm cannot say how long it lasts.
create view public.livestock_inventory_coverage_read with (security_invoker=on) as
select
  b.item_id, b.organization_id, b.project_id, b.name, b.kind, b.unit, b.balance, b.reorder_level,
  b.stock_status,
  u.daily_use::text as daily_use,
  case when b.balance::numeric <= 0 then 0
       when u.daily_use > 0 then floor(b.balance::numeric / u.daily_use)::integer end as days_left
from public.livestock_inventory_balance_read b
left join lateral (
  select sum(x.quantity)
         / greatest(1, least(14, (current_date - min(x.effective_at::date)) + 1)) as daily_use
    from public.livestock_inventory_movements x
   where x.item_id = b.item_id and x.movement_kind = 'CONSUMPTION'
     and x.effective_at >= (current_date - 13)::timestamptz
) u on true;

create view public.livestock_inventory_movements_read with (security_invoker=on) as
select
  x.id, x.organization_id, x.project_id, x.item_id, i.name as item_name, i.kind, i.unit,
  x.movement_kind, x.quantity::text as quantity, x.unit_price_minor_units,
  round(x.quantity * x.unit_price_minor_units)::bigint as value_minor_units,
  i.currency, x.cohort_id, c.cohort_reference, x.animal_id, a.identifier_value as animal_number,
  x.supplier_name, x.effective_at, x.note, x.recorded_at
from public.livestock_inventory_movements x
join public.livestock_inventory_items i
  on (i.id, i.organization_id, i.project_id) = (x.item_id, x.organization_id, x.project_id)
left join public.livestock_cohorts c
  on (c.id, c.organization_id, c.project_id) = (x.cohort_id, x.organization_id, x.project_id)
left join public.livestock_animals a
  on (a.id, a.organization_id, a.project_id) = (x.animal_id, x.organization_id, x.project_id);

-- Actual cost per Cohort: what was issued to it (to the batch or to any of its
-- heads) x the price fixed on each issue. Feed and medicine are kept apart.
create view public.livestock_cohort_inventory_cost_read with (security_invoker=on) as
select
  c.id as cohort_id, c.organization_id, c.project_id, c.cohort_reference,
  public.livestock_cohort_quantity_as_of(c.id, current_timestamp) as current_heads,
  coalesce(sum(round(x.quantity * x.unit_price_minor_units)) filter (where i.kind in ('FEED','CONCENTRATE')), 0)::bigint
    as feed_cost_minor_units,
  coalesce(sum(round(x.quantity * x.unit_price_minor_units)) filter (where i.kind in ('MEDICINE','VACCINE')), 0)::bigint
    as medicine_cost_minor_units,
  coalesce(sum(round(x.quantity * x.unit_price_minor_units)), 0)::bigint as total_cost_minor_units,
  min(i.currency) as currency
from public.livestock_cohorts c
left join public.livestock_inventory_movements x
  on (x.cohort_id, x.organization_id, x.project_id) = (c.id, c.organization_id, c.project_id)
 and x.movement_kind = 'CONSUMPTION'
left join public.livestock_inventory_items i
  on (i.id, i.organization_id, i.project_id) = (x.item_id, x.organization_id, x.project_id)
group by c.id, c.organization_id, c.project_id, c.cohort_reference;

-- Actual cost per head = what the head itself used + its share of what was
-- issued to the batch as a whole (divided by the heads in the batch now). The
-- share is an allocation, so it is reported apart from the direct cost. A cost
-- that cannot be computed (no heads left in the batch) is NULL, never zero.
create view public.livestock_head_inventory_cost_read with (security_invoker=on) as
with direct as (
  select x.animal_id,
         sum(round(x.quantity * x.unit_price_minor_units)) filter (where i.kind in ('FEED','CONCENTRATE')) as feed,
         sum(round(x.quantity * x.unit_price_minor_units)) filter (where i.kind in ('MEDICINE','VACCINE')) as medicine
    from public.livestock_inventory_movements x
    join public.livestock_inventory_items i
      on (i.id, i.organization_id, i.project_id) = (x.item_id, x.organization_id, x.project_id)
   where x.movement_kind = 'CONSUMPTION' and x.animal_id is not null
   group by x.animal_id
), batch as (
  select x.cohort_id,
         sum(round(x.quantity * x.unit_price_minor_units)) filter (where i.kind in ('FEED','CONCENTRATE')) as feed,
         sum(round(x.quantity * x.unit_price_minor_units)) filter (where i.kind in ('MEDICINE','VACCINE')) as medicine
    from public.livestock_inventory_movements x
    join public.livestock_inventory_items i
      on (i.id, i.organization_id, i.project_id) = (x.item_id, x.organization_id, x.project_id)
   where x.movement_kind = 'CONSUMPTION' and x.animal_id is null
   group by x.cohort_id
), heads as (
  select c.id as cohort_id, public.livestock_cohort_quantity_as_of(c.id, current_timestamp) as n
    from public.livestock_cohorts c
)
select
  a.id as animal_id, a.organization_id, a.project_id, a.identification_cohort_id as cohort_id,
  a.identifier_value as owner_number,
  coalesce(d.feed, 0)::bigint as feed_direct_minor_units,
  case when h.n > 0 then round(coalesce(b.feed, 0)::numeric / h.n)::bigint end as feed_batch_share_minor_units,
  coalesce(d.medicine, 0)::bigint as medicine_direct_minor_units,
  case when h.n > 0 then round(coalesce(b.medicine, 0)::numeric / h.n)::bigint end as medicine_batch_share_minor_units,
  case when h.n > 0
       then (coalesce(d.feed, 0) + coalesce(d.medicine, 0)
             + round((coalesce(b.feed, 0) + coalesce(b.medicine, 0))::numeric / h.n))::bigint
  end as total_inventory_cost_minor_units,
  (select p.reporting_currency from public.investment_projects p
    where p.id = a.project_id and p.organization_id = a.organization_id) as currency
from public.livestock_animals a
join heads h on h.cohort_id = a.identification_cohort_id
left join direct d on d.animal_id = a.id
left join batch b on b.cohort_id = a.identification_cohort_id
where a.identifier_type = 'OTHER';

-- ---------------------------------------------------------------------------
-- 6. Default-deny RLS and least-privilege grants.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['livestock_inventory_items', 'livestock_inventory_movements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_active_member(organization_id))', t || '_read', t);
    execute format('revoke all on public.%I from public,anon,authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

revoke all on
  public.livestock_inventory_balance_read, public.livestock_inventory_coverage_read,
  public.livestock_inventory_movements_read, public.livestock_cohort_inventory_cost_read,
  public.livestock_head_inventory_cost_read
from public, anon;
grant select on
  public.livestock_inventory_balance_read, public.livestock_inventory_coverage_read,
  public.livestock_inventory_movements_read, public.livestock_cohort_inventory_cost_read,
  public.livestock_head_inventory_cost_read
to authenticated;

revoke all on function
  public.gf031_inventory_movement_guard(), public.gf031_inventory_movement_immutable(),
  public.gf031_inventory_item_guard()
from public, anon, authenticated;

revoke all on function
  public.create_livestock_inventory_item(uuid,uuid,text,text,text,bigint,text,numeric,text),
  public.set_livestock_inventory_reorder_level(uuid,uuid,uuid,numeric),
  public.record_livestock_inventory_purchase(uuid,uuid,uuid,numeric,bigint,text,timestamptz,text,text),
  public.record_livestock_inventory_issue(uuid,uuid,uuid,uuid,uuid,numeric,timestamptz,text,text),
  public.record_livestock_inventory_adjustment(uuid,uuid,uuid,numeric,timestamptz,text,text)
from public, anon;
grant execute on function
  public.create_livestock_inventory_item(uuid,uuid,text,text,text,bigint,text,numeric,text),
  public.set_livestock_inventory_reorder_level(uuid,uuid,uuid,numeric),
  public.record_livestock_inventory_purchase(uuid,uuid,uuid,numeric,bigint,text,timestamptz,text,text),
  public.record_livestock_inventory_issue(uuid,uuid,uuid,uuid,uuid,numeric,timestamptz,text,text),
  public.record_livestock_inventory_adjustment(uuid,uuid,uuid,numeric,timestamptz,text,text)
to authenticated;

comment on table public.livestock_inventory_movements is
  'GF-031: stock ledger for feed and medicine. The balance is computed from these rows and is never stored. Out-movements cannot exceed the balance.';
comment on view public.livestock_head_inventory_cost_read is
  'GF-031: actual feed and medicine cost per head (own use x unit price + share of batch issues). Memo valuation, no journal entry.';
