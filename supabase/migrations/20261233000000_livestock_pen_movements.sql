-- Each barn keeps its own story.
--
-- The pens migration left the pen as a place: where a head stands today, kept on
-- the profile, with no history, because the farm had not asked for one. It has
-- now. The owner wants, for every barn: the numbers standing inside it right
-- now, what came in and what went out, why it happened (birth, purchase, sale,
-- slaughter, death, a move between barns), and the barn's own archive.
--
-- This adds the place ledger and nothing else:
--   * the batch stays the accounting unit; a pen movement posts no cost, no
--     revenue and no quantity event, and the mortality, slaughter and sale
--     commands keep their own ledgers exactly as they are;
--   * the current place stays on the animal profile, so the pens screen and the
--     head card keep reading it without a history join, and every write goes
--     through one command that appends the movement and moves the head in the
--     same transaction;
--   * when a head leaves the farm, the exit row that already records it closes
--     the head's place too (trigger below), so no screen can forget the barn.
--
-- Every row is append-only: a movement is what happened, and a correction is a
-- new movement, never an edit.
do $pen_movements$
begin
  if to_regclass('public.livestock_pens') is null
     or to_regclass('public.livestock_animal_profiles') is null
     or to_regclass('public.livestock_animals') is null then
    raise notice 'livestock pens absent: the pen ledger and its read models are not added';
    return;
  end if;

  -- -------------------------------------------------------------------------
  -- 1. The ledger. One row per head per movement: from a pen, to a pen, or
  --    both when the head only changed pens.
  -- -------------------------------------------------------------------------
  create table if not exists public.livestock_pen_movements (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null,
    project_id uuid not null,
    animal_id uuid not null,
    from_pen_id uuid,
    to_pen_id uuid,
    reason text not null check (reason in
      ('BIRTH', 'PURCHASE', 'SALE', 'SLAUGHTER', 'DEATH', 'TRANSFER', 'OTHER')),
    occurred_on date not null,
    note text check (note is null or char_length(trim(note)) between 2 and 500),
    recorded_by uuid not null references auth.users(id) on delete restrict,
    recorded_at timestamptz not null default now(),
    idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
    request_hash text not null check (char_length(request_hash) = 64),
    unique (organization_id, idempotency_key, animal_id),
    -- A movement always touches at least one pen, and never the same one twice.
    constraint livestock_pen_movements_touches_a_pen
      check (from_pen_id is not null or to_pen_id is not null),
    constraint livestock_pen_movements_changes_place
      check (from_pen_id is distinct from to_pen_id),
    -- The reason has to match the direction the head travelled.
    constraint livestock_pen_movements_reason_matches_direction check (
      case
        when from_pen_id is null then reason in ('BIRTH', 'PURCHASE', 'OTHER')
        when to_pen_id is null then reason in ('SALE', 'SLAUGHTER', 'DEATH', 'OTHER')
        else reason in ('TRANSFER', 'OTHER')
      end
    ),
    foreign key (animal_id, organization_id, project_id)
      references public.livestock_animals(id, organization_id, project_id) on delete restrict,
    foreign key (from_pen_id, organization_id, project_id)
      references public.livestock_pens(id, organization_id, project_id) on delete restrict,
    foreign key (to_pen_id, organization_id, project_id)
      references public.livestock_pens(id, organization_id, project_id) on delete restrict,
    foreign key (project_id, organization_id)
      references public.investment_projects(id, organization_id) on delete restrict
  );

  create index if not exists livestock_pen_movements_project_idx
    on public.livestock_pen_movements(project_id, occurred_on desc);
  create index if not exists livestock_pen_movements_in_idx
    on public.livestock_pen_movements(to_pen_id, occurred_on desc) where to_pen_id is not null;
  create index if not exists livestock_pen_movements_out_idx
    on public.livestock_pen_movements(from_pen_id, occurred_on desc) where from_pen_id is not null;
  create index if not exists livestock_pen_movements_animal_idx
    on public.livestock_pen_movements(animal_id, occurred_on desc);
  create index if not exists livestock_pen_movements_command_idx
    on public.livestock_pen_movements(organization_id, idempotency_key);

  -- The archive is the record: nothing rewrites it.
  create function public.livestock_pen_movements_immutable() returns trigger
  language plpgsql set search_path=pg_catalog,public as $$
  begin
    raise exception 'livestock pen movements are append-only';
  end $$;

  drop trigger if exists livestock_pen_movements_no_rewrite on public.livestock_pen_movements;
  create trigger livestock_pen_movements_no_rewrite
    before update or delete on public.livestock_pen_movements
    for each row execute function public.livestock_pen_movements_immutable();

  -- -------------------------------------------------------------------------
  -- 1b. The head's place may move; its entry facts may not.
  --
  -- The profile table is guarded as append-only, which is right for the facts a
  -- head entered the farm with. The current place is not one of those facts: it
  -- is state that changes every time a head changes barn, and the pens
  -- migration already writes it. Until now that write was refused by the guard,
  -- so the per-head move never actually worked. The guard stays, narrowed: a
  -- profile update that changes nothing but pen_id and pen_since is the place
  -- moving, and everything else is still refused, as is a delete.
  -- -------------------------------------------------------------------------
  create function public.livestock_animal_profile_pen_guard() returns trigger
  language plpgsql set search_path=pg_catalog,public as $$
  begin
    if tg_op = 'DELETE' then
      raise exception 'livestock animal profile entry facts are append-only';
    end if;
    -- Everything except the place has to be exactly as it was. Comparing the
    -- rows as json keeps this correct when a later migration adds a column.
    if (to_jsonb(new) - 'pen_id' - 'pen_since') = (to_jsonb(old) - 'pen_id' - 'pen_since') then
      return new;
    end if;
    raise exception 'livestock animal profile entry facts are append-only';
  end $$;

  drop trigger if exists livestock_animal_profiles_no_change on public.livestock_animal_profiles;
  drop trigger if exists livestock_animal_profiles_pen_guard on public.livestock_animal_profiles;
  create trigger livestock_animal_profiles_pen_guard
    before update or delete on public.livestock_animal_profiles
    for each row execute function public.livestock_animal_profile_pen_guard();

  -- -------------------------------------------------------------------------
  -- 2. The command. One barn, one direction, a list of the owner's own numbers:
  --    97 heads enter الخلفان in one step, not 97 screens.
  -- -------------------------------------------------------------------------
  create function public.record_livestock_pen_moves(
    p_organization_id uuid, p_project_id uuid, p_animal_numbers text[],
    p_to_pen_id uuid, p_reason text, p_occurred_on date, p_note text,
    p_idempotency_key text
  ) returns integer language plpgsql security definer
  set search_path=pg_catalog,public as $$
  declare
    v_actor uuid := auth.uid();
    v_key text := trim(coalesce(p_idempotency_key, ''));
    v_reason text := upper(trim(coalesce(p_reason, '')));
    v_note text := nullif(trim(coalesce(p_note, '')), '');
    v_on date := coalesce(p_occurred_on, public.org_today(p_organization_id));
    v_numbers text[];
    v_hash text;
    v_found integer;
    v_inside integer;
    v_outside integer;
    v_done integer := 0;
    v_row record;
    v_entity uuid;
  begin
    if v_actor is null then raise exception 'authentication required'; end if;
    if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
    perform public.gf023_require_idempotency_key(v_key);
    perform public.gf020_require_project(p_organization_id, p_project_id);

    if v_reason not in ('BIRTH', 'PURCHASE', 'SALE', 'SLAUGHTER', 'DEATH', 'TRANSFER', 'OTHER') then
      raise exception 'invalid livestock pen movement reason';
    end if;
    if v_on > public.org_today(p_organization_id) then
      raise exception 'livestock pen movement date cannot be in the future';
    end if;
    if v_note is not null and char_length(v_note) > 500 then
      raise exception 'livestock pen note is too long';
    end if;
    if p_to_pen_id is not null and not exists (
      select 1 from public.livestock_pens p
       where p.id = p_to_pen_id
         and p.organization_id = p_organization_id
         and p.project_id = p_project_id
    ) then
      raise exception 'livestock pen not found in this project';
    end if;

    select coalesce(array_agg(distinct public.gf023_normalize_identifier(n)), '{}')
      into v_numbers
      from unnest(coalesce(p_animal_numbers, '{}')) n
     where char_length(trim(coalesce(n, ''))) > 0;
    if cardinality(v_numbers) = 0 then
      raise exception 'livestock animal numbers required';
    end if;

    v_hash := public.gf020_hash(
      p_project_id::text || '|' || coalesce(p_to_pen_id::text, 'none') || '|' || v_reason || '|' ||
      v_on::text || '|' || coalesce(v_note, '') || '|' ||
      array_to_string(array(select unnest(v_numbers) order by 1), ',')
    );

    perform pg_advisory_xact_lock(
      hashtextextended(p_organization_id::text || ':pen-move:' || v_key, 0)
    );

    -- Replay: the same key already moved these heads.
    if exists (
      select 1 from public.livestock_pen_movements m
       where m.organization_id = p_organization_id and m.idempotency_key = v_key
    ) then
      if exists (
        select 1 from public.livestock_pen_movements m
         where m.organization_id = p_organization_id and m.idempotency_key = v_key
           and m.request_hash <> v_hash
      ) then
        raise exception 'idempotency key payload mismatch';
      end if;
      return (
        select count(*)::integer from public.livestock_pen_movements m
         where m.organization_id = p_organization_id and m.idempotency_key = v_key
      );
    end if;

    select count(*)::integer into v_found
      from public.livestock_animals a
      join public.livestock_animal_profiles pr on pr.animal_id = a.id
     where a.organization_id = p_organization_id
       and a.project_id = p_project_id
       and a.identifier_type = 'OTHER'
       and a.identifier_normalized = any(v_numbers);
    if v_found <> cardinality(v_numbers) then
      raise exception 'livestock animal number not found';
    end if;

    if exists (
      select 1 from public.livestock_animals a
        join public.livestock_animal_exits x on x.animal_id = a.id
       where a.organization_id = p_organization_id
         and a.project_id = p_project_id
         and a.identifier_type = 'OTHER'
         and a.identifier_normalized = any(v_numbers)
    ) then
      raise exception 'livestock animal already left the farm';
    end if;

    select (count(*) filter (where pr.pen_id is null))::integer,
           (count(*) filter (where pr.pen_id is not null))::integer
      into v_outside, v_inside
      from public.livestock_animals a
      join public.livestock_animal_profiles pr on pr.animal_id = a.id
     where a.organization_id = p_organization_id
       and a.project_id = p_project_id
       and a.identifier_type = 'OTHER'
       and a.identifier_normalized = any(v_numbers);

    -- One command is one kind of move: all entering, all moving, or all
    -- leaving. Mixing them would make one barn's archive read two stories.
    if v_inside > 0 and v_outside > 0 then
      raise exception 'livestock pen moves in one command must all enter or all leave the same way';
    end if;

    if p_to_pen_id is null then
      if v_outside > 0 then raise exception 'livestock animal is not in a pen'; end if;
      if v_reason not in ('SALE', 'SLAUGHTER', 'DEATH', 'OTHER') then
        raise exception 'livestock pen exit reason must be sale, slaughter, death or other';
      end if;
    elsif v_outside > 0 then
      if v_reason not in ('BIRTH', 'PURCHASE', 'OTHER') then
        raise exception 'livestock pen entry reason must be birth, purchase or other';
      end if;
    else
      if v_reason not in ('TRANSFER', 'OTHER') then
        raise exception 'livestock pen transfer reason must be transfer or other';
      end if;
    end if;

    if p_to_pen_id is not null and exists (
      select 1 from public.livestock_animals a
        join public.livestock_animal_profiles pr on pr.animal_id = a.id
       where a.organization_id = p_organization_id
         and a.project_id = p_project_id
         and a.identifier_type = 'OTHER'
         and a.identifier_normalized = any(v_numbers)
         and pr.pen_id = p_to_pen_id
    ) then
      raise exception 'livestock animal is already in this pen';
    end if;

    for v_row in
      select a.id, pr.pen_id
        from public.livestock_animals a
        join public.livestock_animal_profiles pr on pr.animal_id = a.id
       where a.organization_id = p_organization_id
         and a.project_id = p_project_id
         and a.identifier_type = 'OTHER'
         and a.identifier_normalized = any(v_numbers)
       order by a.identifier_normalized
    loop
      insert into public.livestock_pen_movements(
        organization_id, project_id, animal_id, from_pen_id, to_pen_id, reason,
        occurred_on, note, recorded_by, idempotency_key, request_hash
      ) values (
        p_organization_id, p_project_id, v_row.id, v_row.pen_id, p_to_pen_id, v_reason,
        v_on, v_note, v_actor, v_key, v_hash
      );
      v_entity := coalesce(p_to_pen_id, v_row.pen_id);
      v_done := v_done + 1;
    end loop;

    update public.livestock_animal_profiles pr
       set pen_id = p_to_pen_id,
           pen_since = case when p_to_pen_id is null then null else v_on end
      from public.livestock_animals a
     where a.id = pr.animal_id
       and a.organization_id = p_organization_id
       and a.project_id = p_project_id
       and a.identifier_type = 'OTHER'
       and a.identifier_normalized = any(v_numbers);

    insert into public.audit_events(
      organization_id, actor_id, event_type, entity_type, entity_id, payload
    ) values (
      p_organization_id, v_actor, 'LIVESTOCK_PEN_MOVEMENT_RECORDED', 'livestock_pen', v_entity,
      jsonb_build_object(
        'project_id', p_project_id, 'heads', v_done, 'reason', v_reason,
        'occurred_on', v_on, 'to_pen_id', p_to_pen_id
      )
    );

    return v_done;
  end $$;

  -- -------------------------------------------------------------------------
  -- 3. The per-head assign keeps its signature and now writes the archive too,
  --    so the old screen and the new one tell one story.
  -- -------------------------------------------------------------------------
  create or replace function public.assign_livestock_animal_pen(
    p_organization_id uuid, p_project_id uuid, p_animal_id uuid, p_pen_id uuid, p_since date
  ) returns void language plpgsql security definer
  set search_path=pg_catalog,public as $$
  declare
    v_actor uuid := auth.uid();
    v_number text;
    v_from uuid;
    v_reason text;
  begin
    if v_actor is null then raise exception 'authentication required'; end if;
    if not public.is_active_member(p_organization_id) then raise exception 'forbidden'; end if;
    perform public.gf020_require_project(p_organization_id, p_project_id);

    select a.identifier_value, pr.pen_id into v_number, v_from
      from public.livestock_animals a
      join public.livestock_animal_profiles pr on pr.animal_id = a.id
     where a.id = p_animal_id
       and a.organization_id = p_organization_id
       and a.project_id = p_project_id;
    if not found then
      raise exception 'livestock animal profile not found in this project';
    end if;

    -- Already there: nothing happened, so nothing is recorded.
    if v_from is not distinct from p_pen_id then return; end if;

    v_reason := case
      when v_from is null then 'OTHER'
      when p_pen_id is null then 'OTHER'
      else 'TRANSFER'
    end;

    perform public.record_livestock_pen_moves(
      p_organization_id, p_project_id, array[v_number], p_pen_id, v_reason,
      coalesce(p_since, public.org_today(p_organization_id)), null,
      'pen-assign:' || p_animal_id::text || ':' || coalesce(p_pen_id::text, 'out') || ':' ||
      coalesce(p_since, public.org_today(p_organization_id))::text
    );
  end $$;

  -- -------------------------------------------------------------------------
  -- 4. Leaving the farm closes the head's place, whichever screen recorded it.
  -- -------------------------------------------------------------------------
  if to_regclass('public.livestock_animal_exits') is not null then
    create function public.livestock_animal_exit_pen_guard() returns trigger
    language plpgsql set search_path=pg_catalog,public as $$
    declare
      v_pen uuid;
      v_reason text;
    begin
      select pr.pen_id into v_pen
        from public.livestock_animal_profiles pr
       where pr.animal_id = new.animal_id
         and pr.organization_id = new.organization_id
         and pr.project_id = new.project_id;
      if v_pen is null then return new; end if;

      v_reason := case new.exit_type
        when 'SOLD' then 'SALE'
        when 'DEAD' then 'DEATH'
        else 'SLAUGHTER'
      end;

      insert into public.livestock_pen_movements(
        organization_id, project_id, animal_id, from_pen_id, to_pen_id, reason,
        occurred_on, note, recorded_by, idempotency_key, request_hash
      ) values (
        new.organization_id, new.project_id, new.animal_id, v_pen, null, v_reason,
        new.exit_on, null, new.recorded_by, 'exit:' || new.animal_id::text,
        public.gf020_hash('exit|' || new.animal_id::text || '|' || v_reason || '|' || new.exit_on::text)
      ) on conflict (organization_id, idempotency_key, animal_id) do nothing;

      update public.livestock_animal_profiles pr
         set pen_id = null, pen_since = null
       where pr.animal_id = new.animal_id
         and pr.organization_id = new.organization_id
         and pr.project_id = new.project_id;
      return new;
    end $$;

    drop trigger if exists livestock_animal_exits_pen_guard on public.livestock_animal_exits;
    create trigger livestock_animal_exits_pen_guard
      after insert on public.livestock_animal_exits
      for each row execute function public.livestock_animal_exit_pen_guard();
  end if;

  -- -------------------------------------------------------------------------
  -- 5. Read models: the numbers inside a barn now, that barn's archive, and
  --    the in/out totals the owner reads as الزيادات والنقص.
  -- -------------------------------------------------------------------------
  create view public.livestock_pen_heads_read with (security_invoker=on) as
  select
    pr.pen_id, pr.organization_id, pr.project_id, pr.animal_id,
    a.identifier_value as owner_number, a.sex, h.species, pr.pen_since
  from public.livestock_animal_profiles pr
  join public.livestock_animals a
    on a.id = pr.animal_id
   and a.organization_id = pr.organization_id
   and a.project_id = pr.project_id
  join public.livestock_cohorts c
    on c.id = a.identification_cohort_id
   and c.organization_id = a.organization_id
   and c.project_id = a.project_id
  join public.livestock_herds h
    on h.id = c.herd_id
   and h.organization_id = c.organization_id
   and h.project_id = c.project_id
  where pr.pen_id is not null
    and a.identifier_type = 'OTHER'
    and not exists (
      select 1 from public.livestock_animal_exits x where x.animal_id = pr.animal_id
    );

  create view public.livestock_pen_archive_read with (security_invoker=on) as
  select
    m.id as movement_id, m.organization_id, m.project_id,
    m.from_pen_id as pen_id, 'OUT'::text as direction,
    m.animal_id, a.identifier_value as owner_number,
    m.reason, m.occurred_on, m.note, m.recorded_at,
    op.name as other_pen_name
  from public.livestock_pen_movements m
  join public.livestock_animals a
    on a.id = m.animal_id
   and a.organization_id = m.organization_id
   and a.project_id = m.project_id
  left join public.livestock_pens op
    on op.id = m.to_pen_id
   and op.organization_id = m.organization_id
   and op.project_id = m.project_id
  where m.from_pen_id is not null
  union all
  select
    m.id, m.organization_id, m.project_id,
    m.to_pen_id, 'IN',
    m.animal_id, a.identifier_value,
    m.reason, m.occurred_on, m.note, m.recorded_at,
    op.name
  from public.livestock_pen_movements m
  join public.livestock_animals a
    on a.id = m.animal_id
   and a.organization_id = m.organization_id
   and a.project_id = m.project_id
  left join public.livestock_pens op
    on op.id = m.from_pen_id
   and op.organization_id = m.organization_id
   and op.project_id = m.project_id
  where m.to_pen_id is not null;

  create view public.livestock_pen_flow_read with (security_invoker=on) as
  select
    pen_id, organization_id, project_id, direction, reason,
    count(*)::integer as heads,
    min(occurred_on) as first_on,
    max(occurred_on) as last_on
  from public.livestock_pen_archive_read
  group by pen_id, organization_id, project_id, direction, reason;

  -- -------------------------------------------------------------------------
  -- 6. Default-deny RLS, least-privilege grants, and the comments that keep the
  --    boundary readable to the next agent.
  -- -------------------------------------------------------------------------
  alter table public.livestock_pen_movements enable row level security;
  alter table public.livestock_pen_movements force row level security;
  drop policy if exists livestock_pen_movements_read on public.livestock_pen_movements;
  create policy livestock_pen_movements_read on public.livestock_pen_movements
    for select to authenticated using (public.is_active_member(organization_id));

  revoke all on public.livestock_pen_movements from public, anon, authenticated;
  grant select on public.livestock_pen_movements to authenticated;

  revoke all on
    public.livestock_pen_heads_read, public.livestock_pen_archive_read,
    public.livestock_pen_flow_read
  from public, anon;
  grant select on
    public.livestock_pen_heads_read, public.livestock_pen_archive_read,
    public.livestock_pen_flow_read
  to authenticated;

  revoke all on function public.record_livestock_pen_moves(
    uuid, uuid, text[], uuid, text, date, text, text
  ) from public, anon, authenticated;
  grant execute on function public.record_livestock_pen_moves(
    uuid, uuid, text[], uuid, text, date, text, text
  ) to authenticated;

  revoke all on function public.assign_livestock_animal_pen(uuid, uuid, uuid, uuid, date)
    from public, anon, authenticated;
  grant execute on function public.assign_livestock_animal_pen(uuid, uuid, uuid, uuid, date)
    to authenticated;

  revoke all on function public.livestock_pen_movements_immutable() from public, anon, authenticated;
  revoke all on function public.livestock_animal_profile_pen_guard() from public, anon, authenticated;
  revoke all on function public.livestock_animal_exit_pen_guard() from public, anon, authenticated;

  comment on table public.livestock_pen_movements is
    'Append-only record of every head entering, leaving or moving between barns, with the reason. The batch stays the accounting unit; the pen is the place.';
  comment on view public.livestock_pen_heads_read is
    'The numbers standing in each barn now, in the owner''s own (non-sequential) numbers, counted from the animal profiles.';
  comment on view public.livestock_pen_archive_read is
    'One barn''s archive: every movement touching it, read as IN from the destination side and OUT from the source side, so a move between barns appears in both archives.';
  comment on view public.livestock_pen_flow_read is
    'Per barn, per direction, per reason: how many heads came in and went out, and the first and last date of each reason.';
end $pen_movements$;
