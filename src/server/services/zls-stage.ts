import 'server-only'
import { STAGE_INFO, ZLS_STAGES, type ZlsStage } from '@/lib/zls-stages'
import { audit, PUBLIC_ACTOR } from '../audit'
import { db } from '../db'
import { enqueue } from '../notify'
import { hashKey, upper, type ZlsChoice, type ZlsChosen, type ZlsGroup, type ZlsLookup } from './zls'

/**
 * Zenith Legion Series knockout stages: Quarter Finals, Semi Finals, Grand Finals.
 *
 * Same rules as the Qualifiers Round, one stage at a time: teams keep their key,
 * only teams staff have added to zenith.zls_stage_teams for that stage can pick
 * a group, slots start at each group's first_slot. Enforced by the database:
 * see supabase/migrations/20261218000100_zenith_legion_series_knockout_stages.sql.
 */

async function isOpen(stage: ZlsStage) {
  const [row] = await db()<{ open: boolean }[]>`
    select exists (
      select 1 from zenith.zls_stages where code = ${stage} and is_open and (closes_at is null or closes_at > now())
    ) as open
  `
  return row.open
}

async function rosterOf(stage: ZlsStage, groupId: number) {
  return db()<{ slot: number; teamName: string }[]>`
    select q.slot, t.team_name
      from zenith.zls_stage_teams q join zenith.zls_teams t on t.id = q.team_id
     where q.stage = ${stage} and q.group_id = ${groupId}
     order by q.slot
  `
}

async function chosenGroup(stage: ZlsStage, id: number): Promise<ZlsChosen> {
  const [g] = await db()<{ id: number; name: string; scheduleLabel: string; whatsappUrl: string; capacity: number; startsAt: Date | null }[]>`
    select id, name, schedule_label, whatsapp_url, capacity, starts_at from zenith.zls_stage_groups where stage = ${stage} and id = ${id}
  `
  const r = await rosterOf(stage, id)
  return {
    id: g.id,
    name: g.name,
    schedule: g.scheduleLabel,
    whatsappUrl: g.whatsappUrl,
    capacity: g.capacity,
    teams: r.map((x) => upper(x.teamName)),
    slots: r.map((x) => x.slot),
    startsAt: g.startsAt ? g.startsAt.toISOString() : null,
  }
}

async function allGroups(stage: ZlsStage): Promise<ZlsGroup[]> {
  const groups = await db()<{ id: number; name: string; scheduleLabel: string; capacity: number; teamCount: number; startsAt: Date | null }[]>`
    select id, name, schedule_label, capacity, team_count, starts_at
      from zenith.zls_stage_groups where stage = ${stage} order by starts_at nulls last, id
  `
  const members = await db()<{ groupId: number; slot: number; teamName: string }[]>`
    select q.group_id, q.slot, t.team_name
      from zenith.zls_stage_teams q join zenith.zls_teams t on t.id = q.team_id
     where q.stage = ${stage} and q.group_id is not null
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
      startsAt: g.startsAt ? g.startsAt.toISOString() : null,
    }
  })
}

/** Public overview for the Legion Series main page: each round's groups, dates and fill (no team names). */
export type ZlsPublicRound = {
  stage: ZlsStage
  open: boolean
  groups: { id: number; name: string; schedule: string; startsAt: string | null; capacity: number; teamCount: number }[]
}

export async function publicRounds(): Promise<ZlsPublicRound[]> {
  const stages = await db()<{ code: ZlsStage; open: boolean }[]>`
    select code, (is_open and (closes_at is null or closes_at > now())) as open
      from zenith.zls_stages where code = any(${[...ZLS_STAGES]}::text[])
  `
  const groups = await db()<{ stage: ZlsStage; id: number; name: string; scheduleLabel: string; startsAt: Date | null; capacity: number; teamCount: number }[]>`
    select stage, id, name, schedule_label, starts_at, capacity, team_count
      from zenith.zls_stage_groups where stage = any(${[...ZLS_STAGES]}::text[])
     order by starts_at nulls last, id
  `
  return ZLS_STAGES.map((stage) => ({
    stage,
    open: stages.find((s) => s.code === stage)?.open ?? false,
    groups: groups
      .filter((g) => g.stage === stage)
      .map((g) => ({ id: g.id, name: g.name, schedule: g.scheduleLabel, startsAt: g.startsAt ? g.startsAt.toISOString() : null, capacity: g.capacity, teamCount: g.teamCount })),
  }))
}

export async function stageLookup(stage: ZlsStage, canonicalKey: string): Promise<ZlsLookup> {
  const [team] = await db()<{ teamName: string; qualified: boolean; groupId: number | null }[]>`
    select t.team_name, q.team_id is not null as qualified, q.group_id
      from zenith.zls_teams t left join zenith.zls_stage_teams q on q.team_id = t.id and q.stage = ${stage}
     where t.key_hash = ${hashKey(canonicalKey)}
  `
  if (!team) return { kind: 'invalid' }
  if (!team.qualified) return { kind: 'not_qualified', team: upper(team.teamName) }
  if (team.groupId !== null) return { kind: 'chosen', team: upper(team.teamName), group: await chosenGroup(stage, team.groupId) }
  if (!(await isOpen(stage))) return { kind: 'closed', team: upper(team.teamName) }
  return { kind: 'pick', team: upper(team.teamName), groups: await allGroups(stage) }
}

/** The first time a group reaches capacity, email its slot list (team names only, no numbers). */
async function notifyIfFull(stage: ZlsStage, groupId: number) {
  const [g] = await db()<{ name: string; scheduleLabel: string; capacity: number; adminEmail: string | null }[]>`
    update zenith.zls_stage_groups g set full_notified_at = now()
     where g.stage = ${stage} and g.id = ${groupId} and g.team_count >= g.capacity and g.full_notified_at is null
    returning g.name, g.schedule_label, g.capacity,
              (select admin_email from zenith.zls_settings limit 1) as admin_email
  `
  if (!g) return false
  const rows = await rosterOf(stage, groupId)
  const list = rows.map((r) => `${r.slot}. ${upper(r.teamName)}`).join('\n')
  await enqueue(db(), {
    channel: 'email',
    recipient: g.adminEmail,
    subject: `Zenith Legion Series ${STAGE_INFO[stage].name}: ${g.name} is full (${g.capacity}/${g.capacity})`,
    body: `${g.name} — ${g.scheduleLabel}\n\nSlot list:\n${list}\n\nAll groups: www.zenithesports.pk/zenithlegionseries/admin?round=${stage}`,
  })
  return true
}

export async function stageChoose(stage: ZlsStage, canonicalKey: string, groupId: number, ipHash: string): Promise<{ result: ZlsChoice; filled: boolean }> {
  const keyHash = hashKey(canonicalKey)
  const [r] = await db()<{ status: string; chosenGroup: number | null }[]>`
    select status, chosen_group from zenith.zls_stage_choose(${stage}, ${keyHash}, ${groupId}::smallint)
  `
  switch (r.status) {
    case 'ok':
    case 'already': {
      const [team] = await db()<{ id: number; teamName: string }[]>`
        select id, team_name from zenith.zls_teams where key_hash = ${keyHash}
      `
      let filled = false
      if (r.status === 'ok') {
        await audit(db(), { ...PUBLIC_ACTOR, surface: 'hq', ipHash }, `zls.${stage}_group_chosen`, { type: 'zls_team', id: String(team.id) }, { group: r.chosenGroup })
        filled = await notifyIfFull(stage, r.chosenGroup!)
      }
      return { result: { kind: 'done', team: upper(team.teamName), group: await chosenGroup(stage, r.chosenGroup!), fresh: r.status === 'ok' }, filled }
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
