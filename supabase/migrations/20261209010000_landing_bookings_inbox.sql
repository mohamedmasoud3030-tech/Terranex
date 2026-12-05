-- Landing bookings inbox: the public landing page saves pending booking
-- requests in public.landing_bookings through the restricted landing_writer
-- role (insert-only). This migration lets an active member of the livestock
-- organization read those pending requests inside the app bookings screen.
-- Read-only: it adds no write path for the app, and nothing public.

-- The landing deployment creates this table on the hosted project; replaying
-- migrations on a disposable database needs it too. IF NOT EXISTS keeps the
-- hosted definition untouched.
create table if not exists public.landing_bookings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 2 and 80),
  phone text not null check (phone ~ '^\+?[0-9]{10,13}$'),
  portion text not null check (portion in ('ربع', 'نصف', 'كامل')),
  delivery_date date not null,
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'pending',
  source text not null default 'landing',
  ip_hash text
);

-- Pending landing requests for one livestock project, for its active members.
-- The function is the only app read path: the table itself stays default-deny.
create or replace function public.list_landing_bookings(
  p_organization_id uuid, p_project_id uuid
)
returns table(
  id uuid, name text, phone text, portion text,
  delivery_date date, note text, created_at timestamptz
)
language plpgsql security definer
set search_path=pg_catalog,public as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);

  return query
    select l.id, l.name, l.phone, l.portion, l.delivery_date, l.note, l.created_at
    from public.landing_bookings l
    where l.status = 'pending'
    order by l.delivery_date asc, l.created_at asc
    limit 200;
end $$;

revoke all on function public.list_landing_bookings(uuid,uuid) from public, anon;
grant execute on function public.list_landing_bookings(uuid,uuid) to authenticated;

comment on function public.list_landing_bookings(uuid,uuid) is
  'Landing page booking requests (pending only) shown in the livestock bookings screen. Read-only; the landing keeps its own restricted write role.';
