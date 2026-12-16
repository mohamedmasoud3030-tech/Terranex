-- Landing bookings. New isolated table: RLS on, NO policy (nobody reads/writes it directly).
-- The only way in is public.submit_landing_booking (validates, inserts a pending row).
create table if not exists public.landing_bookings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 2 and 80),
  phone text not null check (phone ~ '^\+?[0-9]{10,13}$'),
  portion text not null check (portion in ('ربع','نصف','كامل','بالكيلو')),
  delivery_date date not null,
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'pending',
  source text not null default 'landing'
);
alter table public.landing_bookings enable row level security;
revoke all on public.landing_bookings from anon, authenticated;

create or replace function public.submit_landing_booking(p_name text, p_phone text, p_portion text, p_date date, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_date <= (now() at time zone 'Africa/Cairo')::date then raise exception 'invalid date'; end if;
  insert into public.landing_bookings(name, phone, portion, delivery_date, note)
  values (btrim(p_name), p_phone, p_portion, p_date, nullif(btrim(coalesce(p_note,'')), ''));
end $$;
revoke all on function public.submit_landing_booking(text,text,text,date,text) from public;
grant execute on function public.submit_landing_booking(text,text,text,date,text) to anon;

-- Server-side saving (api/book.js with the service key). The public function is locked (no anon/authenticated).
alter table public.landing_bookings add column if not exists ip_hash text;
create index if not exists landing_bookings_ip_hash_idx on public.landing_bookings (ip_hash, created_at);
revoke execute on function public.submit_landing_booking(text,text,text,date,text) from public, anon, authenticated;
grant execute on function public.submit_landing_booking(text,text,text,date,text) to service_role;

-- Booking channel: one row. The owner opens/closes the channel from /admin.html.
-- RLS on, no policy; reached only through landing_channel_read / landing_channel_write.
create table if not exists public.landing_channel (
  id smallint primary key default 1 check (id = 1),
  manual_closed boolean not null default false,
  weekdays smallint[] not null default '{0,1,2,3,4,5,6}',
  open_time time not null default '09:00',
  close_time time not null default '21:00',
  updated_at timestamptz not null default now(),
  constraint landing_channel_hours check (open_time < close_time)
);
alter table public.landing_channel enable row level security;
revoke all on public.landing_channel from anon, authenticated;
insert into public.landing_channel (id) values (1) on conflict (id) do nothing;

create or replace function public.landing_channel_read()
returns json language sql security definer set search_path = public stable as $$
  select json_build_object(
    'manual_closed', c.manual_closed,
    'weekdays', c.weekdays,
    'open_time', to_char(c.open_time, 'HH24:MI'),
    'close_time', to_char(c.close_time, 'HH24:MI'),
    'now', to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD"T"HH24:MI:SS'),
    'dow', extract(dow from now() at time zone 'Africa/Cairo')::int,
    'updated_at', c.updated_at
  )
  from public.landing_channel c where c.id = 1;
$$;

create or replace function public.landing_channel_write(p_manual_closed boolean, p_weekdays smallint[], p_open_time time, p_close_time time)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_weekdays is null or array_length(p_weekdays, 1) is null then raise exception 'weekdays required'; end if;
  if exists (select 1 from unnest(p_weekdays) d where d < 0 or d > 6) then raise exception 'bad weekday'; end if;
  if p_open_time is null or p_close_time is null or p_open_time >= p_close_time then raise exception 'bad hours'; end if;
  update public.landing_channel
     set manual_closed = coalesce(p_manual_closed, manual_closed),
         weekdays = p_weekdays,
         open_time = p_open_time,
         close_time = p_close_time,
         updated_at = now()
   where id = 1;
end $$;

revoke all on function public.landing_channel_read() from public;
revoke all on function public.landing_channel_write(boolean, smallint[], time, time) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.landing_channel_read() to service_role';
    execute 'grant execute on function public.landing_channel_write(boolean, smallint[], time, time) to service_role';
  end if;
  if exists (select 1 from pg_roles where rolname = 'landing_writer') then
    execute 'grant execute on function public.landing_channel_read() to landing_writer';
    execute 'grant execute on function public.landing_channel_write(boolean, smallint[], time, time) to landing_writer';
  end if;
end $$;
