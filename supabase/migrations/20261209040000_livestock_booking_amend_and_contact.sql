-- GF-030b — the customer's contact details on a booking, and amending a booking
-- before any meat is allocated to it.
--
-- Two things the owner asked for after using the workflow (Dec 5), both
-- additive on top of GF-030:
--
--   1. Contact: the customer's mobile and address are stored on the booking,
--      optional, and read back through livestock_slaughter_bookings_read so the
--      bookings screen, the search layer, the receipt and the invoice all read
--      them from one place. Nothing is copied to another table.
--
--   2. Amendment: a booking can be corrected after it was created — portion,
--      pricing basis, price, deposit, the wanted date, and the contact details.
--      The moment a slaughter gives the booking meat the terms freeze: the only
--      way out then is cancel, which already records the deposit decision and
--      returns the meat to available stock. Every amendment writes a row with
--      the values before and after, who did it and why, so the paper trail the
--      farm needs exists.
--
-- The wanted date is new and separate from the booking date: the farm still
-- keeps no promised delivery date, so the "late" rule elsewhere (booked seven
-- days ago and still waiting) is untouched. This column is what the customer
-- asked for.
--
-- No money moves here and no journal entry is posted.

-- ---------------------------------------------------------------------------
-- 1. Contact details on the booking.
-- ---------------------------------------------------------------------------
alter table public.livestock_slaughter_bookings
  add column if not exists customer_phone text
    check (customer_phone is null or customer_phone ~ '^\+?[0-9]{8,15}$'),
  add column if not exists customer_address text
    check (customer_address is null or char_length(trim(customer_address)) between 2 and 300),
  add column if not exists wanted_on date;

alter table public.livestock_slaughter_bookings
  drop constraint if exists livestock_booking_wanted_after_booked;
alter table public.livestock_slaughter_bookings
  add constraint livestock_booking_wanted_after_booked
    check (wanted_on is null or wanted_on >= booked_on);

create index if not exists livestock_slaughter_bookings_phone_idx
  on public.livestock_slaughter_bookings (organization_id, project_id, customer_phone);

-- ---------------------------------------------------------------------------
-- 1b. One shape for the customer's mobile.
--
--    The screen checks the number too, but the column is what a search reads,
--    so the database writes the same form every time: an Egyptian mobile as the
--    local 11 digits (01012345678), a number abroad with its country code
--    (+447911123456). Anything else is not a number and is refused by the
--    command that writes it.
-- ---------------------------------------------------------------------------
create or replace function public.gf030_normalize_customer_phone(p_raw text) returns text
language plpgsql immutable set search_path=pg_catalog,public as $$
declare
  v text := regexp_replace(trim(coalesce(p_raw, '')), '[\s\-().]', '', 'g');
  v_digits text;
begin
  if v = '' then return null; end if;
  if v !~ '^\+?[0-9]+$' then return null; end if;
  if left(v, 1) = '+' then
    v_digits := substr(v, 2);
    if left(v_digits, 2) = '20' then
      v := '0' || substr(v_digits, 3);
      return case when v ~ '^01[0125][0-9]{8}$' then v else null end;
    end if;
    return case when v_digits ~ '^[1-9][0-9]{7,14}$' then '+' || v_digits else null end;
  end if;
  v_digits := regexp_replace(v, '^00', '');
  if left(v_digits, 2) = '20' and length(v_digits) = 12 then
    v := '0' || substr(v_digits, 3);
    return case when v ~ '^01[0125][0-9]{8}$' then v else null end;
  end if;
  if v_digits ~ '^01[0125][0-9]{8}$' then return v_digits; end if;
  if v_digits ~ '^0[2-9][0-9]{7,8}$' then return v_digits; end if;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- 2. The amendment log: what changed, from what, to what, by whom and why.
-- ---------------------------------------------------------------------------
create table if not exists public.livestock_booking_amendments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  booking_id uuid not null,
  changed_fields text[] not null check (cardinality(changed_fields) > 0),
  before_values jsonb not null,
  after_values jsonb not null,
  reason text not null check (char_length(trim(reason)) between 2 and 500),
  amended_by uuid not null references auth.users(id) on delete restrict,
  amended_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (organization_id, idempotency_key),
  foreign key (booking_id, organization_id, project_id)
    references public.livestock_slaughter_bookings(id, organization_id, project_id) on delete restrict
);
create index if not exists livestock_booking_amendments_booking_idx
  on public.livestock_booking_amendments(booking_id, amended_at desc);

alter table public.livestock_booking_amendments enable row level security;
alter table public.livestock_booking_amendments force row level security;
drop policy if exists livestock_booking_amendments_read on public.livestock_booking_amendments;
create policy livestock_booking_amendments_read on public.livestock_booking_amendments
  for select to authenticated using (public.is_active_member(organization_id));
revoke all on public.livestock_booking_amendments from public, anon, authenticated;
grant select on public.livestock_booking_amendments to authenticated;

-- An amendment row is written once: it is the record of what the booking said
-- before, and rewriting it would erase the only proof of the change.
create or replace function public.gf030_amendment_immutable() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'livestock booking amendments cannot be deleted';
  end if;
  raise exception 'livestock booking amendments are immutable';
end $$;
drop trigger if exists livestock_booking_amendments_no_change on public.livestock_booking_amendments;
create trigger livestock_booking_amendments_no_change
  before update or delete on public.livestock_booking_amendments
  for each row execute function public.gf030_amendment_immutable();

-- ---------------------------------------------------------------------------
-- 3. The terms guard: unchanged terms stay immutable, and the one path that may
--    change them is the amendment command, only while nothing is allocated.
-- ---------------------------------------------------------------------------
create or replace function public.gf029_booking_terms_guard() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
declare
  v_amend boolean := coalesce(nullif(current_setting('gf030.amend', true), ''), 'off') = 'on';
begin
  if tg_op = 'DELETE' then
    raise exception 'livestock slaughter bookings cannot be deleted';
  end if;
  if (new.organization_id, new.project_id, new.customer_name, new.portion, new.booked_on,
      new.pricing_basis, new.price_minor_units, new.deposit_minor_units, new.currency,
      new.idempotency_key, new.request_hash, new.created_by,
      new.customer_phone, new.customer_address, new.wanted_on)
     is distinct from
     (old.organization_id, old.project_id, old.customer_name, old.portion, old.booked_on,
      old.pricing_basis, old.price_minor_units, old.deposit_minor_units, old.currency,
      old.idempotency_key, old.request_hash, old.created_by,
      old.customer_phone, old.customer_address, old.wanted_on) then
    if not v_amend then
      raise exception 'livestock slaughter booking terms are immutable';
    end if;
    if old.status <> 'OPEN' then
      raise exception 'a livestock booking can only be amended while nothing is allocated to it (status %)', old.status;
    end if;
    if exists (
      select 1 from public.livestock_booking_allocations a where a.booking_id = old.id
    ) then
      raise exception 'a livestock booking that took meat cannot be amended; cancel it instead';
    end if;
  end if;
  if old.status in ('DELIVERED', 'CANCELED') then
    raise exception 'a closed livestock slaughter booking cannot change';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 4. The amendment command.
--
--    Null means "leave this field alone" for every field. An empty string on the
--    phone or the address clears it, and p_clear_wanted_on removes the wanted
--    date, so nothing needs a sentinel value. A call that changes nothing writes
--    nothing and returns the booking.
-- ---------------------------------------------------------------------------
drop function if exists public.amend_livestock_slaughter_booking(
  uuid, uuid, uuid, text, text, bigint, bigint, date, boolean, text, text, text, text);

create function public.amend_livestock_slaughter_booking(
  p_organization_id uuid, p_project_id uuid, p_booking_id uuid,
  p_portion text default null, p_pricing_basis text default null,
  p_price_minor_units bigint default null, p_deposit_minor_units bigint default null,
  p_wanted_on date default null, p_clear_wanted_on boolean default false,
  p_customer_phone text default null, p_customer_address text default null,
  p_reason text default null, p_idempotency_key text default null
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_row public.livestock_slaughter_bookings;
  v_portion text;
  v_basis text;
  v_price bigint;
  v_deposit bigint;
  v_wanted date;
  v_phone text;
  v_address text;
  v_changed text[] := '{}';
  v_before jsonb;
  v_after jsonb;
  v_hash text;
  v_log record;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if char_length(v_key) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 2 and 500 then
    raise exception 'booking amendment reason required';
  end if;

  select * into v_row from public.livestock_slaughter_bookings
   where id = p_booking_id and organization_id = p_organization_id and project_id = p_project_id
   for update;
  if not found then raise exception 'livestock slaughter booking not found'; end if;

  v_hash := public.gf020_hash(
    p_booking_id::text || '|' || coalesce(p_portion, '') || '|' || coalesce(p_pricing_basis, '') || '|' ||
    coalesce(p_price_minor_units::text, '') || '|' || coalesce(p_deposit_minor_units::text, '') || '|' ||
    coalesce(p_wanted_on::text, '') || '|' || coalesce(p_clear_wanted_on, false)::text || '|' ||
    coalesce(p_customer_phone, '') || '|' || coalesce(p_customer_address, '') || '|' ||
    trim(coalesce(p_reason, ''))
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf030-amend:' || v_key, 0
  ));
  select * into v_log from public.livestock_booking_amendments
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_log.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_log.booking_id;
  end if;

  -- Only a booking with nothing allocated to it can be corrected. A booking
  -- that already took meat is frozen: cancel is the only way out, and cancel
  -- records the deposit decision and puts the meat back on the shelf.
  if v_row.status <> 'OPEN' then
    raise exception 'a livestock booking can only be amended while nothing is allocated to it (status %)', v_row.status;
  end if;
  if exists (select 1 from public.livestock_booking_allocations a where a.booking_id = v_row.id) then
    raise exception 'a livestock booking that took meat cannot be amended; cancel it instead';
  end if;

  v_portion := nullif(upper(trim(coalesce(p_portion, ''))), '');
  if v_portion is not null and v_portion not in ('QUARTER', 'HALF', 'WHOLE') then
    raise exception 'invalid booking portion';
  end if;
  v_basis := nullif(upper(trim(coalesce(p_pricing_basis, ''))), '');
  if v_basis is not null and v_basis not in ('PER_PORTION', 'PER_KG') then
    raise exception 'invalid booking pricing basis';
  end if;

  v_portion := coalesce(v_portion, v_row.portion);
  v_basis := coalesce(v_basis, v_row.pricing_basis);
  v_price := coalesce(p_price_minor_units, v_row.price_minor_units);
  v_deposit := coalesce(p_deposit_minor_units, v_row.deposit_minor_units);
  if v_price is null or v_price <= 0 then raise exception 'booking price must be positive'; end if;
  if v_deposit < 0 then raise exception 'booking deposit cannot be negative'; end if;
  if v_basis = 'PER_PORTION' and v_deposit > v_price then
    raise exception 'booking deposit exceeds the booking price';
  end if;

  v_wanted := case
    when coalesce(p_clear_wanted_on, false) then null
    else coalesce(p_wanted_on, v_row.wanted_on)
  end;
  if v_wanted is not null and v_wanted < v_row.booked_on then
    raise exception 'booking wanted date precedes the booking date';
  end if;

  v_phone := case
    when p_customer_phone is null then v_row.customer_phone
    when trim(p_customer_phone) = '' then null
    else public.gf030_normalize_customer_phone(p_customer_phone)
  end;
  if v_phone is null and nullif(trim(coalesce(p_customer_phone, '')), '') is not null then
    raise exception 'invalid booking customer phone';
  end if;
  v_address := case
    when p_customer_address is null then v_row.customer_address
    when trim(p_customer_address) = '' then null
    else trim(p_customer_address)
  end;
  if v_address is not null and char_length(v_address) not between 2 and 300 then
    raise exception 'invalid booking customer address';
  end if;

  v_before := jsonb_build_object(
    'portion', v_row.portion, 'pricing_basis', v_row.pricing_basis,
    'price_minor_units', v_row.price_minor_units::text,
    'deposit_minor_units', v_row.deposit_minor_units::text,
    'wanted_on', v_row.wanted_on, 'customer_phone', v_row.customer_phone,
    'customer_address', v_row.customer_address
  );
  v_after := jsonb_build_object(
    'portion', v_portion, 'pricing_basis', v_basis,
    'price_minor_units', v_price::text, 'deposit_minor_units', v_deposit::text,
    'wanted_on', v_wanted, 'customer_phone', v_phone, 'customer_address', v_address
  );

  if v_before = v_after then
    return v_row.id;
  end if;

  select coalesce(array_agg(e.key order by e.key), '{}')
    into v_changed
    from jsonb_each(v_after) e
   where e.value is distinct from (v_before -> e.key);

  -- The guard reads this flag; it is local to the transaction and turned off
  -- again immediately, so no other statement can ride on it.
  perform set_config('gf030.amend', 'on', true);
  update public.livestock_slaughter_bookings
     set portion = v_portion, pricing_basis = v_basis, price_minor_units = v_price,
         deposit_minor_units = v_deposit, wanted_on = v_wanted,
         customer_phone = v_phone, customer_address = v_address
   where id = v_row.id;
  perform set_config('gf030.amend', 'off', true);

  insert into public.livestock_booking_amendments(
    organization_id, project_id, booking_id, changed_fields, before_values, after_values,
    reason, amended_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, v_row.id, v_changed, v_before, v_after,
    trim(p_reason), v_actor, v_key, v_hash
  );

  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_BOOKING_AMENDED', 'livestock_slaughter_booking', v_row.id,
          jsonb_build_object('project_id', p_project_id, 'changed_fields', v_changed,
                             'before', v_before, 'after', v_after));
  return v_row.id;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Creating a booking now takes the contact details and the wanted date in
--    the same command, so a new booking never needs a second write.
--
--    The three new arguments have defaults, so every existing call with the old
--    ten arguments keeps working unchanged.
-- ---------------------------------------------------------------------------
drop function if exists public.create_livestock_slaughter_booking(
  uuid, uuid, text, text, date, text, bigint, bigint, text, text);

create function public.create_livestock_slaughter_booking(
  p_organization_id uuid, p_project_id uuid, p_customer_name text, p_portion text,
  p_booked_on date, p_pricing_basis text, p_price_minor_units bigint,
  p_deposit_minor_units bigint, p_notes text, p_idempotency_key text,
  p_customer_phone text default null, p_customer_address text default null,
  p_wanted_on date default null
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_portion text := upper(trim(coalesce(p_portion, '')));
  v_basis text := upper(trim(coalesce(p_pricing_basis, '')));
  v_deposit bigint := coalesce(p_deposit_minor_units, 0);
  v_phone text := public.gf030_normalize_customer_phone(p_customer_phone);
  v_address text := nullif(trim(coalesce(p_customer_address, '')), '');
  v_hash text;
  v_row record;
  v_id uuid;
  v_currency text;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if char_length(v_key) not between 8 and 120 then raise exception 'invalid idempotency key'; end if;
  v_hash := public.gf020_hash(
    p_project_id::text || '|' || trim(coalesce(p_customer_name, '')) || '|' || v_portion || '|' ||
    coalesce(p_booked_on::text, '') || '|' || v_basis || '|' || coalesce(p_price_minor_units::text, '') || '|' ||
    v_deposit::text || '|' || coalesce(trim(p_notes), '') || '|' ||
    coalesce(v_phone, '') || '|' || coalesce(v_address, '') || '|' || coalesce(p_wanted_on::text, '')
  );
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':gf029-booking:' || v_key, 0));
  select * into v_row from public.livestock_slaughter_bookings
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;

  perform public.gf020_require_project(p_organization_id, p_project_id);
  if char_length(trim(coalesce(p_customer_name, ''))) not between 2 and 160 then
    raise exception 'booking customer name required';
  end if;
  if v_portion not in ('QUARTER', 'HALF', 'WHOLE') then raise exception 'invalid booking portion'; end if;
  if v_basis not in ('PER_PORTION', 'PER_KG') then raise exception 'invalid booking pricing basis'; end if;
  if p_booked_on is null then raise exception 'booking date required'; end if;
  if p_price_minor_units is null or p_price_minor_units <= 0 then raise exception 'booking price must be positive'; end if;
  if v_deposit < 0 then raise exception 'booking deposit cannot be negative'; end if;
  if v_basis = 'PER_PORTION' and v_deposit > p_price_minor_units then
    raise exception 'booking deposit exceeds the booking price';
  end if;
  if v_phone is null and nullif(trim(coalesce(p_customer_phone, '')), '') is not null then
    raise exception 'invalid booking customer phone';
  end if;
  if v_address is not null and char_length(v_address) not between 2 and 300 then
    raise exception 'invalid booking customer address';
  end if;
  if p_wanted_on is not null and p_wanted_on < p_booked_on then
    raise exception 'booking wanted date precedes the booking date';
  end if;
  select reporting_currency into v_currency from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;

  insert into public.livestock_slaughter_bookings(
    organization_id, project_id, customer_name, portion, booked_on, pricing_basis,
    price_minor_units, deposit_minor_units, currency, notes, created_by,
    idempotency_key, request_hash, customer_phone, customer_address, wanted_on
  ) values (
    p_organization_id, p_project_id, trim(p_customer_name), v_portion, p_booked_on, v_basis,
    p_price_minor_units, v_deposit, v_currency, nullif(trim(p_notes), ''), v_actor, v_key, v_hash,
    v_phone, v_address, p_wanted_on
  ) returning id into v_id;
  insert into public.audit_events(organization_id, actor_id, event_type, entity_type, entity_id, payload)
  values (p_organization_id, v_actor, 'LIVESTOCK_BOOKING_CREATED', 'livestock_slaughter_booking', v_id,
          jsonb_build_object('project_id', p_project_id, 'portion', v_portion, 'pricing_basis', v_basis,
                             'has_phone', v_phone is not null, 'has_address', v_address is not null));
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Read model: the same rows and the same column order as before, with the
--    contact details, the wanted date and the amendment count appended so every
--    reader (screen, search, receipt, invoice) gets them from one place.
-- ---------------------------------------------------------------------------
create or replace view public.livestock_slaughter_bookings_read with (security_invoker=on) as
select
  b.id, b.organization_id, b.project_id, b.customer_name, b.portion, b.booked_on,
  b.pricing_basis, b.price_minor_units::text as price_minor_units,
  b.deposit_minor_units::text as deposit_minor_units, b.currency, b.status,
  b.slaughter_event_id, b.allocated_weight_kg::text as allocated_weight_kg, b.allocated_at,
  b.delivered_on, b.delivered_weight_kg::text as delivered_weight_kg,
  b.total_minor_units::text as total_minor_units,
  b.remaining_minor_units::text as remaining_minor_units,
  b.canceled_on, b.cancel_reason, b.notes, b.created_at,
  b.target_weight_kg::text as target_weight_kg,
  round(greatest(coalesce(b.target_weight_kg, 0) - coalesce(b.allocated_weight_kg, 0), 0), 3)::text
    as remaining_weight_kg,
  b.deposit_disposition, b.deposit_disposition_note,
  (select count(*) from public.livestock_booking_allocations a
    where a.booking_id = b.id and a.released_at is null)::integer as allocated_events,
  b.customer_phone, b.customer_address, b.wanted_on,
  (select count(*) from public.livestock_booking_amendments m
    where m.booking_id = b.id)::integer as amendment_count
from public.livestock_slaughter_bookings b;

-- ---------------------------------------------------------------------------
-- 7. Grants. Same rule as GF-029 and GF-030: default deny, members read, the
--    commands are the only write path.
-- ---------------------------------------------------------------------------
revoke all on public.livestock_slaughter_bookings_read from public, anon;
grant select on public.livestock_slaughter_bookings_read to authenticated;

revoke all on function public.gf030_amendment_immutable() from public, anon, authenticated;
revoke all on function public.gf030_normalize_customer_phone(text) from public, anon, authenticated;
revoke all on function public.gf029_booking_terms_guard() from public, anon, authenticated;

revoke all on function public.amend_livestock_slaughter_booking(
  uuid, uuid, uuid, text, text, bigint, bigint, date, boolean, text, text, text, text) from public, anon;
grant execute on function public.amend_livestock_slaughter_booking(
  uuid, uuid, uuid, text, text, bigint, bigint, date, boolean, text, text, text, text) to authenticated;

revoke all on function public.create_livestock_slaughter_booking(
  uuid, uuid, text, text, date, text, bigint, bigint, text, text, text, text, date) from public, anon;
grant execute on function public.create_livestock_slaughter_booking(
  uuid, uuid, text, text, date, text, bigint, bigint, text, text, text, text, date) to authenticated;

comment on column public.livestock_slaughter_bookings.customer_phone is
  'GF-030b: the customer mobile as written (the app normalizes Egyptian numbers). Readable from the bookings read view.';
comment on column public.livestock_slaughter_bookings.customer_address is
  'GF-030b: the delivery address the customer gave. Optional; readable from the bookings read view.';
comment on column public.livestock_slaughter_bookings.wanted_on is
  'GF-030b: the date the customer asked for. Not a delivery promise; lateness is still measured from the booking date.';
comment on table public.livestock_booking_amendments is
  'GF-030b: one row per amendment of a booking, with the values before and after. Written only by amend_livestock_slaughter_booking.';
comment on function public.amend_livestock_slaughter_booking(
  uuid, uuid, uuid, text, text, bigint, bigint, date, boolean, text, text, text, text) is
  'GF-030b: correct a booking (portion, price, deposit, wanted date, contact) while nothing is allocated to it. Logs the change; moves no money.';
