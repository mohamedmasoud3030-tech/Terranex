-- GF-030 — Livestock batch money: partner funding, head cost, partner shares.
--
-- SCOPE (owner brief, 2026-12-05):
--   * "فلوس الدفعة": what each partner put into the batch, what the batch spent
--     (purchase, feed, health, labour, utilities, transport, loss), what the
--     sales brought in (recognized and collected), the money balance, and the
--     return on the batch.
--   * "تكلفة الرأس وربحيته": the cost of one head (purchase + feed + health +
--     labour/utilities share + loss share), cost per kg, selling price, margin.
--   * "الأطراف المشاركة": each partner's role, what they paid, the agreement
--     (share of profit or share of revenue, with the percentage), the share
--     computed at close, and drawings deducted from it.
--
-- WHAT THIS MIGRATION DOES NOT DO
--   * It does not decide how a slaughter booking recognizes revenue. That stays
--     an open accounting decision (GF-029 comment); booking money is surfaced as
--     its own recorded figure and never folded into recognized revenue or profit.
--   * It does not create investor capital, ownership, or a second ledger.
--     Partner funding is one posted journal entry inside the existing S2 journal
--     under a new locked role; every screen figure is a sum over posted facts.
--   * It does not move money. A close records the computed shares as a snapshot;
--     paying a partner stays a separate recorded decision.
--
-- BASIS THAT IS DELIBERATELY EXPLICIT (never invented at render time)
--   head cost       every recorded cohort cost, split equally over every head the
--                   cohort has carried; the dead heads' share is then carried by
--                   the productive heads as "نصيب الفاقد".
--   overhead        project overhead that was never attributed to a cohort is
--                   split over the project's live heads.
--   profit share    max(recognized revenue - recorded cost, 0) × percentage.
--   revenue share   recognized revenue × percentage.
--   return          result ÷ money put into the batch.

-- ===========================================================================
-- 1. Locked registry extension: one new account role, two new source types.
-- ===========================================================================
drop trigger if exists semantic_accounts_locked on public.semantic_accounts;
alter table public.semantic_accounts drop constraint if exists semantic_accounts_role_check;
alter table public.semantic_accounts add constraint semantic_accounts_role_check check (role in (
  'BANK_CASH','CONTRIBUTED_CAPITAL','SUPPLIER_PAYABLE','PROJECT_EXPENSE','DEVELOPMENT_WIP',
  'CUSTOMER_RECEIVABLE','REAL_ESTATE_SALE_REVENUE','REAL_ESTATE_COST_OF_SALE',
  'PROJECT_RESULT_CLEARING','PARTNER_CAPITAL','DISTRIBUTION_PAYABLE',
  'AGRICULTURE_SALE_REVENUE','LIVESTOCK_SALE_REVENUE','PREPAID_ASSET',
  'REAL_ESTATE_RENTAL_REVENUE','GENERAL_SALE_REVENUE',
  'BATCH_PARTNER_CAPITAL'
));
insert into public.semantic_accounts(role,label_ar) values
  ('BATCH_PARTNER_CAPITAL','رأس مال شريك الدفعة')
on conflict (role) do nothing;
create trigger semantic_accounts_locked
before insert or update or delete on public.semantic_accounts
for each row execute function public.s2_guard_semantic_accounts_locked();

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
  'LIVESTOCK_BOOKING_REVENUE'
));

-- ===========================================================================
-- 2. Partners of one batch: role, agreement basis, percentage.
-- ===========================================================================
create table public.livestock_batch_partners (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  cohort_id uuid not null,
  party_id uuid not null,
  partner_role text not null check (partner_role in ('FINANCIER','OPERATOR','BOTH')),
  -- Owner decision 2026-12-05: the default share is the partner's contribution
  -- over the batch's total contributions (PRO_RATA). A fixed percentage on the
  -- partner's name replaces it: a share of profit, or a share of revenue.
  share_basis text not null check (share_basis in ('PRO_RATA','FIXED_PROFIT','FIXED_REVENUE')),
  share_bps integer check (share_bps between 1 and 10000),
  joined_on date not null,
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  constraint livestock_batch_partners_bps_shape check (
    (share_basis = 'PRO_RATA' and share_bps is null)
    or (share_basis in ('FIXED_PROFIT','FIXED_REVENUE') and share_bps is not null)
  ),
  unique (cohort_id, party_id),
  unique (organization_id, idempotency_key),
  unique (id, organization_id, project_id),
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict,
  foreign key (cohort_id, organization_id, project_id)
    references public.livestock_cohorts(id, organization_id, project_id) on delete restrict,
  foreign key (party_id, organization_id)
    references public.parties(id, organization_id) on delete restrict
);
create index livestock_batch_partners_cohort_idx
  on public.livestock_batch_partners(cohort_id);

-- ===========================================================================
-- 2b. The cycle (season) itself: what is being raised, when it opened, and
--     when it is planned to close. The live status is derived, never stored:
--     OPEN = no partner money recorded yet, RUNNING = money recorded and not
--     closed, CLOSED = a money close exists.
-- ===========================================================================
create table public.livestock_batch_cycles (
  cohort_id uuid primary key,
  organization_id uuid not null,
  project_id uuid not null,
  animal_kind text not null check (animal_kind in ('CATTLE','BUFFALO','SHEEP','GOAT','OTHER')),
  opened_on date not null,
  planned_close_on date,
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (organization_id, idempotency_key),
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict,
  foreign key (cohort_id, organization_id, project_id)
    references public.livestock_cohorts(id, organization_id, project_id) on delete restrict,
  check (planned_close_on is null or planned_close_on >= opened_on)
);

-- ===========================================================================
-- 3. Money facts: a partner pays in, or draws against his share.
--    Every row is backed by exactly one posted journal batch.
-- ===========================================================================
create table public.livestock_batch_partner_money (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  cohort_id uuid not null,
  partner_id uuid not null,
  kind text not null check (kind in ('FUNDING','WITHDRAWAL')),
  amount_minor_units bigint not null check (amount_minor_units > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  occurred_on date not null,
  cash_account_id uuid not null,
  journal_batch_id uuid not null,
  note text check (note is null or char_length(trim(note)) between 2 and 500),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (journal_batch_id),
  unique (organization_id, idempotency_key),
  unique (id, organization_id, project_id),
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict,
  foreign key (cohort_id, organization_id, project_id)
    references public.livestock_cohorts(id, organization_id, project_id) on delete restrict,
  foreign key (partner_id, organization_id, project_id)
    references public.livestock_batch_partners(id, organization_id, project_id) on delete restrict,
  foreign key (cash_account_id, organization_id)
    references public.project_cash_accounts(id, organization_id) on delete restrict,
  foreign key (journal_batch_id, organization_id)
    references public.journal_batches(id, organization_id) on delete restrict
);
create index livestock_batch_partner_money_cohort_idx
  on public.livestock_batch_partner_money(cohort_id, occurred_on);

-- ===========================================================================
-- 3b. Slaughter booking revenue at delivery (owner decision 2026-12-05).
--     Delivery fixes the amount; this command posts the accounting effect once:
--     revenue at delivery, and the deposit already received as cash against the
--     receivable. Nothing here changes the booking row, so no double counting.
-- ===========================================================================
create table public.livestock_booking_recognitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  cohort_id uuid not null,
  booking_id uuid not null,
  journal_batch_id uuid not null,
  recognized_revenue_minor_units bigint not null check (recognized_revenue_minor_units > 0),
  deposit_collected_minor_units bigint not null check (deposit_collected_minor_units >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  recognized_on date not null,
  recognized_by uuid not null references auth.users(id) on delete restrict,
  recognized_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (booking_id),
  unique (journal_batch_id),
  unique (organization_id, idempotency_key),
  unique (id, organization_id, project_id),
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict,
  foreign key (cohort_id, organization_id, project_id)
    references public.livestock_cohorts(id, organization_id, project_id) on delete restrict,
  foreign key (booking_id, organization_id, project_id)
    references public.livestock_slaughter_bookings(id, organization_id, project_id) on delete restrict,
  foreign key (journal_batch_id, organization_id)
    references public.journal_batches(id, organization_id) on delete restrict
);

-- ===========================================================================
-- 4. Batch money close: the recorded moment the shares are settled.
-- ===========================================================================
create table public.livestock_batch_money_closes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  cohort_id uuid not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  money_in_minor_units bigint not null check (money_in_minor_units >= 0),
  expenses_minor_units bigint not null check (expenses_minor_units >= 0),
  revenue_minor_units bigint not null check (revenue_minor_units >= 0),
  result_minor_units bigint not null,
  close_note text not null check (char_length(trim(close_note)) between 3 and 500),
  closed_by uuid not null references auth.users(id) on delete restrict,
  closed_at timestamptz not null default now(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null check (char_length(request_hash) = 64),
  unique (cohort_id),
  unique (organization_id, idempotency_key),
  unique (id, organization_id, project_id),
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict,
  foreign key (cohort_id, organization_id, project_id)
    references public.livestock_cohorts(id, organization_id, project_id) on delete restrict
);

create table public.livestock_batch_partner_shares (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  cohort_id uuid not null,
  close_id uuid not null,
  partner_id uuid not null,
  share_basis text not null check (share_basis in ('PRO_RATA','FIXED_PROFIT','FIXED_REVENUE')),
  share_bps integer check (share_bps between 1 and 10000),
  contribution_minor_units bigint not null check (contribution_minor_units >= 0),
  total_contributions_minor_units bigint not null check (total_contributions_minor_units >= 0),
  base_amount_minor_units bigint not null check (base_amount_minor_units >= 0),
  share_amount_minor_units bigint not null check (share_amount_minor_units >= 0),
  withdrawn_minor_units bigint not null check (withdrawn_minor_units >= 0),
  net_due_minor_units bigint not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  unique (close_id, partner_id),
  unique (id, organization_id, project_id),
  foreign key (close_id, organization_id, project_id)
    references public.livestock_batch_money_closes(id, organization_id, project_id) on delete restrict,
  foreign key (partner_id, organization_id, project_id)
    references public.livestock_batch_partners(id, organization_id, project_id) on delete restrict
);

-- ===========================================================================
-- 5. Integrity: append-only money, frozen agreements after close, share ceiling.
-- ===========================================================================
create function public.gf030_immutable() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  raise exception 'livestock batch money facts are append-only';
end $$;

create trigger livestock_batch_partner_money_immutable
before update or delete on public.livestock_batch_partner_money
for each row execute function public.gf030_immutable();

create trigger livestock_batch_money_closes_immutable
before update or delete on public.livestock_batch_money_closes
for each row execute function public.gf030_immutable();

create trigger livestock_booking_recognitions_immutable
before update or delete on public.livestock_booking_recognitions
for each row execute function public.gf030_immutable();

create trigger livestock_batch_partner_shares_immutable
before update or delete on public.livestock_batch_partner_shares
for each row execute function public.gf030_immutable();

-- An agreement may be corrected only while the batch is still open: before any
-- money close exists and before any partner money is posted.
create function public.gf030_guard_partner_agreement() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a batch partner is never deleted; correct the agreement instead';
  end if;
  if new.cohort_id <> old.cohort_id or new.party_id <> old.party_id
     or new.organization_id <> old.organization_id or new.project_id <> old.project_id then
    raise exception 'batch partner identity is immutable';
  end if;
  if exists (select 1 from public.livestock_batch_money_closes c where c.cohort_id = old.cohort_id)
     or exists (select 1 from public.livestock_batch_partner_money m where m.partner_id = old.id) then
    raise exception 'the agreement is frozen once money or a close is recorded';
  end if;
  return new;
end $$;
create trigger livestock_batch_partners_guard
before update or delete on public.livestock_batch_partners
for each row execute function public.gf030_guard_partner_agreement();

create function public.gf030_guard_share_ceiling() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
declare v_total bigint;
begin
  if new.share_bps is null then return new; end if;
  select coalesce(sum(share_bps), 0) into v_total
  from public.livestock_batch_partners
  where cohort_id = new.cohort_id and id <> new.id;
  if v_total + new.share_bps > 10000 then
    raise exception 'partner percentages exceed 100%% for this batch (% + %)', v_total, new.share_bps;
  end if;
  return new;
end $$;
create trigger livestock_batch_partners_share_ceiling
before insert or update on public.livestock_batch_partners
for each row execute function public.gf030_guard_share_ceiling();

-- ===========================================================================
-- 6. Commands.
-- ===========================================================================
create function public.add_livestock_batch_partner(
  p_organization_id uuid,
  p_project_id uuid,
  p_cohort_id uuid,
  p_party_id uuid,
  p_partner_role text,
  p_share_basis text,
  p_share_bps integer,
  p_joined_on date,
  p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(p_idempotency_key);
  v_hash text;
  v_row public.livestock_batch_partners%rowtype;
  v_id uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if v_key is null or char_length(v_key) not between 8 and 120 then
    raise exception 'idempotency key must be 8-120 characters';
  end if;
  if p_partner_role not in ('FINANCIER','OPERATOR','BOTH') then raise exception 'invalid partner role'; end if;
  if p_share_basis not in ('PRO_RATA','FIXED_PROFIT','FIXED_REVENUE') then
    raise exception 'invalid share basis';
  end if;
  if p_share_basis = 'PRO_RATA' and p_share_bps is not null then
    raise exception 'a pro-rata partner carries no fixed percentage';
  end if;
  if p_share_basis <> 'PRO_RATA'
     and (p_share_bps is null or p_share_bps < 1 or p_share_bps > 10000) then
    raise exception 'share percentage must be between 0.01%% and 100%%';
  end if;
  if p_joined_on is null then raise exception 'join date required'; end if;

  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_cohort_id::text || '|' || p_party_id::text || '|' ||
    p_partner_role || '|' || p_share_basis || '|' || coalesce(p_share_bps::text, '') || '|' || p_joined_on::text
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf030-partner:' || v_key, 0
  ));
  select * into v_row from public.livestock_batch_partners
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;

  perform public.gf020_require_project(p_organization_id, p_project_id);
  perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);
  if not exists (select 1 from public.parties
                 where id = p_party_id and organization_id = p_organization_id) then
    raise exception 'party not found';
  end if;
  if exists (select 1 from public.livestock_batch_money_closes
             where cohort_id = p_cohort_id) then
    raise exception 'the batch money is already closed';
  end if;

  insert into public.livestock_batch_partners(
    organization_id, project_id, cohort_id, party_id, partner_role, share_basis,
    share_bps, joined_on, recorded_by, idempotency_key, request_hash
  ) values (
    p_organization_id, p_project_id, p_cohort_id, p_party_id, p_partner_role, p_share_basis,
    p_share_bps, p_joined_on, v_actor, v_key, v_hash
  ) returning id into v_id;
  return v_id;
end $$;

create function public.update_livestock_batch_partner_agreement(
  p_organization_id uuid,
  p_partner_id uuid,
  p_partner_role text,
  p_share_basis text,
  p_share_bps integer
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_row public.livestock_batch_partners%rowtype;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if p_partner_role not in ('FINANCIER','OPERATOR','BOTH') then raise exception 'invalid partner role'; end if;
  if p_share_basis not in ('PRO_RATA','FIXED_PROFIT','FIXED_REVENUE') then
    raise exception 'invalid share basis';
  end if;
  if p_share_basis = 'PRO_RATA' and p_share_bps is not null then
    raise exception 'a pro-rata partner carries no fixed percentage';
  end if;
  if p_share_basis <> 'PRO_RATA'
     and (p_share_bps is null or p_share_bps < 1 or p_share_bps > 10000) then
    raise exception 'share percentage must be between 0.01%% and 100%%';
  end if;
  select * into v_row from public.livestock_batch_partners
   where id = p_partner_id and organization_id = p_organization_id for update;
  if not found then raise exception 'partner not found'; end if;
  update public.livestock_batch_partners
     set partner_role = p_partner_role, share_basis = p_share_basis, share_bps = p_share_bps
   where id = p_partner_id;
  return p_partner_id;
end $$;

create function public.recognize_livestock_booking_revenue(
  p_organization_id uuid,
  p_project_id uuid,
  p_booking_id uuid,
  p_cash_account_id uuid,
  p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(p_idempotency_key);
  v_hash text;
  v_row public.livestock_booking_recognitions%rowtype;
  v_booking public.livestock_slaughter_bookings%rowtype;
  v_cohort uuid;
  v_currency text;
  v_cash public.project_cash_accounts%rowtype;
  v_total bigint;
  v_deposit bigint;
  v_id uuid := gen_random_uuid();
  v_receivable uuid;
  v_revenue uuid;
  v_cash_role uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if v_key is null or char_length(v_key) not between 8 and 120 then
    raise exception 'idempotency key must be 8-120 characters';
  end if;
  v_hash := public.gf020_hash(p_project_id::text || '|' || p_booking_id::text || '|' || p_cash_account_id::text);
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf030-booking:' || v_key, 0
  ));
  select * into v_row from public.livestock_booking_recognitions
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.journal_batch_id;
  end if;

  perform public.gf020_require_project(p_organization_id, p_project_id);
  select * into v_booking from public.livestock_slaughter_bookings
   where id = p_booking_id and organization_id = p_organization_id and project_id = p_project_id
   for update;
  if not found then raise exception 'booking not found'; end if;
  if v_booking.status <> 'DELIVERED' then
    raise exception 'revenue is recognized when the booking is delivered (status %)', v_booking.status;
  end if;
  if exists (select 1 from public.livestock_booking_recognitions where booking_id = p_booking_id) then
    raise exception 'this booking is already recognized';
  end if;
  select cohort_id into v_cohort from public.livestock_slaughter_events where id = v_booking.slaughter_event_id;
  if v_cohort is null then raise exception 'booking has no slaughter event'; end if;

  select reporting_currency into v_currency from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;
  if v_booking.currency <> v_currency then
    raise exception 'booking currency does not match the project currency';
  end if;
  select * into v_cash from public.project_cash_accounts
   where id = p_cash_account_id and organization_id = p_organization_id;
  if not found or v_cash.project_id <> p_project_id or v_cash.currency <> v_currency then
    raise exception 'cash account does not belong to this project currency';
  end if;

  v_total := coalesce(v_booking.total_minor_units, 0);
  v_deposit := coalesce(v_booking.deposit_minor_units, 0);
  if v_total <= 0 then raise exception 'delivery total must be positive'; end if;
  if v_deposit > v_total then raise exception 'deposit exceeds the delivery total'; end if;

  select id into v_receivable from public.semantic_accounts where role = 'CUSTOMER_RECEIVABLE';
  select id into v_revenue from public.semantic_accounts where role = 'LIVESTOCK_SALE_REVENUE';
  select id into v_cash_role from public.semantic_accounts where role = 'BANK_CASH';

  insert into public.journal_batches(
    id, organization_id, project_id, source_type, source_id, transaction_date,
    idempotency_key, request_hash, posted_by
  ) values (
    v_id, p_organization_id, p_project_id, 'LIVESTOCK_BOOKING_REVENUE', v_id,
    v_booking.delivered_on, 'gf030-booking-' || v_key, v_hash, v_actor
  );

  insert into public.journal_lines(
    batch_id, organization_id, project_id, account_id, debit_minor_units, credit_minor_units,
    currency, cash_account_id, transaction_date
  ) values
    (v_id, p_organization_id, p_project_id, v_receivable, v_total, 0, v_currency, null, v_booking.delivered_on),
    (v_id, p_organization_id, p_project_id, v_revenue, 0, v_total, v_currency, null, v_booking.delivered_on),
    (v_id, p_organization_id, p_project_id, v_cash_role, v_deposit, 0, v_currency, p_cash_account_id, v_booking.delivered_on),
    (v_id, p_organization_id, p_project_id, v_receivable, 0, v_deposit, v_currency, null, v_booking.delivered_on);

  insert into public.livestock_booking_recognitions(
    id, organization_id, project_id, cohort_id, booking_id, journal_batch_id,
    recognized_revenue_minor_units, deposit_collected_minor_units, currency, recognized_on,
    recognized_by, idempotency_key, request_hash
  ) values (
    gen_random_uuid(), p_organization_id, p_project_id, v_cohort, p_booking_id, v_id,
    v_total, v_deposit, v_currency, v_booking.delivered_on, v_actor, v_key, v_hash
  );
  return v_id;
end $$;

create function public.set_livestock_batch_cycle(
  p_organization_id uuid,
  p_project_id uuid,
  p_cohort_id uuid,
  p_animal_kind text,
  p_opened_on date,
  p_planned_close_on date,
  p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(p_idempotency_key);
  v_hash text;
  v_row public.livestock_batch_cycles%rowtype;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if v_key is null or char_length(v_key) not between 8 and 120 then
    raise exception 'idempotency key must be 8-120 characters';
  end if;
  if p_animal_kind not in ('CATTLE','BUFFALO','SHEEP','GOAT','OTHER') then
    raise exception 'invalid animal kind';
  end if;
  if p_opened_on is null then raise exception 'open date required'; end if;
  if p_planned_close_on is not null and p_planned_close_on < p_opened_on then
    raise exception 'planned close date cannot precede the open date';
  end if;

  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_cohort_id::text || '|' || p_animal_kind || '|' ||
    p_opened_on::text || '|' || coalesce(p_planned_close_on::text, '')
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf030-cycle:' || v_key, 0
  ));
  select * into v_row from public.livestock_batch_cycles
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.cohort_id;
  end if;

  perform public.gf020_require_project(p_organization_id, p_project_id);
  perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);
  if exists (select 1 from public.livestock_batch_money_closes where cohort_id = p_cohort_id) then
    raise exception 'the batch money is already closed';
  end if;
  if exists (select 1 from public.livestock_batch_cycles where cohort_id = p_cohort_id) then
    raise exception 'the batch cycle is already recorded';
  end if;

  insert into public.livestock_batch_cycles(
    cohort_id, organization_id, project_id, animal_kind, opened_on, planned_close_on,
    recorded_by, idempotency_key, request_hash
  ) values (
    p_cohort_id, p_organization_id, p_project_id, p_animal_kind, p_opened_on, p_planned_close_on,
    v_actor, v_key, v_hash
  );
  return p_cohort_id;
end $$;

create function public.record_livestock_batch_partner_money(
  p_organization_id uuid,
  p_project_id uuid,
  p_cohort_id uuid,
  p_partner_id uuid,
  p_kind text,
  p_amount_minor_units bigint,
  p_occurred_on date,
  p_cash_account_id uuid,
  p_note text,
  p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(p_idempotency_key);
  v_hash text;
  v_row public.livestock_batch_partner_money%rowtype;
  v_currency text;
  v_cash public.project_cash_accounts%rowtype;
  v_partner public.livestock_batch_partners%rowtype;
  v_id uuid := gen_random_uuid();
  v_cash_role uuid;
  v_partner_role uuid;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if v_key is null or char_length(v_key) not between 8 and 120 then
    raise exception 'idempotency key must be 8-120 characters';
  end if;
  if p_kind not in ('FUNDING','WITHDRAWAL') then raise exception 'invalid money kind'; end if;
  if p_amount_minor_units is null or p_amount_minor_units <= 0 then
    raise exception 'amount must be positive';
  end if;
  if p_occurred_on is null then raise exception 'money date required'; end if;

  v_hash := public.gf020_hash(
    p_project_id::text || '|' || p_cohort_id::text || '|' || p_partner_id::text || '|' ||
    p_kind || '|' || p_amount_minor_units::text || '|' || p_occurred_on::text || '|' ||
    p_cash_account_id::text || '|' || coalesce(trim(p_note), '')
  );
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf030-money:' || v_key, 0
  ));
  select * into v_row from public.livestock_batch_partner_money
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;

  perform public.gf020_require_project(p_organization_id, p_project_id);
  perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);
  if exists (select 1 from public.livestock_batch_money_closes where cohort_id = p_cohort_id) then
    raise exception 'the batch money is already closed';
  end if;

  select * into v_partner from public.livestock_batch_partners
   where id = p_partner_id and organization_id = p_organization_id
     and project_id = p_project_id and cohort_id = p_cohort_id;
  if not found then raise exception 'partner does not belong to this batch'; end if;

  select reporting_currency into v_currency from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;
  select * into v_cash from public.project_cash_accounts
   where id = p_cash_account_id and organization_id = p_organization_id;
  if not found or v_cash.project_id <> p_project_id or v_cash.currency <> v_currency then
    raise exception 'cash account does not belong to this project currency';
  end if;

  select id into v_cash_role from public.semantic_accounts where role = 'BANK_CASH';
  select id into v_partner_role from public.semantic_accounts where role = 'BATCH_PARTNER_CAPITAL';
  if v_cash_role is null or v_partner_role is null then
    raise exception 'required semantic account role is missing';
  end if;

  insert into public.journal_batches(
    id, organization_id, project_id, source_type, source_id, transaction_date,
    idempotency_key, request_hash, posted_by
  ) values (
    v_id, p_organization_id, p_project_id,
    case when p_kind = 'FUNDING' then 'LIVESTOCK_BATCH_PARTNER_FUNDING'
         else 'LIVESTOCK_BATCH_PARTNER_WITHDRAWAL' end,
    v_id, p_occurred_on, 'gf030-money-' || v_key, v_hash, v_actor
  );

  -- Both legs in one statement: the S2 balance guard validates per statement.
  insert into public.journal_lines(
    batch_id, organization_id, project_id, account_id, debit_minor_units, credit_minor_units,
    currency, cash_account_id, party_id, transaction_date
  ) values
    (v_id, p_organization_id, p_project_id,
     case when p_kind = 'FUNDING' then v_cash_role else v_partner_role end,
     p_amount_minor_units, 0, v_currency,
     case when p_kind = 'FUNDING' then p_cash_account_id else null end,
     v_partner.party_id, p_occurred_on),
    (v_id, p_organization_id, p_project_id,
     case when p_kind = 'FUNDING' then v_partner_role else v_cash_role end,
     0, p_amount_minor_units, v_currency,
     case when p_kind = 'FUNDING' then null else p_cash_account_id end,
     v_partner.party_id, p_occurred_on);

  insert into public.livestock_batch_partner_money(
    id, organization_id, project_id, cohort_id, partner_id, kind, amount_minor_units,
    currency, occurred_on, cash_account_id, journal_batch_id, note, recorded_by,
    idempotency_key, request_hash
  ) values (
    v_id, p_organization_id, p_project_id, p_cohort_id, p_partner_id, p_kind, p_amount_minor_units,
    v_currency, p_occurred_on, p_cash_account_id, v_id, nullif(trim(p_note), ''), v_actor,
    v_key, v_hash
  );
  return v_id;
end $$;

create function public.close_livestock_batch_money(
  p_organization_id uuid,
  p_project_id uuid,
  p_cohort_id uuid,
  p_close_note text,
  p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_key text := trim(p_idempotency_key);
  v_hash text;
  v_row public.livestock_batch_money_closes%rowtype;
  v_currency text;
  v_money_in bigint;
  v_expenses bigint;
  v_revenue bigint;
  v_result bigint;
  v_open_bookings integer;
  v_uncollected bigint;
  v_pool_funding bigint;
  v_available bigint;
  v_open_sales integer;
  v_receivable bigint;
  v_id uuid;
  v_partner record;
  v_base bigint;
  v_share bigint;
  v_withdrawn bigint;
  v_contribution bigint;
  v_total_funding bigint;
  v_profit_base bigint;
  v_fixed_profit bigint;
  v_prorata_pool bigint;
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if v_key is null or char_length(v_key) not between 8 and 120 then
    raise exception 'idempotency key must be 8-120 characters';
  end if;
  if p_close_note is null or char_length(trim(p_close_note)) < 3 then
    raise exception 'close note is required';
  end if;

  v_hash := public.gf020_hash(p_project_id::text || '|' || p_cohort_id::text || '|' || trim(p_close_note));
  perform pg_advisory_xact_lock(hashtextextended(
    p_organization_id::text || ':gf030-close:' || v_key, 0
  ));
  select * into v_row from public.livestock_batch_money_closes
   where organization_id = p_organization_id and idempotency_key = v_key;
  if found then
    if v_row.request_hash <> v_hash then raise exception 'idempotency key payload mismatch'; end if;
    return v_row.id;
  end if;

  perform public.gf020_require_project(p_organization_id, p_project_id);
  perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);
  if exists (select 1 from public.livestock_batch_money_closes where cohort_id = p_cohort_id) then
    raise exception 'the batch money is already closed';
  end if;

  -- Close guards: the owner's two blockers plus the same facts the batch screen
  -- shows, so nothing is closed while it is still moving.
  select count(*) into v_open_bookings from public.livestock_slaughter_bookings
   where organization_id = p_organization_id and project_id = p_project_id
     and status in ('OPEN','ALLOCATED');
  if v_open_bookings > 0 then
    raise exception 'cannot close the batch: % open slaughter booking(s)', v_open_bookings;
  end if;

  select coalesce(sum(b.total_minor_units - b.deposit_minor_units), 0) into v_uncollected
  from public.livestock_slaughter_bookings b
  join public.livestock_slaughter_events e on e.id = b.slaughter_event_id
   where b.organization_id = p_organization_id and b.project_id = p_project_id
     and e.cohort_id = p_cohort_id and b.status = 'DELIVERED'
     and not exists (select 1 from public.livestock_booking_recognitions r where r.booking_id = b.id);
  if v_uncollected > 0 then
    raise exception 'cannot close the batch: % minor units of delivered booking money is not yet recognized', v_uncollected;
  end if;

  select count(*) into v_open_sales from public.livestock_sales ls
   where ls.organization_id = p_organization_id and ls.project_id = p_project_id
     and ls.status in ('DRAFT','APPROVED')
     and exists (select 1 from public.livestock_sale_lines sl
                  where sl.sale_id = ls.id and sl.cohort_id = p_cohort_id);
  if v_open_sales > 0 then
    raise exception 'cannot close the batch: % sale(s) are not transferred', v_open_sales;
  end if;

  select reporting_currency into v_currency from public.investment_projects
   where id = p_project_id and organization_id = p_organization_id;

  select coalesce(sum(v.receivable_minor_units::bigint), 0),
         coalesce(sum(v.revenue_recognized_minor_units::bigint), 0),
         coalesce(sum(v.expenses_minor_units::bigint), 0)
    into v_receivable, v_revenue, v_expenses
  from public.livestock_batch_money_read v
  where v.cohort_id = p_cohort_id and v.currency = v_currency;
  if v_receivable > 0 then
    raise exception 'cannot close the batch: % minor units of recognized revenue is uncollected', v_receivable;
  end if;

  if exists (
    select 1 from public.livestock_batch_partners bp
    where bp.cohort_id = p_cohort_id
      and not exists (select 1 from public.livestock_batch_partner_money m
                      where m.partner_id = bp.id and m.kind = 'FUNDING')
  ) then
    raise exception 'cannot close the batch: a partner has no recorded contribution';
  end if;

  select coalesce(sum(amount_minor_units) filter (where kind = 'FUNDING'), 0)
    into v_money_in
  from public.livestock_batch_partner_money
  where cohort_id = p_cohort_id and currency = v_currency;

  v_result := v_revenue - v_expenses;
  v_id := gen_random_uuid();
  insert into public.livestock_batch_money_closes(
    id, organization_id, project_id, cohort_id, currency, money_in_minor_units,
    expenses_minor_units, revenue_minor_units, result_minor_units, close_note,
    closed_by, idempotency_key, request_hash
  ) values (
    v_id, p_organization_id, p_project_id, p_cohort_id, v_currency, v_money_in,
    v_expenses, v_revenue, v_result, trim(p_close_note),
    v_actor, v_key, v_hash
  );

  -- Owner decision 2026-12-05: a partner without a fixed percentage takes his
  -- contribution over the batch's total contributions. Fixed profit percentages
  -- are taken first, and the rest of the profit is split pro-rata. Join dates are
  -- kept and shown, never used in the arithmetic.
  select coalesce(sum(m.amount_minor_units) filter (where m.kind = 'FUNDING'), 0)
    into v_total_funding
  from public.livestock_batch_partner_money m
  where m.cohort_id = p_cohort_id and m.currency = v_currency;
  -- The pro-rata pool is split over the contributions of the partners who have
  -- no fixed percentage, so the whole remainder is allocated.
  select coalesce(sum(m.amount_minor_units), 0) into v_pool_funding
  from public.livestock_batch_partner_money m
  join public.livestock_batch_partners bp on bp.id = m.partner_id
  where m.cohort_id = p_cohort_id and m.currency = v_currency
    and m.kind = 'FUNDING' and bp.share_basis = 'PRO_RATA';

  -- Owner decision 2026-12-05: a fixed share is capped by the profit still
  -- available. Nothing is ever paid out of capital. Fixed partners are served
  -- first (in the order they were recorded); the pro-rata pool is what is left.
  v_profit_base := greatest(v_result, 0);
  v_available := v_profit_base;

  for v_partner in
    select * from public.livestock_batch_partners
    where cohort_id = p_cohort_id and organization_id = p_organization_id
    order by (share_basis = 'PRO_RATA'), recorded_at, id
  loop
    select coalesce(sum(amount_minor_units), 0) into v_contribution
    from public.livestock_batch_partner_money
    where partner_id = v_partner.id and kind = 'FUNDING' and currency = v_currency;

    if v_partner.share_basis = 'FIXED_REVENUE' then
      v_base := v_revenue;
      v_share := least((v_revenue::numeric * v_partner.share_bps / 10000)::bigint, v_available);
      v_available := v_available - v_share;
    elsif v_partner.share_basis = 'FIXED_PROFIT' then
      v_base := v_profit_base;
      v_share := least((v_profit_base::numeric * v_partner.share_bps / 10000)::bigint, v_available);
      v_available := v_available - v_share;
    else
      if v_prorata_pool is null then v_prorata_pool := v_available; end if;
      v_base := v_prorata_pool;
      v_share := case when v_pool_funding > 0
                      then (v_prorata_pool::numeric * v_contribution / v_pool_funding)::bigint
                      else 0 end;
    end if;

    select coalesce(sum(amount_minor_units), 0) into v_withdrawn
    from public.livestock_batch_partner_money
    where partner_id = v_partner.id and kind = 'WITHDRAWAL' and currency = v_currency;
    insert into public.livestock_batch_partner_shares(
      organization_id, project_id, cohort_id, close_id, partner_id, share_basis,
      share_bps, contribution_minor_units, total_contributions_minor_units,
      base_amount_minor_units, share_amount_minor_units,
      withdrawn_minor_units, net_due_minor_units, currency
    ) values (
      p_organization_id, p_project_id, p_cohort_id, v_id, v_partner.id, v_partner.share_basis,
      v_partner.share_bps, v_contribution,
      case when v_partner.share_basis = 'PRO_RATA' then v_pool_funding else v_total_funding end,
      v_base, v_share, v_withdrawn, v_share - v_withdrawn, v_currency
    );
  end loop;

  return v_id;
end $$;

-- ===========================================================================
-- 7. Read models. Every figure is a sum over posted facts.
-- ===========================================================================
create view public.livestock_batch_expenses_read with (security_invoker=on) as
select
  a.organization_id, a.project_id, a.cohort_id, a.currency, a.cost_category,
  sum(a.attributed_amount_minor_units)::bigint as amount_minor_units,
  count(*)::integer as attribution_count
from public.livestock_cohort_cost_attributions a
join public.journal_lines jl on jl.id = a.source_journal_line_id
where a.reversal_of_attribution_id is null
  and not exists (select 1 from public.livestock_cohort_cost_attributions r
                  where r.reversal_of_attribution_id = a.id)
  and not exists (select 1 from public.journal_batches rb where rb.reversal_of_batch_id = jl.batch_id)
group by a.organization_id, a.project_id, a.cohort_id, a.currency, a.cost_category;

-- Project overhead that was never attributed to a cohort, allocated over the
-- project's live heads. Kept separate from attributed cost so a reader can see
-- exactly how much of the batch cost is an allocation rather than a posting.
create view public.livestock_project_overhead_read with (security_invoker=on) as
with overhead as (
  select organization_id, project_id, currency, sum(expense_minor_units::bigint)::bigint as amount
  from public.project_cost_classification_read
  where classification_state = 'PROJECT_OVERHEAD'
  group by organization_id, project_id, currency
), heads as (
  select r.organization_id, r.project_id, sum(r.current_quantity)::bigint as live_heads
  from public.livestock_cohort_quantity_rollforward r
  group by r.organization_id, r.project_id
)
select o.organization_id, o.project_id, o.currency, o.amount,
  coalesce(h.live_heads, 0)::bigint as live_heads,
  case when coalesce(h.live_heads, 0) > 0
       then (o.amount::numeric / h.live_heads) else null end as amount_per_head
from overhead o
left join heads h on h.organization_id = o.organization_id and h.project_id = o.project_id;

create view public.livestock_batch_money_read with (security_invoker=on) as
with cohorts as (
  select c.id as cohort_id, c.organization_id, c.project_id, c.cohort_reference,
         h.name as herd_name, p.name as project_name, p.reporting_currency as currency,
         p.reporting_currency as reporting_currency, c.origin_date as opened_on
  from public.livestock_cohorts c
  join public.investment_projects p on p.id = c.project_id and p.organization_id = c.organization_id
  join public.livestock_herds h on (h.id, h.organization_id, h.project_id) = (c.herd_id, c.organization_id, c.project_id)
), money_in as (
  select cohort_id, currency,
    coalesce(sum(amount_minor_units) filter (where kind = 'FUNDING'), 0)::bigint as funded,
    coalesce(sum(amount_minor_units) filter (where kind = 'WITHDRAWAL'), 0)::bigint as withdrawn,
    count(distinct partner_id)::integer as partner_count
  from public.livestock_batch_partner_money
  group by cohort_id, currency
), attributed as (
  select cohort_id, currency, sum(amount_minor_units)::bigint as attributed_cost
  from public.livestock_batch_expenses_read
  group by cohort_id, currency
), overhead as (
  select r.cohort_id, p.reporting_currency as currency,
    case when o.live_heads > 0
         then (o.amount::numeric * r.current_quantity / o.live_heads)::bigint else 0 end as overhead_share
  from public.livestock_cohort_quantity_rollforward r
  join public.investment_projects p
    on p.id = r.project_id and p.organization_id = r.organization_id
  join public.livestock_project_overhead_read o
    on o.organization_id = r.organization_id and o.project_id = r.project_id
   and o.currency = p.reporting_currency
), results as (
  select cohort_id, currency,
    recognized_revenue_minor_units::bigint as revenue,
    cash_collected_minor_units::bigint as collected,
    receivable_outstanding_minor_units::bigint as receivable,
    unsold_live_quantity::bigint as live_heads,
    sale_out::bigint as sold_heads
  from public.livestock_cohort_results_read
), bookings as (
  select b.cohort_id, b.currency,
    coalesce(sum(b.total_minor_units) filter (where b.status = 'DELIVERED'), 0)::bigint as delivered_total,
    coalesce(sum(b.remaining_minor_units) filter (where b.status = 'DELIVERED'), 0)::bigint as delivered_uncollected,
    count(*) filter (where b.status in ('OPEN','ALLOCATED'))::integer as open_bookings
  from (
    select se.cohort_id, sb.currency, sb.status, sb.total_minor_units, sb.remaining_minor_units
    from public.livestock_slaughter_bookings sb
    join public.livestock_slaughter_events se on se.id = sb.slaughter_event_id
  ) b
  group by b.cohort_id, b.currency
), cash as (
  select project_id, currency, cash_balance_minor_units
  from public.project_financial_position_read
), closes as (
  select c.cohort_id, c.closed_at, c.result_minor_units, c.revenue_minor_units, c.expenses_minor_units,
    (greatest(c.result_minor_units, 0) - coalesce((
      select sum(sh.share_amount_minor_units) from public.livestock_batch_partner_shares sh
      where sh.close_id = c.id), 0))::bigint as unallocated
  from public.livestock_batch_money_closes c
), booking_revenue as (
  select r.cohort_id, r.currency,
    sum(r.recognized_revenue_minor_units)::bigint as recognized,
    sum(r.deposit_collected_minor_units)::bigint as deposits
  from public.livestock_booking_recognitions r
  group by r.cohort_id, r.currency
), kg as (
  select se.cohort_id,
    sum(coalesce(b.delivered_weight_kg, 0))::numeric as sold_kg,
    sum(b.total_minor_units)::bigint as sold_amount
  from public.livestock_booking_recognitions r
  join public.livestock_slaughter_bookings b on b.id = r.booking_id
  join public.livestock_slaughter_events se on se.id = b.slaughter_event_id
  group by se.cohort_id
), slaughter_heads as (
  select cohort_id, sum(heads)::bigint as heads
  from public.livestock_slaughter_events group by cohort_id
), cycle as (
  select cy.cohort_id, cy.animal_kind, cy.opened_on, cy.planned_close_on
  from public.livestock_batch_cycles cy
)
select
  c.cohort_id, c.organization_id, c.project_id, c.cohort_reference, c.herd_name, c.project_name,
  c.currency,
  (c.currency = c.reporting_currency) as is_reporting_currency,
  coalesce(m.funded, 0)::text as money_in_minor_units,
  coalesce(m.withdrawn, 0)::text as withdrawals_minor_units,
  coalesce(m.partner_count, 0) as partner_count,
  coalesce(a.attributed_cost, 0)::text as attributed_expenses_minor_units,
  coalesce(o.overhead_share, 0)::text as overhead_share_minor_units,
  (coalesce(a.attributed_cost, 0) + coalesce(o.overhead_share, 0))::text as expenses_minor_units,
  (coalesce(r.revenue, 0) + coalesce(br.recognized, 0))::text as revenue_recognized_minor_units,
  (coalesce(r.collected, 0) + coalesce(br.deposits, 0))::text as revenue_collected_minor_units,
  (coalesce(r.receivable, 0)
   + coalesce(br.recognized, 0) - coalesce(br.deposits, 0))::text as receivable_minor_units,
  coalesce(br.recognized, 0)::text as booking_revenue_minor_units,
  coalesce(bk.delivered_total, 0)::text as bookings_delivered_minor_units,
  coalesce(bk.delivered_uncollected, 0)::text as bookings_uncollected_minor_units,
  coalesce(bk.open_bookings, 0) as open_bookings,
  coalesce(cash.cash_balance_minor_units::text, '0') as cash_balance_minor_units,
  (coalesce(r.revenue, 0) + coalesce(br.recognized, 0)
   - coalesce(a.attributed_cost, 0) - coalesce(o.overhead_share, 0))::text
    as result_minor_units,
  case when coalesce(m.funded, 0) > 0
       then round((coalesce(r.revenue, 0) + coalesce(br.recognized, 0)
                   - coalesce(a.attributed_cost, 0) - coalesce(o.overhead_share, 0))::numeric
                  * 10000 / m.funded)::bigint
       else null end as return_bps,
  case when (coalesce(r.revenue, 0) + coalesce(br.recognized, 0)) > 0
       then round((coalesce(r.revenue, 0) + coalesce(br.recognized, 0)
                   - coalesce(a.attributed_cost, 0) - coalesce(o.overhead_share, 0))::numeric
                  * 10000 / (coalesce(r.revenue, 0) + coalesce(br.recognized, 0)))::bigint
       else null end as margin_bps,
  coalesce(r.live_heads, 0) as live_heads,
  coalesce(r.sold_heads, 0) as sold_heads,
  coalesce(cy.animal_kind, 'OTHER') as animal_kind,
  coalesce(cy.opened_on, c.opened_on) as opened_on,
  cy.planned_close_on,
  case when cl.closed_at is not null then 'CLOSED'
       when coalesce(m.funded, 0) > 0 then 'RUNNING'
       else 'OPEN' end as cycle_status,
  cl.closed_at, cl.result_minor_units::text as closed_result_minor_units,
  cl.unallocated::text as unallocated_minor_units,
  coalesce(kg.sold_kg, 0) as sold_weight_kg,
  -- Cost per kg sold: the head cost of the slaughtered heads over the kg delivered.
  case when coalesce(kg.sold_kg, 0) > 0
        and (coalesce(r.live_heads,0) + coalesce(r.sold_heads,0) + coalesce(sh.heads,0)) > 0
       then round((coalesce(a.attributed_cost, 0) + coalesce(o.overhead_share, 0))::numeric
                  * coalesce(sh.heads,0)
                  / (coalesce(r.live_heads,0) + coalesce(r.sold_heads,0) + coalesce(sh.heads,0))
                  / kg.sold_kg)::bigint
       else null end as cost_per_kg_sold_minor_units,
  case when coalesce(kg.sold_kg, 0) > 0
       then round(kg.sold_amount::numeric / kg.sold_kg)::bigint else null end as price_per_kg_minor_units
from cohorts c
left join kg on kg.cohort_id = c.cohort_id
left join slaughter_heads sh on sh.cohort_id = c.cohort_id
left join cycle cy on cy.cohort_id = c.cohort_id
left join money_in m on m.cohort_id = c.cohort_id and m.currency = c.currency
left join attributed a on a.cohort_id = c.cohort_id and a.currency = c.currency
left join overhead o on o.cohort_id = c.cohort_id and o.currency = c.currency
left join results r on r.cohort_id = c.cohort_id and r.currency = c.currency
left join booking_revenue br on br.cohort_id = c.cohort_id and br.currency = c.currency
left join bookings bk on bk.cohort_id = c.cohort_id and bk.currency = c.currency
left join cash on cash.project_id = c.project_id and cash.currency = c.currency
left join closes cl on cl.cohort_id = c.cohort_id;

create view public.livestock_batch_partners_read with (security_invoker=on) as
with money as (
  select partner_id, currency,
    coalesce(sum(amount_minor_units) filter (where kind = 'FUNDING'), 0)::bigint as paid_in,
    coalesce(sum(amount_minor_units) filter (where kind = 'WITHDRAWAL'), 0)::bigint as drawn,
    count(*)::integer as money_entries
  from public.livestock_batch_partner_money
  group by partner_id, currency
)
select
  bp.id as partner_id, bp.organization_id, bp.project_id, bp.cohort_id,
  c.cohort_reference, pt.legal_name, bp.partner_role, bp.share_basis, bp.share_bps,
  bp.joined_on, bp.recorded_at,
  coalesce(m.currency, p.reporting_currency) as currency,
  coalesce(m.paid_in, 0)::text as paid_in_minor_units,
  coalesce(m.drawn, 0)::text as drawn_minor_units,
  coalesce(m.money_entries, 0) as money_entries,
  s.share_amount_minor_units::text as share_minor_units,
  s.contribution_minor_units::text as share_contribution_minor_units,
  s.total_contributions_minor_units::text as share_total_contributions_minor_units,
  s.base_amount_minor_units::text as share_base_minor_units,
  s.net_due_minor_units::text as net_due_minor_units,
  s.withdrawn_minor_units::text as drawn_at_close_minor_units,
  s.close_id, cl.closed_at
from public.livestock_batch_partners bp
join public.parties pt on pt.id = bp.party_id
join public.livestock_cohorts c on c.id = bp.cohort_id
join public.investment_projects p on p.id = bp.project_id
left join money m on m.partner_id = bp.id
left join public.livestock_batch_partner_shares s on s.partner_id = bp.id
left join public.livestock_batch_money_closes cl on cl.id = s.close_id;

-- One row per registered animal: its share of every recorded batch cost, the
-- loss it carries for dead heads, and the realized price where a sale exists.
create view public.livestock_animal_cost_read with (security_invoker=on) as
with cohort_cost as (
  select e.cohort_id, e.currency,
    sum(e.amount_minor_units) filter (where e.cost_category = 'ACQUISITION')::bigint as acquisition,
    sum(e.amount_minor_units) filter (where e.cost_category = 'FEED')::bigint as feed,
    sum(e.amount_minor_units) filter (where e.cost_category = 'HEALTH')::bigint as health,
    sum(e.amount_minor_units) filter (where e.cost_category in ('LABOR','FACILITIES'))::bigint as labour_facilities,
    sum(e.amount_minor_units) filter (where e.cost_category in ('TRANSPORT','OTHER'))::bigint as other_cost,
    sum(e.amount_minor_units)::bigint as total_cost
  from public.livestock_batch_expenses_read e
  group by e.cohort_id, e.currency
), heads as (
  select r.cohort_id,
    r.current_quantity::bigint as live_heads,
    r.mortality::bigint as dead_heads
  from public.livestock_cohort_quantity_rollforward r
), sold as (
  select sl.cohort_id, sum(sl.quantity)::bigint as sold_heads
  from public.livestock_sale_lines sl
  join public.livestock_sale_recognitions r on r.sale_id = sl.sale_id
  group by sl.cohort_id
), slaughtered as (
  select se.cohort_id,
    sum(se.heads)::bigint as slaughtered_heads,
    sum(case when se.weight_basis = 'CARCASS' then se.total_weight_kg else 0 end) as carcass_weight_kg
  from public.livestock_slaughter_events se
  group by se.cohort_id
), overhead as (
  select r.cohort_id, p.reporting_currency as currency,
    case when o.live_heads > 0
         then (o.amount::numeric * r.current_quantity / o.live_heads)::bigint else 0 end as overhead_share
  from public.livestock_cohort_quantity_rollforward r
  join public.investment_projects p
    on p.id = r.project_id and p.organization_id = r.organization_id
  join public.livestock_project_overhead_read o
    on o.organization_id = r.organization_id and o.project_id = r.project_id
   and o.currency = p.reporting_currency
)
select
  a.id as animal_id, a.organization_id, a.project_id, a.identification_cohort_id as cohort_id,
  ar.owner_number, a.sex, ar.entry_date, ar.entry_weight_kg,
  ar.status as animal_status, ex.exit_type,
  p.reporting_currency as currency,
  coalesce(h.live_heads, 0) as live_heads,
  coalesce(h.dead_heads, 0) as dead_heads,
  coalesce(sd.sold_heads, 0) as sold_heads,
  coalesce(sl.slaughtered_heads, 0) as slaughtered_heads,
  (coalesce(h.live_heads, 0) + coalesce(sd.sold_heads, 0) + coalesce(sl.slaughtered_heads, 0))
    as productive_heads,
  (coalesce(h.live_heads, 0) + coalesce(sd.sold_heads, 0) + coalesce(sl.slaughtered_heads, 0)
    + coalesce(h.dead_heads, 0)) as total_heads,
  (coalesce(cc.total_cost, 0) + coalesce(ov.overhead_share, 0))::text as batch_cost_minor_units,
  coalesce(cc.acquisition, 0)::text as acquisition_cost_minor_units,
  coalesce(cc.feed, 0)::text as feed_cost_minor_units,
  coalesce(cc.health, 0)::text as health_cost_minor_units,
  (coalesce(cc.labour_facilities, 0) + coalesce(ov.overhead_share, 0))::text
    as labour_utilities_cost_minor_units,
  coalesce(cc.other_cost, 0)::text as other_cost_minor_units,
  case when (coalesce(h.live_heads,0) + coalesce(sd.sold_heads,0) + coalesce(sl.slaughtered_heads,0)) > 0
       then ((coalesce(cc.total_cost, 0) + coalesce(ov.overhead_share, 0))::numeric
             / (coalesce(h.live_heads,0) + coalesce(sd.sold_heads,0) + coalesce(sl.slaughtered_heads,0)))::bigint
       else null end as head_cost_minor_units,
  case when (coalesce(h.live_heads,0) + coalesce(sd.sold_heads,0) + coalesce(sl.slaughtered_heads,0)) > 0
        and (coalesce(h.live_heads,0) + coalesce(sd.sold_heads,0) + coalesce(sl.slaughtered_heads,0)
             + coalesce(h.dead_heads,0)) > 0
       then ((coalesce(cc.total_cost, 0) + coalesce(ov.overhead_share, 0))::numeric * coalesce(h.dead_heads,0)
             / (coalesce(h.live_heads,0) + coalesce(sd.sold_heads,0) + coalesce(sl.slaughtered_heads,0)
                + coalesce(h.dead_heads,0))
             / (coalesce(h.live_heads,0) + coalesce(sd.sold_heads,0) + coalesce(sl.slaughtered_heads,0)))::bigint
       else null end as loss_share_minor_units,
  case when coalesce(sl.slaughtered_heads, 0) > 0
       then (sl.carcass_weight_kg / sl.slaughtered_heads) else null end as carcass_weight_per_head_kg,
  -- Average recognized selling price per sold or slaughtered head, and the
  -- margin over the head cost. Both are null until something is recognized.
  case when (coalesce(sd.sold_heads, 0) + coalesce(sl.slaughtered_heads, 0)) > 0
        and mr.revenue > 0
       then round(mr.revenue::numeric / (coalesce(sd.sold_heads, 0) + coalesce(sl.slaughtered_heads, 0)))::bigint
       else null end as selling_price_per_head_minor_units,
  case when (coalesce(sd.sold_heads, 0) + coalesce(sl.slaughtered_heads, 0)) > 0
        and mr.revenue > 0
        and (coalesce(h.live_heads,0) + coalesce(sd.sold_heads,0) + coalesce(sl.slaughtered_heads,0)) > 0
       then (round(mr.revenue::numeric / (coalesce(sd.sold_heads, 0) + coalesce(sl.slaughtered_heads, 0)))
             - ((coalesce(cc.total_cost, 0) + coalesce(ov.overhead_share, 0))::numeric
                / (coalesce(h.live_heads,0) + coalesce(sd.sold_heads,0) + coalesce(sl.slaughtered_heads,0))))::bigint
       else null end as margin_per_head_minor_units
from public.livestock_animals a
join public.investment_projects p on p.id = a.project_id and p.organization_id = a.organization_id
left join public.livestock_animal_register_read ar on ar.animal_id = a.id
left join public.livestock_animal_exits ex on ex.animal_id = a.id
left join cohort_cost cc on cc.cohort_id = a.identification_cohort_id and cc.currency = p.reporting_currency
left join heads h on h.cohort_id = a.identification_cohort_id
left join sold sd on sd.cohort_id = a.identification_cohort_id
left join slaughtered sl on sl.cohort_id = a.identification_cohort_id
left join overhead ov on ov.cohort_id = a.identification_cohort_id and ov.currency = p.reporting_currency
left join (
  select cohort_id, currency, revenue_recognized_minor_units::bigint as revenue
  from public.livestock_batch_money_read
) mr on mr.cohort_id = a.identification_cohort_id and mr.currency = p.reporting_currency;

-- ===========================================================================
-- 8. RLS and grants: members read; no browser writes; commands are the only path.
-- ===========================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'livestock_batch_partners','livestock_batch_partner_money',
    'livestock_batch_money_closes','livestock_batch_partner_shares','livestock_batch_cycles',
    'livestock_booking_recognitions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_active_member(organization_id))', t || '_read', t);
    execute format('revoke all on public.%I from public,anon,authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

revoke all on public.livestock_batch_expenses_read, public.livestock_project_overhead_read,
  public.livestock_batch_money_read, public.livestock_batch_partners_read,
  public.livestock_animal_cost_read from public, anon;
grant select on public.livestock_batch_expenses_read, public.livestock_project_overhead_read,
  public.livestock_batch_money_read, public.livestock_batch_partners_read,
  public.livestock_animal_cost_read to authenticated;

revoke all on function public.add_livestock_batch_partner(uuid,uuid,uuid,uuid,text,text,integer,date,text)
  from public, anon, authenticated;
revoke all on function public.set_livestock_batch_cycle(uuid,uuid,uuid,text,date,date,text)
  from public, anon, authenticated;
revoke all on function public.recognize_livestock_booking_revenue(uuid,uuid,uuid,uuid,text)
  from public, anon, authenticated;
revoke all on function public.update_livestock_batch_partner_agreement(uuid,uuid,text,text,integer)
  from public, anon, authenticated;
revoke all on function public.record_livestock_batch_partner_money(uuid,uuid,uuid,uuid,text,bigint,date,uuid,text,text)
  from public, anon, authenticated;
revoke all on function public.close_livestock_batch_money(uuid,uuid,uuid,text,text)
  from public, anon, authenticated;

grant execute on function public.add_livestock_batch_partner(uuid,uuid,uuid,uuid,text,text,integer,date,text)
  to authenticated;
grant execute on function public.set_livestock_batch_cycle(uuid,uuid,uuid,text,date,date,text)
  to authenticated;
grant execute on function public.recognize_livestock_booking_revenue(uuid,uuid,uuid,uuid,text)
  to authenticated;
grant execute on function public.update_livestock_batch_partner_agreement(uuid,uuid,text,text,integer)
  to authenticated;
grant execute on function public.record_livestock_batch_partner_money(uuid,uuid,uuid,uuid,text,bigint,date,uuid,text,text)
  to authenticated;
grant execute on function public.close_livestock_batch_money(uuid,uuid,uuid,text,text)
  to authenticated;
