-- ════════════════════════════════════════════════════════════════════════════
-- Zenith Legion Series — knockout stages after the Qualifiers Round:
--   qf  Quarter Finals  /zenithlegionseries/quarterfinals
--   sf  Semi Finals     /zenithlegionseries/semifinals
--   gf  Grand Finals    /zenithlegionseries/grandfinals
--
-- One set of tables serves all three stages (column `stage`). Each stage works
-- exactly like the Qualifiers Round:
--   • teams keep the key they already have; staff add qualified teams to the
--     stage's list (zls_stage_teams), or create a brand-new team with a fresh key;
--   • only listed teams can open the stage's group picker, everyone else is
--     "not qualified";
--   • one final choice per team (changeable only with the staff override);
--   • a group never holds more than its capacity, even under simultaneous joins;
--   • every team gets a fixed slot number from the group's first_slot (5 by default).
--
-- Group and WhatsApp-link data are loaded in the SQL editor, never in git:
--   insert into zenith.zls_stage_groups (stage, id, name, schedule_label, starts_at, whatsapp_url, capacity)
--   values ('qf', 1, 'Quarter Finals Group 1', 'Thu 24 Dec · 10:40 PM PKT', '2026-12-24 22:40+05', 'https://chat.whatsapp.com/…', 11);
-- Open / close a stage:
--   update zenith.zls_stages set is_open = true where code = 'qf';
-- Staff override (moving a team that already chose):
--   begin; set local zenith.zls_override = 'on';
--   update zenith.zls_stage_teams set group_id = 2, slot = null where stage = 'qf' and team_id = 42;
--   commit;
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists zenith.zls_stages (
  code        text primary key check (code in ('qf', 'sf', 'gf')),
  name        text not null check (length(name) between 1 and 60),
  sort        smallint not null,
  is_open     boolean not null default false,
  closes_at   timestamptz
);

insert into zenith.zls_stages (code, name, sort) values
  ('qf', 'Quarter Finals', 1),
  ('sf', 'Semi Finals', 2),
  ('gf', 'Grand Finals', 3)
on conflict (code) do nothing;

create table if not exists zenith.zls_stage_groups (
  stage             text not null references zenith.zls_stages (code),
  id                smallint not null check (id between 1 and 99),
  name              text not null check (length(name) between 1 and 60),
  schedule_label    text not null check (length(schedule_label) between 1 and 120),
  starts_at         timestamptz,
  whatsapp_url      text not null check (whatsapp_url ~ '^https://chat\.whatsapp\.com/[A-Za-z0-9]+'),
  capacity          smallint not null default 12 check (capacity between 1 and 100),
  first_slot        smallint not null default 5 check (first_slot between 1 and 100),
  team_count        smallint not null default 0,
  full_notified_at  timestamptz,
  primary key (stage, id),
  constraint zls_stage_groups_capacity check (team_count >= 0 and team_count <= capacity)
);

create table if not exists zenith.zls_stage_teams (
  stage         text not null references zenith.zls_stages (code),
  team_id       integer not null references zenith.zls_teams (id) on delete cascade,
  qualified_on  date not null default ((now() at time zone 'Asia/Karachi')::date),
  group_id      smallint,
  slot          smallint,
  chosen_at     timestamptz,
  wa_sent_at    timestamptz,
  wa_sent_by    text,
  created_at    timestamptz not null default now(),
  primary key (stage, team_id),
  foreign key (stage, group_id) references zenith.zls_stage_groups (stage, id) on update cascade,
  constraint zls_stage_teams_choice_complete check ((group_id is null) = (chosen_at is null) and (group_id is null) = (slot is null))
);
create unique index if not exists zls_stage_teams_group_slot on zenith.zls_stage_teams (stage, group_id, slot);
create index if not exists zls_stage_teams_team on zenith.zls_stage_teams (team_id);

-- ─── invariants ─────────────────────────────────────────────────────────────

create or replace function zenith.zls_stage_team_guard() returns trigger
language plpgsql as $$
declare
  override boolean := coalesce(current_setting('zenith.zls_override', true), '') = 'on';
  g zenith.zls_stage_groups%rowtype;
begin
  if tg_op = 'DELETE' then
    if old.group_id is not null then
      if not override then raise exception 'zls: a team that chose a group can only be removed with the staff override'; end if;
      update zenith.zls_stage_groups set team_count = team_count - 1 where stage = old.stage and id = old.group_id;
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if new.team_id is distinct from old.team_id or new.stage is distinct from old.stage then
      raise exception 'zls: stage and team_id cannot change';
    end if;
    if new.group_id is not distinct from old.group_id then
      if new.slot is distinct from old.slot and not override then
        raise exception 'zls_locked' using errcode = 'P0001';
      end if;
      return new;
    end if;
    if old.group_id is not null then
      -- The choice is final. Only staff can move a team.
      if not override then raise exception 'zls_locked' using errcode = 'P0001'; end if;
      update zenith.zls_stage_groups set team_count = team_count - 1 where stage = old.stage and id = old.group_id;
    end if;
  end if;

  if new.group_id is not null then
    -- Row lock on the group serialises concurrent joins; the CHECK caps it.
    update zenith.zls_stage_groups set team_count = team_count + 1
     where stage = new.stage and id = new.group_id and team_count < capacity
    returning * into g;
    if not found then
      if exists (select 1 from zenith.zls_stage_groups where stage = new.stage and id = new.group_id) then
        raise exception 'zls_full' using errcode = 'P0001';
      end if;
      raise exception 'zls_no_group' using errcode = 'P0001';
    end if;
    -- Lowest free slot from first_slot up (the group row lock is held, so this cannot race).
    if new.slot is null or not override then
      select s into new.slot
        from generate_series(g.first_slot, g.first_slot + g.capacity - 1) s
       where not exists (
         select 1 from zenith.zls_stage_teams q
          where q.stage = new.stage and q.group_id = new.group_id and q.slot = s and q.team_id <> new.team_id)
       order by s limit 1;
    end if;
    if new.chosen_at is null then new.chosen_at := now(); end if;
  else
    new.slot := null;
    new.chosen_at := null;
  end if;
  return new;
end $$;

drop trigger if exists zls_stage_team_guard on zenith.zls_stage_teams;
create trigger zls_stage_team_guard before insert or update or delete on zenith.zls_stage_teams
  for each row execute function zenith.zls_stage_team_guard();

create or replace function zenith.zls_stage_group_guard() returns trigger
language plpgsql as $$
begin
  if new.team_count is distinct from old.team_count and pg_trigger_depth() < 2 then
    raise exception 'zls: team_count is maintained automatically';
  end if;
  return new;
end $$;

drop trigger if exists zls_stage_group_guard on zenith.zls_stage_groups;
create trigger zls_stage_group_guard before update on zenith.zls_stage_groups
  for each row execute function zenith.zls_stage_group_guard();

-- ─── the one public write ───────────────────────────────────────────────────

-- Returns one of: ok, already, invalid_key, not_qualified, full, no_group, closed.
create or replace function zenith.zls_stage_choose(p_stage text, p_key_hash text, p_group smallint)
returns table (status text, chosen_group smallint)
language plpgsql as $$
declare
  t_id integer;
  q zenith.zls_stage_teams%rowtype;
begin
  select id into t_id from zenith.zls_teams where key_hash = p_key_hash;
  if not found then
    return query select 'invalid_key'::text, null::smallint; return;
  end if;
  select * into q from zenith.zls_stage_teams where stage = p_stage and team_id = t_id for update;
  if not found then
    return query select 'not_qualified'::text, null::smallint; return;
  end if;
  if q.group_id is not null then
    return query select 'already'::text, q.group_id; return;
  end if;
  if not exists (
    select 1 from zenith.zls_stages s where s.code = p_stage and s.is_open and (s.closes_at is null or s.closes_at > now())
  ) then
    return query select 'closed'::text, null::smallint; return;
  end if;

  begin
    update zenith.zls_stage_teams set group_id = p_group, chosen_at = now() where stage = p_stage and team_id = t_id;
  exception when raise_exception then
    if sqlerrm = 'zls_full' then return query select 'full'::text, null::smallint; return; end if;
    if sqlerrm = 'zls_no_group' then return query select 'no_group'::text, null::smallint; return; end if;
    raise;
  end;
  return query select 'ok'::text, p_group;
end $$;

-- A team created for a later stage (fresh key, no first-round group) must not be
-- able to pick a first-round group either: same rule as Qualifiers-Round-only teams.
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
  if exists (select 1 from zenith.zls_qr_teams q where q.team_id = t.id)
     or exists (select 1 from zenith.zls_stage_teams q where q.team_id = t.id) then
    return query select 'closed'::text, null::smallint; return;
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

-- ─── staff view ─────────────────────────────────────────────────────────────

create or replace view zenith.zls_stage_roster as
  select g.stage, g.id as group_no, g.name as group_name, g.schedule_label, g.team_count, g.capacity,
         q.slot, t.id as team_no, t.team_name, q.chosen_at
    from zenith.zls_stage_groups g
    left join zenith.zls_stage_teams q on q.stage = g.stage and q.group_id = g.id
    left join zenith.zls_teams t on t.id = q.team_id
   order by g.stage, g.id, q.slot;

-- ─── lock down like every zenith table ──────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['zls_stages', 'zls_stage_groups', 'zls_stage_teams'] loop
    execute format('alter table zenith.%I enable row level security', t);
    execute format('revoke all on zenith.%I from public', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on zenith.%I from anon', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on zenith.%I from authenticated', t);
    end if;
  end loop;
  execute 'revoke all on zenith.zls_stage_roster from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on zenith.zls_stage_roster from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on zenith.zls_stage_roster from authenticated';
  end if;
end $$;

select zenith.apply_app_role_grants();
