-- A farm thinks in pens, not only in batches. The batch stays the accounting
-- unit; the pen is the physical one: where a head stands today, which heads are
-- fed and counted together, and which group a treatment or a withdrawal covers.
--
-- A head's pen is current state on its profile with the date it moved in, so the
-- animals screen shows it without a history join. Assignment history is not kept
-- here on purpose: the pen is a place, not a ledger, and inventing a history
-- table would claim a record the farm never asked for.
create table if not exists public.livestock_pens (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  name text not null check (char_length(trim(name)) between 1 and 60),
  capacity_heads integer check (capacity_heads is null or capacity_heads > 0),
  note text check (note is null or char_length(trim(note)) between 2 and 500),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  unique (id, organization_id, project_id),
  unique (project_id, name),
  foreign key (project_id, organization_id)
    references public.investment_projects(id, organization_id) on delete restrict
);

create index if not exists livestock_pens_project_idx on public.livestock_pens(project_id, name);

-- The pen link lives on the animal profile, so every step below is guarded on
-- that table being present, the way the rest of the livestock chain is: the
-- forward-upgrade suites replay this directory without the earlier livestock
-- stages, and a database without them keeps working untouched.
do $livestock_pens$
begin
  if to_regclass('public.livestock_animal_profiles') is null then
    raise notice 'livestock animal tables absent: the pen link and the pens read model are not added';
    return;
  end if;

  execute $ddl$
    alter table public.livestock_animal_profiles add column if not exists pen_id uuid
  $ddl$;
  execute $ddl$
    alter table public.livestock_animal_profiles add column if not exists pen_since date
  $ddl$;
  execute $ddl$
    alter table public.livestock_animal_profiles
      add constraint livestock_animal_profiles_pen_fk
      foreign key (pen_id, organization_id, project_id)
      references public.livestock_pens(id, organization_id, project_id) on delete restrict
  $ddl$;
  execute $ddl$
    create index if not exists livestock_animal_profiles_pen_idx
      on public.livestock_animal_profiles(pen_id)
  $ddl$;
  execute $view$
    create view public.livestock_pens_read with (security_invoker=on) as
    select
      p.id as pen_id, p.organization_id, p.project_id, p.name, p.capacity_heads, p.note,
      count(pr.animal_id)::integer as heads
    from public.livestock_pens p
    left join public.livestock_animal_profiles pr on pr.pen_id = p.id
    group by p.id, p.organization_id, p.project_id, p.name, p.capacity_heads, p.note
  $view$;
  execute $ddl$ revoke all on public.livestock_pens_read from public, anon $ddl$;
  execute $ddl$ grant select on public.livestock_pens_read to authenticated $ddl$;
end $livestock_pens$;

-- Creating a pen twice with the same name updates its capacity and note instead
-- of failing: the owner types "حظيرة ١" again when he means the same pen.
create function public.create_livestock_pen(
  p_organization_id uuid, p_project_id uuid, p_name text,
  p_capacity_heads integer, p_note text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
  v_name text := trim(coalesce(p_name, ''));
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  if char_length(v_name) < 1 or char_length(v_name) > 60 then
    raise exception 'livestock pen name must be between 1 and 60 characters';
  end if;
  if p_capacity_heads is not null and p_capacity_heads <= 0 then
    raise exception 'livestock pen capacity must be a positive number of heads';
  end if;
  if p_note is not null and char_length(trim(p_note)) > 500 then
    raise exception 'livestock pen note is too long';
  end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);

  insert into public.livestock_pens(
    organization_id, project_id, name, capacity_heads, note, recorded_by
  ) values (
    p_organization_id, p_project_id, v_name, p_capacity_heads,
    nullif(trim(coalesce(p_note, '')), ''), v_actor
  )
  on conflict (project_id, name) do update
    set capacity_heads = excluded.capacity_heads,
        note = coalesce(excluded.note, public.livestock_pens.note)
  returning id into v_id;

  return v_id;
end $$;

-- Moving a head to a pen (or out of every pen, with a null pen) writes the
-- current place only. The animal must already have a profile in this project.
create function public.assign_livestock_animal_pen(
  p_organization_id uuid, p_project_id uuid, p_animal_id uuid, p_pen_id uuid, p_since date
) returns void language plpgsql security definer
set search_path=pg_catalog,public as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'authentication required'; end if;
  if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
  perform public.gf020_require_project(p_organization_id, p_project_id);

  if p_pen_id is not null and not exists (
    select 1 from public.livestock_pens p
    where p.id = p_pen_id
      and p.organization_id = p_organization_id
      and p.project_id = p_project_id
  ) then
    raise exception 'livestock pen not found in this project';
  end if;

  update public.livestock_animal_profiles
     set pen_id = p_pen_id,
         pen_since = case when p_pen_id is null then null else coalesce(p_since, current_date) end
   where animal_id = p_animal_id
     and organization_id = p_organization_id
     and project_id = p_project_id;

  if not found then
    raise exception 'livestock animal profile not found in this project';
  end if;
end $$;

-- Default-deny RLS, read for members, writes only through the functions above.
alter table public.livestock_pens enable row level security;
alter table public.livestock_pens force row level security;
create policy livestock_pens_read on public.livestock_pens
  for select to authenticated using (public.is_active_member(organization_id));
revoke all on public.livestock_pens from public, anon, authenticated;
grant select on public.livestock_pens to authenticated;

revoke all on function
  public.create_livestock_pen(uuid,uuid,text,integer,text),
  public.assign_livestock_animal_pen(uuid,uuid,uuid,uuid,date)
from public, anon, authenticated;
grant execute on function
  public.create_livestock_pen(uuid,uuid,text,integer,text),
  public.assign_livestock_animal_pen(uuid,uuid,uuid,uuid,date)
to authenticated;

comment on table public.livestock_pens is
  'A physical pen/barn inside a project. The batch stays the accounting unit; the pen is where heads stand today.';
comment on column public.livestock_animal_profiles.pen_id is
  'The pen the head stands in now, with pen_since the day it moved in. Null means no pen recorded.';
comment on view public.livestock_pens_read is
  'Pens with the number of heads standing in each, counted from the animal profiles.';
