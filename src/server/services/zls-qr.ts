import 'server-only'
import { audit, PUBLIC_ACTOR } from '../audit'
import { db } from '../db'
import { enqueue } from '../notify'
import { hashKey, upper, type ZlsChoice, type ZlsChosen, type ZlsGroup, type ZlsLookup } from './zls'

/**
 * Zenith Legion Series — Qualifiers Round (/zenithlegionseries/qualifiersround).
 *
 * Teams keep their first-round key. Only teams staff have added to
 * zenith.zls_qr_teams (the qualified list, updated daily) can pick a group.
 * Slots start at each group's first_slot (5). Rules are enforced by the
 * database: see supabase/migrations/20261212000100_zenith_legion_series_qualifiers_round.sql.
 */

async function isOpen() {
  const [row] = await db()<{ open: boolean }[]>`
    select exists (
      select 1 from zenith.zls_settings where qr_is_open and (qr_closes_at is null or qr_closes_at > now())
    ) as open
  `
  return row.open
}

async function rosterOf(groupId: number) {
  return db()<{ slot: number; teamName: string }[]>`
    select q.slot, t.team_name
      from zenith.zls_qr_teams q join zenith.zls_teams t on t.id = q.team_id
     where q.group_id = ${groupId}
     order by q.slot
  `
}

async function chosenGroup(id: number): Promise<ZlsChosen> {
  const [g] = await db()<{ id: number; name: string; scheduleLabel: string; whatsappUrl: string; capacity: number }[]>`
    select id, name, schedule_label, whatsapp_url, capacity from zenith.zls_qr_groups where id = ${id}
  `
  const r = await rosterOf(id)
  return { id: g.id, name: g.name, schedule: g.scheduleLabel, whatsappUrl: g.whatsappUrl, capacity: g.capacity, teams: r.map((x) => upper(x.teamName)), slots: r.map((x) => x.slot) }
}

async function allGroups(): Promise<ZlsGroup[]> {
  const groups = await db()<{ id: number; name: string; scheduleLabel: string; capacity: number; teamCount: number }[]>`
    select id, name, schedule_label, capacity, team_count
      from zenith.zls_qr_groups order by starts_at nulls last, id
  `
  const members = await db()<{ groupId: number; slot: number; teamName: string }[]>`
    select q.group_id, q.slot, t.team_name
      from zenith.zls_qr_teams q join zenith.zls_teams t on t.id = q.team_id
     where q.group_id is not null
     order by q.slot
  `
  return groups.map((g) => {
    const m = members.filter((x) => x.groupId === g.id)
    return {
      id: g.id,
      name: g.name,
      schedule: g.scheduleLabel,
      capacity: g.capacity,
      left: g.capacity - g.teamCount,
      teams: m.map((x) => upper(x.teamName)),
      slots: m.map((x) => x.slot),
    }
  })
}

export async function qrLookup(canonicalKey: string): Promise<ZlsLookup> {
  const [team] = await db()<{ teamName: string; qualified: boolean; groupId: number | null }[]>`
    select t.team_name, q.team_id is not null as qualified, q.group_id
      from zenith.zls_teams t left join zenith.zls_qr_teams q on q.team_id = t.id
     where t.key_hash = ${hashKey(canonicalKey)}
  `
  if (!team) return { kind: 'invalid' }
  if (!team.qualified) return { kind: 'not_qualified', team: upper(team.teamName) }
  if (team.groupId !== null) return { kind: 'chosen', team: upper(team.teamName), group: await chosenGroup(team.groupId) }
  if (!(await isOpen())) return { kind: 'closed', team: upper(team.teamName) }
  return { kind: 'pick', team: upper(team.teamName), groups: await allGroups() }
}

/** The first time a group reaches capacity, email its slot list (team names only, no numbers). */
async function notifyIfFull(groupId: number) {
  const [g] = await db()<{ name: string; scheduleLabel: string; capacity: number; adminEmail: string | null }[]>`
    update zenith.zls_qr_groups g set full_notified_at = now()
     where g.id = ${groupId} and g.team_count >= g.capacity and g.full_notified_at is null
    returning g.name, g.schedule_label, g.capacity,
              (select admin_email from zenith.zls_settings limit 1) as admin_email
  `
  if (!g) return false
  const rows = await rosterOf(groupId)
  const list = rows.map((r) => `${r.slot}. ${upper(r.teamName)}`).join('\n')
  await enqueue(db(), {
    channel: 'email',
    recipient: g.adminEmail,
    subject: `Zenith Legion Series Qualifiers Round: ${g.name} is full (${g.capacity}/${g.capacity})`,
    body: `${g.name} — ${g.scheduleLabel}\n\nSlot list:\n${list}\n\nAll groups: www.zenithesports.pk/admin/zls-links?round=qr`,
  })
  return true
}

export async function qrChoose(canonicalKey: string, groupId: number, ipHash: string): Promise<{ result: ZlsChoice; filled: boolean }> {
  const keyHash = hashKey(canonicalKey)
  const [r] = await db()<{ status: string; chosenGroup: number | null }[]>`
    select status, chosen_group from zenith.zls_qr_choose(${keyHash}, ${groupId}::smallint)
  `
  switch (r.status) {
    case 'ok':
    case 'already': {
      const [team] = await db()<{ id: number; teamName: string }[]>`
        select id, team_name from zenith.zls_teams where key_hash = ${keyHash}
      `
      let filled = false
      if (r.status === 'ok') {
        await audit(db(), { ...PUBLIC_ACTOR, surface: 'hq', ipHash }, 'zls.qr_group_chosen', { type: 'zls_team', id: String(team.id) }, { group: r.chosenGroup })
        filled = await notifyIfFull(r.chosenGroup!)
      }
      return { result: { kind: 'done', team: upper(team.teamName), group: await chosenGroup(r.chosenGroup!), fresh: r.status === 'ok' }, filled }
    }
    case 'invalid_key':
      return { result: { kind: 'invalid' }, filled: false }
    case 'not_qualified':
      return { result: { kind: 'not_qualified' }, filled: false }
    case 'full':
      return { result: { kind: 'full' }, filled: false }
    case 'no_group':
      return { result: { kind: 'no_group' }, filled: false }
    default:
      return { result: { kind: 'closed' }, filled: false }
  }
}
