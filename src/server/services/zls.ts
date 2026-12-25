import 'server-only'
import { audit, PUBLIC_ACTOR } from '../audit'
import { sha256 } from '../crypto'
import { db } from '../db'
import { enqueue } from '../notify'

/** Team names are always shown in capitals. */
export const upper = (name: string) => name.toLocaleUpperCase('en')

/**
 * Zenith Legion Series — group self-selection (/zenithlegionseries).
 * The rules (one final choice per key, group capacity) are enforced by the
 * database: see supabase/migrations/20261207000100_zenith_legend_series_groups.sql.
 *
 * Before choosing, a team sees every group with the names of the teams already
 * in it. After choosing, it sees only its own group's teams.
 */

/** teams[i] holds slot slots[i] (1, 2, 3… in the first round; 5, 6, 7… in the Qualifiers Round). */
export type ZlsGroup = { id: number; name: string; schedule: string; left: number; capacity: number; teams: string[]; slots: number[]; startsAt?: string | null }
export type ZlsChosen = { id: number; name: string; schedule: string; whatsappUrl: string; capacity: number; teams: string[]; slots: number[]; startsAt?: string | null }

export type ZlsLookup =
  | { kind: 'invalid' }
  | { kind: 'not_qualified'; team: string }
  | { kind: 'chosen'; team: string; group: ZlsChosen }
  | { kind: 'closed'; team: string }
  | { kind: 'pick'; team: string; groups: ZlsGroup[] }

export type ZlsChoice =
  | { kind: 'invalid' }
  | { kind: 'not_qualified' }
  | { kind: 'closed' }
  | { kind: 'full' }
  | { kind: 'no_group' }
  | { kind: 'done'; team: string; group: ZlsChosen; fresh: boolean }

// Same alphabet as server/crypto referenceCode: no 0/O/1/I/L.
const KEY_BODY = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/

/** Accepts "zls-ab2c-3def", "ZLS AB2C 3DEF", "AB2C3DEF"… → "ZLS-AB2C-3DEF", or null. */
export function normalizeKey(input: string): string | null {
  let s = input.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (s.startsWith('ZLS') && s.length === 11) s = s.slice(3)
  if (!KEY_BODY.test(s)) return null
  return `ZLS-${s.slice(0, 4)}-${s.slice(4)}`
}

export const hashKey = (canonical: string) => sha256(canonical)

async function isOpen() {
  const [row] = await db()<{ open: boolean }[]>`
    select exists (
      select 1 from zenith.zls_settings where is_open and (closes_at is null or closes_at > now())
    ) as open
  `
  return row.open
}

async function rosterOf(groupId: number): Promise<string[]> {
  const rows = await db()<{ teamName: string }[]>`
    select team_name from zenith.zls_teams where group_id = ${groupId} order by chosen_at, id
  `
  return rows.map((r) => upper(r.teamName))
}

async function chosenGroup(id: number): Promise<ZlsChosen> {
  const [g] = await db()<{ id: number; name: string; scheduleLabel: string; whatsappUrl: string; capacity: number }[]>`
    select id, name, schedule_label, whatsapp_url, capacity from zenith.zls_groups where id = ${id}
  `
  const teams = await rosterOf(id)
  return { id: g.id, name: g.name, schedule: g.scheduleLabel, whatsappUrl: g.whatsappUrl, capacity: g.capacity, teams, slots: teams.map((_, i) => i + 1) }
}

async function allGroups(): Promise<ZlsGroup[]> {
  const groups = await db()<{ id: number; name: string; scheduleLabel: string; capacity: number; teamCount: number }[]>`
    select id, name, schedule_label, capacity, team_count
      from zenith.zls_groups order by starts_at nulls last, id
  `
  const members = await db()<{ groupId: number; teamName: string }[]>`
    select group_id, team_name from zenith.zls_teams where group_id is not null order by chosen_at, id
  `
  const by = new Map<number, string[]>()
  for (const m of members) by.set(m.groupId, [...(by.get(m.groupId) ?? []), upper(m.teamName)])
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    schedule: g.scheduleLabel,
    capacity: g.capacity,
    left: g.capacity - g.teamCount,
    teams: by.get(g.id) ?? [],
    slots: (by.get(g.id) ?? []).map((_, i) => i + 1),
  }))
}

export async function lookup(canonicalKey: string): Promise<ZlsLookup> {
  const [team] = await db()<{ teamName: string; groupId: number | null }[]>`
    select team_name, group_id from zenith.zls_teams where key_hash = ${hashKey(canonicalKey)}
  `
  if (!team) return { kind: 'invalid' }
  // A team that already chose can always see its group again, even after selection closes.
  if (team.groupId !== null) return { kind: 'chosen', team: upper(team.teamName), group: await chosenGroup(team.groupId) }
  if (!(await isOpen())) return { kind: 'closed', team: upper(team.teamName) }
  return { kind: 'pick', team: upper(team.teamName), groups: await allGroups() }
}

/** The first time a group reaches capacity, email its slot list to the admin address. */
async function notifyIfFull(groupId: number) {
  const [g] = await db()<{ name: string; scheduleLabel: string; capacity: number; adminEmail: string | null }[]>`
    update zenith.zls_groups g set full_notified_at = now()
     where g.id = ${groupId} and g.team_count >= g.capacity and g.full_notified_at is null
    returning g.name, g.schedule_label, g.capacity,
              (select admin_email from zenith.zls_settings limit 1) as admin_email
  `
  if (!g) return false
  const rows = await db()<{ id: number; teamName: string; phone: string | null; email: string | null }[]>`
    select id, team_name, phone, email from zenith.zls_teams where group_id = ${groupId} order by chosen_at, id
  `
  const list = rows.map((r, i) => `${i + 1}. ${upper(r.teamName)}  —  ${r.phone ?? '-'}  (#${r.id})`).join('\n')
  await enqueue(db(), {
    channel: 'email',
    recipient: g.adminEmail,
    subject: `Zenith Legion Series: ${g.name} is full (${g.capacity}/${g.capacity})`,
    body: `${g.name} — ${g.scheduleLabel}\n\nSlot list:\n${list}\n\nAll groups: www.zenithesports.pk/admin`,
  })
  return true
}

/** Returns the result, and whether this choice filled the group (so the caller can deliver the alert). */
export async function choose(canonicalKey: string, groupId: number, ipHash: string): Promise<{ result: ZlsChoice; filled: boolean }> {
  const keyHash = hashKey(canonicalKey)
  const [r] = await db()<{ status: string; chosenGroup: number | null }[]>`
    select status, chosen_group from zenith.zls_choose(${keyHash}, ${groupId}::smallint)
  `
  switch (r.status) {
    case 'ok':
    case 'already': {
      const [team] = await db()<{ id: number; teamName: string }[]>`
        select id, team_name from zenith.zls_teams where key_hash = ${keyHash}
      `
      let filled = false
      if (r.status === 'ok') {
        await audit(db(), { ...PUBLIC_ACTOR, surface: 'hq', ipHash }, 'zls.group_chosen', { type: 'zls_team', id: String(team.id) }, { group: r.chosenGroup })
        filled = await notifyIfFull(r.chosenGroup!)
      }
      return { result: { kind: 'done', team: upper(team.teamName), group: await chosenGroup(r.chosenGroup!), fresh: r.status === 'ok' }, filled }
    }
    case 'invalid_key':
      return { result: { kind: 'invalid' }, filled: false }
    case 'full':
      return { result: { kind: 'full' }, filled: false }
    case 'no_group':
      return { result: { kind: 'no_group' }, filled: false }
    default:
      return { result: { kind: 'closed' }, filled: false }
  }
}
