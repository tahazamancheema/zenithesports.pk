import 'server-only'
import { audit, PUBLIC_ACTOR } from '../audit'
import { sha256 } from '../crypto'
import { db } from '../db'

/**
 * Zenith Legend Series — group self-selection (/zenith-legend-series).
 * The rules (one final choice per key, group capacity) are enforced by the
 * database: see supabase/migrations/20261207000100_zenith_legend_series_groups.sql.
 */

export type ZlsGroup = { id: number; name: string; schedule: string; left: number; capacity: number }
export type ZlsChosen = { id: number; name: string; schedule: string; whatsappUrl: string }

export type ZlsLookup =
  | { kind: 'invalid' }
  | { kind: 'chosen'; team: string; group: ZlsChosen }
  | { kind: 'closed'; team: string }
  | { kind: 'pick'; team: string; groups: ZlsGroup[] }

export type ZlsChoice =
  | { kind: 'invalid' }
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

async function chosenGroup(id: number): Promise<ZlsChosen> {
  const [g] = await db()<{ id: number; name: string; scheduleLabel: string; whatsappUrl: string }[]>`
    select id, name, schedule_label, whatsapp_url from zenith.zls_groups where id = ${id}
  `
  return { id: g.id, name: g.name, schedule: g.scheduleLabel, whatsappUrl: g.whatsappUrl }
}

export async function lookup(canonicalKey: string): Promise<ZlsLookup> {
  const [team] = await db()<{ teamName: string; groupId: number | null }[]>`
    select team_name, group_id from zenith.zls_teams where key_hash = ${hashKey(canonicalKey)}
  `
  if (!team) return { kind: 'invalid' }
  // A team that already chose can always see its group again, even after selection closes.
  if (team.groupId !== null) return { kind: 'chosen', team: team.teamName, group: await chosenGroup(team.groupId) }
  if (!(await isOpen())) return { kind: 'closed', team: team.teamName }
  const groups = await db()<{ id: number; name: string; scheduleLabel: string; capacity: number; teamCount: number }[]>`
    select id, name, schedule_label, capacity, team_count
      from zenith.zls_groups order by starts_at nulls last, id
  `
  return {
    kind: 'pick',
    team: team.teamName,
    groups: groups.map((g) => ({ id: g.id, name: g.name, schedule: g.scheduleLabel, capacity: g.capacity, left: g.capacity - g.teamCount })),
  }
}

export async function choose(canonicalKey: string, groupId: number, ipHash: string): Promise<ZlsChoice> {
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
      if (r.status === 'ok') {
        await audit(db(), { ...PUBLIC_ACTOR, surface: 'hq', ipHash }, 'zls.group_chosen', { type: 'zls_team', id: String(team.id) }, { group: r.chosenGroup })
      }
      return { kind: 'done', team: team.teamName, group: await chosenGroup(r.chosenGroup!), fresh: r.status === 'ok' }
    }
    case 'invalid_key':
      return { kind: 'invalid' }
    case 'full':
      return { kind: 'full' }
    case 'no_group':
      return { kind: 'no_group' }
    default:
      return { kind: 'closed' }
  }
}
