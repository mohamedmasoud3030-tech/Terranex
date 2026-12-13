-- نظام إدارة مزرعة المواشي (مراعي) — المرحلة ٢: Supabase Postgres + Auth + RLS
-- شغّل هذا الملف بالكامل داخل SQL Editor في مشروع Supabase الخاص بك.

begin;

create schema if not exists marai_farm;
create schema if not exists marai_private;
revoke all on schema marai_farm, marai_private from public, anon, authenticated;
create table if not exists marai_private.farm_owner_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade
);
revoke all on marai_private.farm_owner_accounts from public, anon, authenticated;
grant usage on schema marai_farm to authenticated;


-- 1. الجداول الأساسية (المزرعة والمالك فقط)
create table if not exists marai_farm.farms (
  id uuid primary key,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.members (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  role text not null check (role = 'owner'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  unique (farm_id),
  unique (user_id)
);

create table if not exists marai_farm.settings (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  cow_gestation_days int not null default 283,
  buffalo_gestation_days int not null default 310,
  sheep_gestation_days int not null default 150,
  large_birth_alert_days int not null default 30,
  sheep_birth_alert_days int not null default 14,
  stalled_weight_min_days int not null default 14,
  stalled_cattle_min_adg_kg numeric not null default 0.3,
  stalled_sheep_min_adg_kg numeric not null default 0.08,
  currency text not null default 'ج.م',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

-- 2. العنابر والرؤوس والأوزان والصحة والولادات والعلف
create table if not exists marai_farm.barns (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  name text not null,
  species_focus text not null check (species_focus in ('cow', 'buffalo', 'sheep', 'mixed')),
  capacity int not null default 25,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.fattening_cycles (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  name text not null,
  barn_id uuid not null references marai_farm.barns(id),
  species text not null check (species in ('cow', 'buffalo', 'sheep')),
  start_date date not null,
  end_date date null,
  status text not null check (status in ('open', 'closed')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.traders (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  name text not null,
  phone text not null default '',
  type text not null check (type in ('supplier', 'buyer', 'both')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.animals (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  ear_tag text not null,
  species text not null check (species in ('cow', 'buffalo', 'sheep')),
  sex text not null check (sex in ('male', 'female')),
  purpose text not null check (purpose in ('fattening', 'breeding', 'general')),
  fattening_cycle_id uuid null references marai_farm.fattening_cycles(id),
  approx_birth_date date not null,
  source text not null check (source in ('purchase', 'born_on_farm')),
  barn_id uuid not null references marai_farm.barns(id),
  mother_id uuid null references marai_farm.animals(id),
  status text not null check (status in ('present', 'sold', 'dead', 'slaughtered')),
  entry_date date not null,
  exit_date date null,
  culling_flagged boolean not null default false,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create unique index if not exists idx_animals_farm_eartag_active
  on marai_farm.animals(farm_id, lower(ear_tag))
  where deleted_at is null;

create table if not exists marai_farm.animal_moves (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  animal_id uuid not null references marai_farm.animals(id) on delete cascade,
  from_barn_id uuid null references marai_farm.barns(id),
  to_barn_id uuid not null references marai_farm.barns(id),
  moved_at date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.animal_financials (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  animal_id uuid not null references marai_farm.animals(id) on delete cascade,
  purchase_price numeric not null default 0,
  sale_price numeric null,
  sale_date date null,
  sale_pricing_mode text null check (sale_pricing_mode in ('per_head', 'per_kg')),
  sale_weight_kg numeric null,
  price_per_kg numeric null,
  estimated_value numeric null,
  purchase_trader_id uuid null references marai_farm.traders(id),
  sale_trader_id uuid null references marai_farm.traders(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.weights (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  animal_id uuid not null references marai_farm.animals(id) on delete cascade,
  weight_kg numeric not null,
  measured_at date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.daily_checks (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  barn_id uuid not null references marai_farm.barns(id),
  check_date date not null,
  feed_status text not null check (feed_status in ('normal', 'abnormal')),
  water_status text not null check (water_status in ('normal', 'abnormal')),
  activity_status text not null check (activity_status in ('normal', 'abnormal')),
  behavior_status text not null check (behavior_status in ('normal', 'abnormal')),
  is_all_ok boolean not null default true,
  notes text not null default '',
  flagged_animal_id uuid null references marai_farm.animals(id),
  recorded_by text not null default 'المالك',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.health_events (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  animal_id uuid not null references marai_farm.animals(id) on delete cascade,
  event_date date not null,
  description text not null,
  treatment text not null,
  withdrawal_days int not null default 0,
  withdrawal_until date null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.abnormal_cases (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  daily_check_id uuid null references marai_farm.daily_checks(id),
  barn_id uuid not null references marai_farm.barns(id),
  animal_id uuid null references marai_farm.animals(id),
  status text not null check (status in ('reported', 'treated', 'follow_up', 'closed')),
  report_notes text not null default '',
  reported_at date not null,
  treatment_notes text not null default '',
  health_event_id uuid null references marai_farm.health_events(id),
  treated_at date null,
  follow_up_notes text not null default '',
  follow_up_at date null,
  closed_at date null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.expenses (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  animal_id uuid null references marai_farm.animals(id),
  barn_id uuid null references marai_farm.barns(id),
  health_event_id uuid null references marai_farm.health_events(id),
  category text not null check (category in ('feed', 'labor', 'electricity', 'treatment', 'other')),
  description text not null,
  amount numeric not null,
  expense_date date not null,
  period_start date null,
  period_end date null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.feed_items (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  name text not null,
  current_stock_kg numeric not null default 0,
  avg_cost_per_kg numeric not null default 0,
  reorder_threshold_kg numeric not null default 200,
  daily_ration_hint_kg numeric not null default 20,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.feed_purchases (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  feed_item_id uuid not null references marai_farm.feed_items(id),
  trader_id uuid null references marai_farm.traders(id),
  qty_kg numeric not null,
  total_cost numeric not null default 0,
  unit_cost_per_kg numeric not null default 0,
  purchase_date date not null,
  payment_mode text not null check (payment_mode in ('cash', 'credit')),
  paid_amount numeric not null default 0,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.feed_consumptions (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  feed_item_id uuid not null references marai_farm.feed_items(id),
  barn_id uuid not null references marai_farm.barns(id),
  fattening_cycle_id uuid null references marai_farm.fattening_cycles(id),
  qty_kg numeric not null,
  cost_per_kg numeric not null default 0,
  total_cost numeric not null default 0,
  consumption_date date not null,
  period_start date not null,
  period_end date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.breedings (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  animal_id uuid not null references marai_farm.animals(id) on delete cascade,
  insemination_date date not null,
  sire_info text not null default '',
  pregnancy_status text not null check (pregnancy_status in ('pending', 'confirmed', 'negative', 'born', 'aborted')),
  expected_birth_date date not null,
  actual_birth_date date null,
  outcome text null check (outcome in ('born', 'aborted')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.vaccinations (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  animal_id uuid null references marai_farm.animals(id),
  barn_id uuid null references marai_farm.barns(id),
  vaccine_name text not null,
  dose text not null default '',
  scheduled_date date not null,
  administered_date date null,
  status text not null check (status in ('scheduled', 'done', 'skipped')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.isolations (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  animal_id uuid not null references marai_farm.animals(id) on delete cascade,
  entry_date date not null,
  exit_date date null,
  reason text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.trader_transactions (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  trader_id uuid not null references marai_farm.traders(id),
  direction text not null check (direction in ('purchase_from_trader', 'sale_to_trader')),
  reference_type text not null check (reference_type in ('animal_batch', 'animal_single', 'feed_purchase')),
  reference_id uuid not null,
  transaction_date date not null,
  total_amount numeric not null,
  paid_amount numeric not null default 0,
  payment_mode text not null check (payment_mode in ('cash', 'credit')),
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.trader_payments (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  trader_id uuid not null references marai_farm.traders(id),
  direction text not null check (direction in ('paid_to_trader', 'received_from_trader')),
  amount numeric not null,
  payment_date date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.audit_logs (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  table_name text not null,
  record_id uuid not null,
  field_name text not null,
  old_value text not null,
  new_value text not null,
  reason text not null,
  edited_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists marai_farm.monthly_closings (
  id uuid primary key,
  farm_id uuid not null references marai_farm.farms(id) on delete cascade,
  month text not null,
  status text not null check (status in ('open', 'closed')),
  closed_at timestamptz null,
  snapshot_profit numeric null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

-- 3. دالة التحقق من ملكية المزرعة (Owner Only RLS)
create or replace function marai_farm.is_farm_owner(target_farm_id uuid)
returns boolean
language sql
security definer
stable
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from marai_farm.members m
    join marai_private.farm_owner_accounts allowed on allowed.user_id = m.user_id
    where m.farm_id = target_farm_id
      and m.user_id = auth.uid()
      and m.role = 'owner'
      and m.deleted_at is null
  );
$$;

-- 4. دالة إنشاء مزرعة وربط المالك عند أول دخول
create or replace function marai_farm.bootstrap_owner_farm(
  p_farm_id uuid default null,
  p_farm_name text default 'TerraNex',
  p_owner_name text default 'المالك'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_existing_farm_id uuid;
  v_farm_id uuid;
begin
  if v_uid is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  if not exists (select 1 from marai_private.farm_owner_accounts a where a.user_id = v_uid) then
    raise exception 'هذا الحساب غير معتمد لإدارة المزرعة' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  select m.farm_id into v_existing_farm_id
  from marai_farm.members m
  where m.user_id = v_uid
    and m.role = 'owner'
    and m.deleted_at is null
  limit 1;

  if v_existing_farm_id is not null then
    return v_existing_farm_id;
  end if;

  if p_farm_id is null or exists (select 1 from marai_farm.farms f where f.id = p_farm_id) then
    v_farm_id := gen_random_uuid();
  else
    v_farm_id := p_farm_id;
  end if;

  insert into marai_farm.farms (id, name)
  values (v_farm_id, coalesce(nullif(trim(p_farm_name), ''), 'TerraNex'));

  insert into marai_farm.members (id, farm_id, user_id, name, role)
  values (gen_random_uuid(), v_farm_id, v_uid, coalesce(nullif(trim(p_owner_name), ''), 'المالك'), 'owner')
  ;

  insert into marai_farm.settings (id, farm_id)
  select gen_random_uuid(), v_farm_id
  where not exists (select 1 from marai_farm.settings s where s.farm_id = v_farm_id);

  return v_farm_id;
end;
$$;

-- 5. تفعيل Row Level Security (RLS) على جميع الجداول
alter table marai_farm.farms enable row level security;
alter table marai_farm.members enable row level security;
alter table marai_farm.settings enable row level security;
alter table marai_farm.barns enable row level security;
alter table marai_farm.fattening_cycles enable row level security;
alter table marai_farm.traders enable row level security;
alter table marai_farm.animals enable row level security;
alter table marai_farm.animal_moves enable row level security;
alter table marai_farm.animal_financials enable row level security;
alter table marai_farm.weights enable row level security;
alter table marai_farm.daily_checks enable row level security;
alter table marai_farm.health_events enable row level security;
alter table marai_farm.abnormal_cases enable row level security;
alter table marai_farm.expenses enable row level security;
alter table marai_farm.feed_items enable row level security;
alter table marai_farm.feed_purchases enable row level security;
alter table marai_farm.feed_consumptions enable row level security;
alter table marai_farm.breedings enable row level security;
alter table marai_farm.vaccinations enable row level security;
alter table marai_farm.isolations enable row level security;
alter table marai_farm.trader_transactions enable row level security;
alter table marai_farm.trader_payments enable row level security;
alter table marai_farm.audit_logs enable row level security;
alter table marai_farm.monthly_closings enable row level security;

-- لا تُعدّل العضوية من التطبيق؛ الدالة المقيّدة وحدها تنشئها.
revoke all on all tables in schema marai_farm from public, anon, authenticated;
revoke all on all routines in schema marai_farm from public, anon, authenticated;
grant execute on function marai_farm.is_farm_owner(uuid) to authenticated;
grant execute on function marai_farm.bootstrap_owner_farm(uuid,text,text) to authenticated;
grant select on marai_farm.farms, marai_farm.members to authenticated;

-- سياسات farms و members
drop policy if exists farms_owner_all on marai_farm.farms;
create policy farms_owner_all on marai_farm.farms
  for select to authenticated using (marai_farm.is_farm_owner(id));

drop policy if exists members_owner_all on marai_farm.members;
create policy members_owner_all on marai_farm.members
  for select to authenticated using (user_id = auth.uid() and marai_farm.is_farm_owner(farm_id));

-- سياسات باقي الجداول المرتبطة بـ farm_id
do $$
declare
  tbl text;
  tables text[] := array[
    'settings', 'barns', 'fattening_cycles', 'traders', 'animals',
    'animal_moves', 'animal_financials', 'weights', 'daily_checks',
    'health_events', 'abnormal_cases', 'expenses', 'feed_items',
    'feed_purchases', 'feed_consumptions', 'breedings', 'vaccinations',
    'isolations', 'trader_transactions', 'trader_payments',
    'audit_logs', 'monthly_closings'
  ];
begin
  foreach tbl in array tables loop
    execute format('grant select, insert, update on marai_farm.%I to authenticated', tbl);
    execute format('drop policy if exists %I_owner_all on marai_farm.%I', tbl, tbl);
    execute format(
      'create policy %I_owner_all on marai_farm.%I for all to authenticated using (marai_farm.is_farm_owner(farm_id)) with check (marai_farm.is_farm_owner(farm_id))',
      tbl, tbl
    );
  end loop;
end $$;

commit;
