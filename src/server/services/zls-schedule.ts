import 'server-only'
import { ROUND_NAME, ZLS_STAGES, type ZlsRound, type ZlsStage } from '@/lib/zls-stages'
import { db } from '../db'

/**
 * Zenith Legion Series — schedule & settings editor on /admin?tab=schedule.
 *
 * Every round has groups with the same shape (name, schedule label, start time,
 * WhatsApp link, capacity; later rounds also a first slot). The first round lives in
 * zls_groups, the Qualifiers Round in zls_qr_groups and the knockout stages in
 * zls_stage_groups. Team counts and slots stay under the database triggers: a group
 * cannot shrink below the teams already in it, and a group with teams cannot be deleted.
 */

export const SCHEDULE_ROUNDS: ZlsRound[] = ['first', 'qr', ...ZLS_STAGES]

export type ScheduleGroup = {
  id: number
  name: string
  scheduleLabel: string
  startsAt: string | null
  whatsappUrl: string
  capacity: number
  firstSlot: number | null
  teamCount: number
}

export type ScheduleRound = { round: ZlsRound; name: string; open: boolean; closesAt: string | null; groups: ScheduleGroup[] }

type Row = Omit<ScheduleGroup, 'startsAt'> & { startsAt: Date | null }
const iso = (d: Date | null) => (d ? d.toISOString() : null)
const toGroup = (r: Row): ScheduleGroup => ({ ...r, startsAt: iso(r.startsAt), firstSlot: r.firstSlot ?? null })

async function groupsOf(round: ZlsRound): Promise<ScheduleGroup[]> {
  const rows =
    round === 'first'
      ? await db()<Row[]>`select id, name, schedule_label, starts_at, whatsapp_url, capacity, null::smallint as first_slot, team_count from zenith.zls_groups order by starts_at nulls last, id`
      : round === 'qr'
        ? await db()<Row[]>`select id, name, schedule_label, starts_at, whatsapp_url, capacity, first_slot, team_count from zenith.zls_qr_groups order by starts_at nulls last, id`
        : await db()<Row[]>`select id, name, schedule_label, starts_at, whatsapp_url, capacity, first_slot, team_count from zenith.zls_stage_groups where stage = ${round} order by starts_at nulls last, id`
  return rows.map(toGroup)
}

export async function scheduleData(): Promise<{ rounds: ScheduleRound[]; adminEmail: string | null }> {
  const [s] = await db()<{ isOpen: boolean; closesAt: Date | null; qrIsOpen: boolean; qrClosesAt: Date | null; adminEmail: string | null }[]>`
    select is_open, closes_at, qr_is_open, qr_closes_at, admin_email from zenith.zls_settings limit 1
  `
  const stages = await db()<{ code: ZlsStage; isOpen: boolean; closesAt: Date | null }[]>`select code, is_open, closes_at from zenith.zls_stages`
  const rounds: ScheduleRound[] = []
  for (const round of SCHEDULE_ROUNDS) {
    const st = round === 'first' ? { open: s?.isOpen ?? false, closesAt: s?.closesAt ?? null } : round === 'qr' ? { open: s?.qrIsOpen ?? false, closesAt: s?.qrClosesAt ?? null } : (() => {
      const x = stages.find((r) => r.code === round)
      return { open: x?.isOpen ?? false, closesAt: x?.closesAt ?? null }
    })()
    rounds.push({ round, name: ROUND_NAME[round], open: st.open, closesAt: iso(st.closesAt), groups: await groupsOf(round) })
  }
  return { rounds, adminEmail: s?.adminEmail ?? null }
}

export type GroupInput = {
  name: string
  scheduleLabel: string
  startsAt: Date | null
  whatsappUrl: string
  capacity: number
  firstSlot: number | null
}

export type ScheduleResult = 'ok' | 'not_found' | 'below_teams' | 'has_teams' | 'slot_locked' | 'exists' | 'invalid'

function pgCode(e: unknown) {
  return e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : ''
}

async function current(round: ZlsRound, id: number) {
  const [g] = (await groupsOf(round)).filter((x) => x.id === id)
  return g ?? null
}

export async function updateGroup(round: ZlsRound, id: number, v: GroupInput): Promise<ScheduleResult> {
  const g = await current(round, id)
  if (!g) return 'not_found'
  if (v.capacity < g.teamCount) return 'below_teams'
  if (round !== 'first' && v.firstSlot !== null && v.firstSlot !== g.firstSlot && g.teamCount > 0) return 'slot_locked'
  const firstSlot = round === 'first' ? null : (v.firstSlot ?? g.firstSlot ?? 5)
  try {
    if (round === 'first') {
      await db()`update zenith.zls_groups set name = ${v.name}, schedule_label = ${v.scheduleLabel}, starts_at = ${v.startsAt}, whatsapp_url = ${v.whatsappUrl}, capacity = ${v.capacity} where id = ${id}`
    } else if (round === 'qr') {
      await db()`update zenith.zls_qr_groups set name = ${v.name}, schedule_label = ${v.scheduleLabel}, starts_at = ${v.startsAt}, whatsapp_url = ${v.whatsappUrl}, capacity = ${v.capacity}, first_slot = ${firstSlot} where id = ${id}`
    } else {
      await db()`update zenith.zls_stage_groups set name = ${v.name}, schedule_label = ${v.scheduleLabel}, starts_at = ${v.startsAt}, whatsapp_url = ${v.whatsappUrl}, capacity = ${v.capacity}, first_slot = ${firstSlot} where stage = ${round} and id = ${id}`
    }
  } catch (e) {
    if (pgCode(e) === '23514') return 'invalid'
    throw e
  }
  return 'ok'
}

export async function addGroup(round: ZlsRound, v: GroupInput): Promise<{ result: ScheduleResult; id?: number }> {
  const ids = (await groupsOf(round)).map((g) => g.id)
  const id = ids.length ? Math.max(...ids) + 1 : 1
  if (id > 99) return { result: 'invalid' }
  const firstSlot = v.firstSlot ?? 5
  try {
    if (round === 'first') {
      await db()`insert into zenith.zls_groups (id, name, schedule_label, starts_at, whatsapp_url, capacity) values (${id}, ${v.name}, ${v.scheduleLabel}, ${v.startsAt}, ${v.whatsappUrl}, ${v.capacity})`
    } else if (round === 'qr') {
      await db()`insert into zenith.zls_qr_groups (id, name, schedule_label, starts_at, whatsapp_url, capacity, first_slot) values (${id}, ${v.name}, ${v.scheduleLabel}, ${v.startsAt}, ${v.whatsappUrl}, ${v.capacity}, ${firstSlot})`
    } else {
      await db()`insert into zenith.zls_stage_groups (stage, id, name, schedule_label, starts_at, whatsapp_url, capacity, first_slot) values (${round}, ${id}, ${v.name}, ${v.scheduleLabel}, ${v.startsAt}, ${v.whatsappUrl}, ${v.capacity}, ${firstSlot})`
    }
  } catch (e) {
    if (pgCode(e) === '23505') return { result: 'exists' }
    if (pgCode(e) === '23514') return { result: 'invalid' }
    throw e
  }
  return { result: 'ok', id }
}

/** Only an empty group can be deleted (no team has chosen it). */
export async function deleteGroup(round: ZlsRound, id: number): Promise<ScheduleResult> {
  const g = await current(round, id)
  if (!g) return 'not_found'
  if (g.teamCount > 0) return 'has_teams'
  try {
    const rows =
      round === 'first'
        ? await db()`delete from zenith.zls_groups where id = ${id} and team_count = 0 returning id`
        : round === 'qr'
          ? await db()`delete from zenith.zls_qr_groups where id = ${id} and team_count = 0 returning id`
          : await db()`delete from zenith.zls_stage_groups where stage = ${round} and id = ${id} and team_count = 0 returning id`
    return rows.length ? 'ok' : 'has_teams'
  } catch (e) {
    if (pgCode(e) === '23503') return 'has_teams'
    throw e
  }
}

/** Opens or closes group selection for a round; closesAt closes it automatically at that time. */
export async function setRoundOpen(round: ZlsRound, open: boolean, closesAt: Date | null) {
  if (round === 'first') {
    await db()`insert into zenith.zls_settings (id, is_open, closes_at) values (true, ${open}, ${closesAt}) on conflict (id) do update set is_open = excluded.is_open, closes_at = excluded.closes_at, updated_at = now()`
  } else if (round === 'qr') {
    await db()`insert into zenith.zls_settings (id, qr_is_open, qr_closes_at) values (true, ${open}, ${closesAt}) on conflict (id) do update set qr_is_open = excluded.qr_is_open, qr_closes_at = excluded.qr_closes_at, updated_at = now()`
  } else {
    await db()`update zenith.zls_stages set is_open = ${open}, closes_at = ${closesAt} where code = ${round}`
  }
}

/** Where "group is full" emails go. */
export async function setAdminEmail(email: string | null) {
  await db()`insert into zenith.zls_settings (id, admin_email) values (true, ${email}) on conflict (id) do update set admin_email = excluded.admin_email, updated_at = now()`
}
