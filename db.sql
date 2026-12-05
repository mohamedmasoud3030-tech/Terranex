-- Landing bookings. New isolated table: RLS on, NO policy (nobody reads/writes it directly).
-- The only way in is public.submit_landing_booking (validates, inserts a pending row).
create table if not exists public.landing_bookings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 2 and 80),
  phone text not null check (phone ~ '^\+?[0-9]{10,13}$'),
  portion text not null check (portion in ('ربع','نصف','كامل')),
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
