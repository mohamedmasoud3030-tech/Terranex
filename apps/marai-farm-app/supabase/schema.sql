-- نظام إدارة مزرعة المواشي (مراعي) — المرحلة ٢: Supabase Postgres + Auth + RLS
-- شغّل هذا الملف بالكامل داخل SQL Editor في مشروع Supabase الخاص بك.

create extension if not exists pgcrypto;

-- 1. الجداول الأساسية (المزرعة والمالك فقط)
create table if not exists public.farms (
  id uuid primary key,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.members (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  role text not null check (role = 'owner'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  unique (farm_id, user_id)
);

create table if not exists public.settings (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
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
create table if not exists public.barns (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  name text not null,
  species_focus text not null check (species_focus in ('cow', 'buffalo', 'sheep', 'mixed')),
  capacity int not null default 25,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.fattening_cycles (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  name text not null,
  barn_id uuid not null references public.barns(id),
  species text not null check (species in ('cow', 'buffalo', 'sheep')),
  start_date date not null,
  end_date date null,
  status text not null check (status in ('open', 'closed')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.traders (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  name text not null,
  phone text not null default '',
  type text not null check (type in ('supplier', 'buyer', 'both')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.animals (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  ear_tag text not null,
  species text not null check (species in ('cow', 'buffalo', 'sheep')),
  sex text not null check (sex in ('male', 'female')),
  purpose text not null check (purpose in ('fattening', 'breeding', 'general')),
  fattening_cycle_id uuid null references public.fattening_cycles(id),
  approx_birth_date date not null,
  source text not null check (source in ('purchase', 'born_on_farm')),
  barn_id uuid not null references public.barns(id),
  mother_id uuid null references public.animals(id),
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
  on public.animals(farm_id, lower(ear_tag))
  where deleted_at is null;

create table if not exists public.animal_moves (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  animal_id uuid not null references public.animals(id) on delete cascade,
  from_barn_id uuid null references public.barns(id),
  to_barn_id uuid not null references public.barns(id),
  moved_at date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.animal_financials (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  animal_id uuid not null references public.animals(id) on delete cascade,
  purchase_price numeric not null default 0,
  sale_price numeric null,
  sale_date date null,
  sale_pricing_mode text null check (sale_pricing_mode in ('per_head', 'per_kg')),
  sale_weight_kg numeric null,
  price_per_kg numeric null,
  estimated_value numeric null,
  purchase_trader_id uuid null references public.traders(id),
  sale_trader_id uuid null references public.traders(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.weights (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  animal_id uuid not null references public.animals(id) on delete cascade,
  weight_kg numeric not null,
  measured_at date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.daily_checks (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  barn_id uuid not null references public.barns(id),
  check_date date not null,
  feed_status text not null check (feed_status in ('normal', 'abnormal')),
  water_status text not null check (water_status in ('normal', 'abnormal')),
  activity_status text not null check (activity_status in ('normal', 'abnormal')),
  behavior_status text not null check (behavior_status in ('normal', 'abnormal')),
  is_all_ok boolean not null default true,
  notes text not null default '',
  flagged_animal_id uuid null references public.animals(id),
  recorded_by text not null default 'المالك',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.health_events (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  animal_id uuid not null references public.animals(id) on delete cascade,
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

create table if not exists public.abnormal_cases (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  daily_check_id uuid null references public.daily_checks(id),
  barn_id uuid not null references public.barns(id),
  animal_id uuid null references public.animals(id),
  status text not null check (status in ('reported', 'treated', 'follow_up', 'closed')),
  report_notes text not null default '',
  reported_at date not null,
  treatment_notes text not null default '',
  health_event_id uuid null references public.health_events(id),
  treated_at date null,
  follow_up_notes text not null default '',
  follow_up_at date null,
  closed_at date null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.expenses (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  animal_id uuid null references public.animals(id),
  barn_id uuid null references public.barns(id),
  health_event_id uuid null references public.health_events(id),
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

create table if not exists public.feed_items (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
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

create table if not exists public.feed_purchases (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  feed_item_id uuid not null references public.feed_items(id),
  trader_id uuid null references public.traders(id),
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

create table if not exists public.feed_consumptions (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  feed_item_id uuid not null references public.feed_items(id),
  barn_id uuid not null references public.barns(id),
  fattening_cycle_id uuid null references public.fattening_cycles(id),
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

create table if not exists public.breedings (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  animal_id uuid not null references public.animals(id) on delete cascade,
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

create table if not exists public.vaccinations (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  animal_id uuid null references public.animals(id),
  barn_id uuid null references public.barns(id),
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

create table if not exists public.isolations (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  animal_id uuid not null references public.animals(id) on delete cascade,
  entry_date date not null,
  exit_date date null,
  reason text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.trader_transactions (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  trader_id uuid not null references public.traders(id),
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

create table if not exists public.trader_payments (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  trader_id uuid not null references public.traders(id),
  direction text not null check (direction in ('paid_to_trader', 'received_from_trader')),
  amount numeric not null,
  payment_date date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.audit_logs (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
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

create table if not exists public.monthly_closings (
  id uuid primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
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
create or replace function public.is_farm_owner(target_farm_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.members m
    where m.farm_id = target_farm_id
      and m.user_id = auth.uid()
      and m.role = 'owner'
      and m.deleted_at is null
  );
$$;

-- 4. دالة إنشاء مزرعة وربط المالك عند أول دخول
create or replace function public.bootstrap_owner_farm(
  p_farm_id uuid default null,
  p_farm_name text default 'مزرعة مراعي',
  p_owner_name text default 'المالك'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_existing_farm_id uuid;
  v_farm_id uuid;
begin
  if v_uid is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  select m.farm_id into v_existing_farm_id
  from public.members m
  where m.user_id = v_uid
    and m.role = 'owner'
    and m.deleted_at is null
  limit 1;

  if v_existing_farm_id is not null then
    return v_existing_farm_id;
  end if;

  if p_farm_id is null or exists (select 1 from public.farms f where f.id = p_farm_id) then
    v_farm_id := gen_random_uuid();
  else
    v_farm_id := p_farm_id;
  end if;

  insert into public.farms (id, name)
  values (v_farm_id, coalesce(nullif(trim(p_farm_name), ''), 'مزرعة مراعي'));

  insert into public.members (id, farm_id, user_id, name, role)
  values (gen_random_uuid(), v_farm_id, v_uid, coalesce(nullif(trim(p_owner_name), ''), 'المالك'), 'owner')
  on conflict (farm_id, user_id) do nothing;

  insert into public.settings (id, farm_id)
  select gen_random_uuid(), v_farm_id
  where not exists (select 1 from public.settings s where s.farm_id = v_farm_id);

  return v_farm_id;
end;
$$;

-- 5. تفعيل Row Level Security (RLS) على جميع الجداول
alter table public.farms enable row level security;
alter table public.members enable row level security;
alter table public.settings enable row level security;
alter table public.barns enable row level security;
alter table public.fattening_cycles enable row level security;
alter table public.traders enable row level security;
alter table public.animals enable row level security;
alter table public.animal_moves enable row level security;
alter table public.animal_financials enable row level security;
alter table public.weights enable row level security;
alter table public.daily_checks enable row level security;
alter table public.health_events enable row level security;
alter table public.abnormal_cases enable row level security;
alter table public.expenses enable row level security;
alter table public.feed_items enable row level security;
alter table public.feed_purchases enable row level security;
alter table public.feed_consumptions enable row level security;
alter table public.breedings enable row level security;
alter table public.vaccinations enable row level security;
alter table public.isolations enable row level security;
alter table public.trader_transactions enable row level security;
alter table public.trader_payments enable row level security;
alter table public.audit_logs enable row level security;
alter table public.monthly_closings enable row level security;

-- سياسات farms و members
drop policy if exists farms_owner_all on public.farms;
create policy farms_owner_all on public.farms
  for all using (public.is_farm_owner(id))
  with check (public.is_farm_owner(id));

drop policy if exists members_owner_all on public.members;
create policy members_owner_all on public.members
  for all using (user_id = auth.uid() or public.is_farm_owner(farm_id))
  with check (user_id = auth.uid());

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
    execute format('drop policy if exists %I_owner_all on public.%I', tbl, tbl);
    execute format(
      'create policy %I_owner_all on public.%I for all using (public.is_farm_owner(farm_id)) with check (public.is_farm_owner(farm_id))',
      tbl, tbl
    );
  end loop;
end $$;
