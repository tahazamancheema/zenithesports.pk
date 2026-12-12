-- ════════════════════════════════════════════════════════════════════════════
-- Zenith Legion Series — teams added straight into the Qualifiers Round.
--
-- A few qualified teams played under a name that was never registered, so they
-- get a new key and no first-round group. Such a key must not be usable on the
-- first-round page: a team already on the Qualifiers Round list cannot pick a
-- first-round group ('closed').
-- ════════════════════════════════════════════════════════════════════════════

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
  if exists (select 1 from zenith.zls_qr_teams q where q.team_id = t.id) then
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

select zenith.apply_app_role_grants();
