-- ════════════════════════════════════════════════════════════════════════════
-- Zenith Legend Series — group self-selection portal (/zenith-legend-series)
--
-- Every registered team receives a one-time key. With it the captain picks one
-- group (date + time); the choice is final. The database itself guarantees:
--   • a team is in at most one group, and its group can never be changed
--     from the website (only by staff with an explicit override, see below);
--   • a group never holds more teams than its capacity, even when many teams
--     click at the same instant (the counter row is locked and CHECKed).
--
-- Keys are never stored: only sha256(key). Team, group and WhatsApp-link data
-- are loaded separately in the SQL editor — nothing personal lives in git.
--
-- Staff override (moving or removing a team), in the SQL editor:
--   begin;
--   set local zenith.zls_override = 'on';
--   update zenith.zls_teams set group_id = 5, chosen_at = now() where id = 42;
--   commit;
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists zenith.zls_settings (
  id          boolean primary key default true check (id),
  is_open     boolean not null default false,
  closes_at   timestamptz,
  updated_at  timestamptz not null default now()
);

create table if not exists zenith.zls_groups (
  id              smallint primary key check (id between 1 and 99),
  name            text not null check (length(name) between 1 and 60),
  schedule_label  text not null check (length(schedule_label) between 1 and 120),
  starts_at       timestamptz,
  whatsapp_url    text not null check (whatsapp_url ~ '^https://chat\.whatsapp\.com/[A-Za-z0-9]+'),
  capacity        smallint not null default 18 check (capacity between 1 and 100),
  team_count      smallint not null default 0,
  constraint zls_groups_capacity check (team_count >= 0 and team_count <= capacity)
);

create table if not exists zenith.zls_teams (
  id          integer primary key check (id > 0),
  team_name   text not null check (length(team_name) between 1 and 120),
  phone       text,
  email       text,
  key_hash    text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  group_id    smallint references zenith.zls_groups (id) on update cascade,
  chosen_at   timestamptz,
  created_at  timestamptz not null default now(),
  constraint zls_teams_choice_complete check ((group_id is null) = (chosen_at is null))
);
create index if not exists zls_teams_group on zenith.zls_teams (group_id);

-- ─── invariants ─────────────────────────────────────────────────────────────

create or replace function zenith.zls_team_guard() returns trigger
language plpgsql as $$
declare
  override boolean := coalesce(current_setting('zenith.zls_override', true), '') = 'on';
begin
  if tg_op = 'DELETE' then
    if old.group_id is not null then
      if not override then raise exception 'zls: a team that chose a group can only be removed with the staff override'; end if;
      update zenith.zls_groups set team_count = team_count - 1 where id = old.group_id;
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if new.key_hash is distinct from old.key_hash and not override then
      raise exception 'zls: keys can only be replaced with the staff override';
    end if;
    if new.group_id is not distinct from old.group_id then
      return new;
    end if;
    if old.group_id is not null then
      -- The choice is final. Only staff can move a team.
      if not override then raise exception 'zls_locked' using errcode = 'P0001'; end if;
      update zenith.zls_groups set team_count = team_count - 1 where id = old.group_id;
    end if;
  end if;

  if new.group_id is not null then
    -- Row lock on the group serialises concurrent joins; the CHECK caps it.
    update zenith.zls_groups set team_count = team_count + 1
     where id = new.group_id and team_count < capacity;
    if not found then
      if exists (select 1 from zenith.zls_groups where id = new.group_id) then
        raise exception 'zls_full' using errcode = 'P0001';
      end if;
      raise exception 'zls_no_group' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists zls_team_guard on zenith.zls_teams;
create trigger zls_team_guard before insert or update or delete on zenith.zls_teams
  for each row execute function zenith.zls_team_guard();

-- team_count is maintained only by the trigger above.
create or replace function zenith.zls_group_guard() returns trigger
language plpgsql as $$
begin
  if new.team_count is distinct from old.team_count and pg_trigger_depth() < 2 then
    raise exception 'zls: team_count is maintained automatically';
  end if;
  return new;
end $$;

drop trigger if exists zls_group_guard on zenith.zls_groups;
create trigger zls_group_guard before update on zenith.zls_groups
  for each row execute function zenith.zls_group_guard();

-- ─── the one public write ───────────────────────────────────────────────────

-- Returns one of: ok, already, invalid_key, full, no_group, closed.
-- On ok/already, chosen_group is the team's (final) group.
create or replace function zenith.zls_choose(p_key_hash text, p_group smallint)
returns table (status text, chosen_group smallint)
language plpgsql as $$
declare
  t zenith.zls_teams%rowtype;
begin
  if not exists (
    select 1 from zenith.zls_settings s where s.is_open and (s.closes_at is null or s.closes_at > now())
  ) then
    return query select 'closed'::text, null::smallint; return;
  end if;

  select * into t from zenith.zls_teams where key_hash = p_key_hash for update;
  if not found then
    return query select 'invalid_key'::text, null::smallint; return;
  end if;
  if t.group_id is not null then
    return query select 'already'::text, t.group_id; return;
  end if;

  begin
    update zenith.zls_teams set group_id = p_group, chosen_at = now() where id = t.id;
  exception when raise_exception then
    if sqlerrm = 'zls_full' then return query select 'full'::text, null::smallint; return; end if;
    if sqlerrm = 'zls_no_group' then return query select 'no_group'::text, null::smallint; return; end if;
    raise;
  end;
  return query select 'ok'::text, p_group;
end $$;

-- ─── staff view (Supabase table editor / SQL editor) ────────────────────────

create or replace view zenith.zls_roster as
  select g.id as group_no, g.name as group_name, g.schedule_label, g.team_count, g.capacity,
         t.id as team_no, t.team_name, t.phone, t.email, t.chosen_at
    from zenith.zls_groups g
    left join zenith.zls_teams t on t.group_id = g.id
   order by g.id, t.chosen_at;

-- ─── lock down like every zenith table ──────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['zls_settings', 'zls_groups', 'zls_teams'] loop
    execute format('alter table zenith.%I enable row level security', t);
    execute format('revoke all on zenith.%I from public', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on zenith.%I from anon', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on zenith.%I from authenticated', t);
    end if;
  end loop;
  execute 'revoke all on zenith.zls_roster from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on zenith.zls_roster from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on zenith.zls_roster from authenticated';
  end if;
end $$;

select zenith.apply_app_role_grants();
