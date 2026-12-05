-- Landing bookings. Written only by /api/book with the service key (RLS on, no public policy).
create table if not exists public.landing_bookings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 2 and 80),
  phone text not null,
  portion text not null check (portion in ('ربع','نصف','كامل')),
  delivery_date date not null,
  note text,
  status text not null default 'pending',
  source text not null default 'landing'
);
alter table public.landing_bookings enable row level security;
