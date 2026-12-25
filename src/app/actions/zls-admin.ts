'use server'

import { refresh } from 'next/cache'
import { consume, RateLimitError } from '@/server/rate-limit'
import { assertSameOrigin, ipHash, OriginError } from '@/server/request'
import { isZlsStage, type ZlsRound, type ZlsStage } from '@/lib/zls-stages'
import { normalizeWhatsAppUrl, parsePktLocal, scheduleLabelFor } from '@/lib/zls-schedule'
import { addGroup, deleteGroup, setAdminEmail, setRoundOpen, updateGroup, type GroupInput, type ScheduleResult } from '@/server/services/zls-schedule'
import {
  createQrTeam,
  createStageTeam,
  markStageWhatsAppSent,
  qualifyStageTeams,
  unmarkStageWhatsAppSent,
  unqualifyStageTeam,
  endAdminSession,
  isAdmin,
  normalizePhone,
  qualifyTeams,
  unqualifyTeam,
  updateTeamContact,
  markQrWhatsAppSent,
  markWhatsAppSent,
  moveTeam,
  startAdminSession,
  unmarkQrWhatsAppSent,
  unmarkWhatsAppSent,
  verifyHisaabPassword,
} from '@/server/services/zls-admin'

export type ZlsLoginState = { error?: string }

export async function zlsAdminLogin(_: ZlsLoginState, fd: FormData): Promise<ZlsLoginState> {
  try {
    await assertSameOrigin()
    const ip = await ipHash()
    await consume(`zls-admin:${ip}`, 10, 900)
    const ok = await verifyHisaabPassword(String(fd.get('password') ?? ''))
    if (!ok) return { error: 'Wrong password. Use the ZenithHisaab password.' }
    await startAdminSession()
    refresh()
    return {}
  } catch (e) {
    if (e instanceof RateLimitError) return { error: 'Too many attempts. Wait 15 minutes and try again.' }
    if (e instanceof OriginError) return { error: e.message }
    console.error('zls admin login failed', e instanceof Error ? e.message : e)
    return { error: 'Could not check the password right now. Try again in a minute.' }
  }
}

export async function zlsAdminLogout() {
  await assertSameOrigin()
  await endAdminSession()
  refresh()
}

/** Records that an admin opened the WhatsApp message for a team. */
export async function zlsMarkSent(teamId: number, by: string): Promise<boolean> {
  await assertSameOrigin()
  if (!(await isAdmin())) return false
  if (!Number.isInteger(teamId) || teamId < 1) return false
  await markWhatsAppSent(teamId, by || 'admin')
  return true
}

/** Clears the "sent" mark, e.g. after a test click. */
export async function zlsUnmarkSent(teamId: number): Promise<boolean> {
  await assertSameOrigin()
  if (!(await isAdmin())) return false
  if (!Number.isInteger(teamId) || teamId < 1) return false
  await unmarkWhatsAppSent(teamId)
  return true
}

/** Qualifiers Round: records that an admin opened the WhatsApp message for a qualified team. */
export async function zlsQrMarkSent(teamId: number, by: string): Promise<boolean> {
  await assertSameOrigin()
  if (!(await isAdmin())) return false
  if (!Number.isInteger(teamId) || teamId < 1) return false
  await markQrWhatsAppSent(teamId, by || 'admin')
  return true
}

/** Qualifiers Round: clears the "sent" mark. */
export async function zlsQrUnmarkSent(teamId: number): Promise<boolean> {
  await assertSameOrigin()
  if (!(await isAdmin())) return false
  if (!Number.isInteger(teamId) || teamId < 1) return false
  await unmarkQrWhatsAppSent(teamId)
  return true
}

/** Qualifiers Round: mark first-round teams as qualified (they keep their key). */
export async function zlsQrQualify(ids: number[]): Promise<{ added: number } | { error: string }> {
  await assertSameOrigin()
  if (!(await isAdmin())) return { error: 'Your admin session has expired. Reload and sign in again.' }
  const clean = [...new Set(ids)].filter((n) => Number.isInteger(n) && n > 0).slice(0, 200)
  const added = await qualifyTeams(clean)
  refresh()
  return { added }
}

/** Qualifiers Round: take a team off the list (only before it has chosen a group). */
export async function zlsQrUnqualify(id: number): Promise<{ ok: boolean; error?: string }> {
  await assertSameOrigin()
  if (!(await isAdmin())) return { ok: false, error: 'Your admin session has expired. Reload and sign in again.' }
  if (!Number.isInteger(id) || id < 1) return { ok: false }
  const ok = await unqualifyTeam(id)
  refresh()
  return ok ? { ok } : { ok, error: 'That team has already chosen a group, so it stays on the list.' }
}

export type ZlsCreateState = {
  error?: string
  values?: { name: string; phone: string; email: string }
  created?: { id: number; team: string; key: string; wa: string | null }
}

/** Qualifiers Round: create a brand-new team with a fresh random key and add it to the list. */
export async function zlsQrCreateTeam(_: ZlsCreateState, fd: FormData): Promise<ZlsCreateState> {
  return createTeam(fd, (name, phone, email) => createQrTeam(name, phone, email))
}

/** Knockout stage: create a brand-new team with a fresh random key and add it to that stage's list. */
export async function zlsStageCreateTeam(stage: ZlsStage, _: ZlsCreateState, fd: FormData): Promise<ZlsCreateState> {
  if (!isZlsStage(stage)) return { error: 'Unknown round.' }
  return createTeam(fd, (name, phone, email) => createStageTeam(stage, name, phone, email))
}

async function createTeam(
  fd: FormData,
  create: (name: string, phone: string | null, email: string | null) => Promise<NonNullable<ZlsCreateState['created']>>,
): Promise<ZlsCreateState> {
  const values = {
    name: String(fd.get('name') ?? '').trim().slice(0, 120),
    phone: String(fd.get('phone') ?? '').trim().slice(0, 30),
    email: String(fd.get('email') ?? '').trim().slice(0, 200),
  }
  try {
    await assertSameOrigin()
    if (!(await isAdmin())) return { error: 'Your admin session has expired. Reload and sign in again.', values }
    if (values.name.length < 2) return { error: 'Enter the team name.', values }
    const phone = values.phone ? normalizePhone(values.phone) : null
    if (values.phone && !phone) return { error: 'That WhatsApp number does not look right. Use e.g. 0300 1234567 or +92 300 1234567.', values }
    if (values.email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(values.email)) return { error: 'That email does not look right (or leave it empty).', values }
    const ip = await ipHash()
    await consume(`zls-admin-create:${ip}`, 40, 3600)
    const created = await create(values.name, phone, values.email || null)
    refresh()
    return { created }
  } catch (e) {
    if (e instanceof RateLimitError) return { error: 'Too many teams created in a short time. Wait a while and try again.', values }
    if (e instanceof OriginError) return { error: e.message, values }
    console.error('zls create team failed', e instanceof Error ? e.message : e)
    return { error: 'Could not create the team. Try again in a minute.', values }
  }
}

/** Knockout stage: records that an admin opened the WhatsApp message for a qualified team. */
export async function zlsStageMarkSent(stage: ZlsStage, teamId: number, by: string): Promise<boolean> {
  await assertSameOrigin()
  if (!(await isAdmin())) return false
  if (!isZlsStage(stage) || !Number.isInteger(teamId) || teamId < 1) return false
  await markStageWhatsAppSent(stage, teamId, by || 'admin')
  return true
}

/** Knockout stage: clears the "sent" mark. */
export async function zlsStageUnmarkSent(stage: ZlsStage, teamId: number): Promise<boolean> {
  await assertSameOrigin()
  if (!(await isAdmin())) return false
  if (!isZlsStage(stage) || !Number.isInteger(teamId) || teamId < 1) return false
  await unmarkStageWhatsAppSent(stage, teamId)
  return true
}

/** Knockout stage: add existing teams to the stage's list (they keep their key). */
export async function zlsStageQualify(stage: ZlsStage, ids: number[]): Promise<{ added: number } | { error: string }> {
  await assertSameOrigin()
  if (!(await isAdmin())) return { error: 'Your admin session has expired. Reload and sign in again.' }
  if (!isZlsStage(stage)) return { error: 'Unknown round.' }
  const clean = [...new Set(ids)].filter((n) => Number.isInteger(n) && n > 0).slice(0, 200)
  const added = await qualifyStageTeams(stage, clean)
  refresh()
  return { added }
}

/** Knockout stage: take a team off the list (only before it has chosen a group). */
export async function zlsStageUnqualify(stage: ZlsStage, id: number): Promise<{ ok: boolean; error?: string }> {
  await assertSameOrigin()
  if (!(await isAdmin())) return { ok: false, error: 'Your admin session has expired. Reload and sign in again.' }
  if (!isZlsStage(stage) || !Number.isInteger(id) || id < 1) return { ok: false }
  const ok = await unqualifyStageTeam(stage, id)
  refresh()
  return ok ? { ok } : { ok, error: 'That team has already chosen a group, so it stays on the list.' }
}

/** Staff: change a team's group (or remove it from its group). Capacity still applies. */
export async function zlsMoveTeam(round: 'first' | 'qr' | ZlsStage, teamId: number, groupId: number | null): Promise<{ ok: boolean; error?: string }> {
  await assertSameOrigin()
  if (!(await isAdmin())) return { ok: false, error: 'Your admin session has expired. Reload and sign in again.' }
  if (round !== 'first' && round !== 'qr' && !isZlsStage(round)) return { ok: false, error: 'Unknown round.' }
  if (!Number.isInteger(teamId) || teamId < 1) return { ok: false, error: 'Unknown team.' }
  if (groupId !== null && (!Number.isInteger(groupId) || groupId < 1 || groupId > 99)) return { ok: false, error: 'Unknown group.' }
  const r = await moveTeam(round, teamId, groupId)
  refresh()
  if (r === 'ok') return { ok: true }
  if (r === 'full') return { ok: false, error: 'That group is full. Move someone out first or pick another group.' }
  if (r === 'no_group') return { ok: false, error: 'That group does not exist.' }
  return { ok: false, error: 'That team is not in this round.' }
}

// ─── schedule & settings ─────────────────────────────────────────────────────

export type ZlsScheduleState = { error?: string; ok?: string }

const ROUNDS: readonly ZlsRound[] = ['sf', 'pf']
const isRound = (v: unknown): v is ZlsRound => typeof v === 'string' && (ROUNDS as readonly string[]).includes(v)

async function adminGuard(): Promise<string | null> {
  await assertSameOrigin()
  if (!(await isAdmin())) return 'Your admin session has expired. Reload and sign in again.'
  return null
}

function groupInput(fd: FormData, round: ZlsRound): { value?: GroupInput; error?: string } {
  const name = String(fd.get('name') ?? '').trim().slice(0, 60)
  if (name.length < 1) return { error: 'Enter the group name, e.g. QF-1.' }
  const startsRaw = String(fd.get('startsAt') ?? '').trim()
  const startsAt = startsRaw ? parsePktLocal(startsRaw) : null
  if (startsRaw && !startsAt) return { error: 'The date and time do not look right.' }
  let scheduleLabel = String(fd.get('scheduleLabel') ?? '').trim().slice(0, 80)
  if (!scheduleLabel) {
    if (!startsAt) return { error: 'Enter a date and time, or a schedule text.' }
    scheduleLabel = scheduleLabelFor(startsAt)
  }
  const whatsappUrl = normalizeWhatsAppUrl(String(fd.get('whatsappUrl') ?? ''))
  if (!whatsappUrl) return { error: 'The WhatsApp link should look like https://chat.whatsapp.com/AbCdEf123…' }
  const capacity = Number(fd.get('capacity'))
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) return { error: 'Teams per group must be a whole number from 1 to 100.' }
  let firstSlot: number | null = null
  if (round !== 'first') {
    const raw = String(fd.get('firstSlot') ?? '').trim()
    if (raw) {
      firstSlot = Number(raw)
      if (!Number.isInteger(firstSlot) || firstSlot < 1 || firstSlot > 99) return { error: 'The first slot must be a whole number from 1 to 99.' }
      if (firstSlot + capacity - 1 > 100) return { error: 'The first slot plus the teams per group goes past slot 100.' }
    }
  }
  return { value: { name, scheduleLabel, startsAt, whatsappUrl, capacity, firstSlot } }
}

const RESULT_TEXT: Record<Exclude<ScheduleResult, 'ok'>, string> = {
  not_found: 'That group no longer exists. Reload the page.',
  below_teams: 'Teams per group cannot be lower than the number of teams already in the group.',
  has_teams: 'Teams have already chosen this group, so it cannot be deleted. Move them to another group first.',
  slot_locked: 'Teams are already in this group, so its first slot cannot change.',
  exists: 'A group with that number already exists. Reload the page.',
  invalid: 'Those values were not accepted. Check the link, the numbers and the dates.',
}

async function scheduleAction(run: () => Promise<ZlsScheduleState>): Promise<ZlsScheduleState> {
  try {
    const denied = await adminGuard()
    if (denied) return { error: denied }
    const ip = await ipHash()
    await consume(`zls-admin-schedule:${ip}`, 120, 3600)
    const r = await run()
    if (r.ok) refresh()
    return r
  } catch (e) {
    if (e instanceof RateLimitError) return { error: 'Too many changes in a short time. Wait a while and try again.' }
    if (e instanceof OriginError) return { error: e.message }
    console.error('zls schedule change failed', e instanceof Error ? e.message : e)
    return { error: 'Could not save. Try again in a minute.' }
  }
}

/** Edits one group's name, date, schedule text, WhatsApp link, size and first slot. */
export async function zlsUpdateGroup(_: ZlsScheduleState, fd: FormData): Promise<ZlsScheduleState> {
  return scheduleAction(async () => {
    const round = fd.get('round')
    const id = Number(fd.get('id'))
    if (!isRound(round) || !Number.isInteger(id) || id < 1) return { error: 'Unknown group.' }
    const v = groupInput(fd, round)
    if (!v.value) return { error: v.error }
    const r = await updateGroup(round, id, v.value)
    return r === 'ok' ? { ok: `Saved ${v.value.name}.` } : { error: RESULT_TEXT[r] }
  })
}

/** Adds a new group to a round. */
export async function zlsAddGroup(_: ZlsScheduleState, fd: FormData): Promise<ZlsScheduleState> {
  return scheduleAction(async () => {
    const round = fd.get('round')
    if (!isRound(round)) return { error: 'Unknown round.' }
    const v = groupInput(fd, round)
    if (!v.value) return { error: v.error }
    const r = await addGroup(round, v.value)
    return r.result === 'ok' ? { ok: `Added ${v.value.name}.` } : { error: RESULT_TEXT[r.result] }
  })
}

/** Deletes a group that no team has chosen yet. */
export async function zlsDeleteGroup(_: ZlsScheduleState, fd: FormData): Promise<ZlsScheduleState> {
  return scheduleAction(async () => {
    const round = fd.get('round')
    const id = Number(fd.get('id'))
    if (!isRound(round) || !Number.isInteger(id) || id < 1) return { error: 'Unknown group.' }
    if (fd.get('confirm') !== 'yes') return { error: 'Tick the box to confirm the delete.' }
    const r = await deleteGroup(round, id)
    return r === 'ok' ? { ok: 'Group deleted.' } : { error: RESULT_TEXT[r] }
  })
}

/** Opens or closes group selection for a round, with an optional automatic closing time. */
export async function zlsSetRoundOpen(_: ZlsScheduleState, fd: FormData): Promise<ZlsScheduleState> {
  return scheduleAction(async () => {
    const round = fd.get('round')
    if (!isRound(round)) return { error: 'Unknown round.' }
    const open = fd.get('open') === 'yes'
    const raw = String(fd.get('closesAt') ?? '').trim()
    const closesAt = raw ? parsePktLocal(raw) : null
    if (raw && !closesAt) return { error: 'The closing time does not look right.' }
    await setRoundOpen(round, open, closesAt)
    return { ok: open ? 'Group selection is open.' : 'Group selection is closed.' }
  })
}

/** Where "group is full" emails go. */
export async function zlsSetAdminEmail(_: ZlsScheduleState, fd: FormData): Promise<ZlsScheduleState> {
  return scheduleAction(async () => {
    const email = String(fd.get('email') ?? '').trim().slice(0, 200)
    if (email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) return { error: 'That email does not look right (or leave it empty).' }
    await setAdminEmail(email || null)
    return { ok: email ? 'Alert email saved.' : 'Alert email removed.' }
  })
}

export type ZlsContactState = { ok?: boolean; error?: string }

/** Staff: set or fix a team's WhatsApp number / email (e.g. a team that never gave one). */
export async function zlsUpdateTeamContact(_: ZlsContactState, fd: FormData): Promise<ZlsContactState> {
  try {
    await assertSameOrigin()
    if (!(await isAdmin())) return { error: 'Your admin session has expired. Reload and sign in again.' }
    const id = Number(fd.get('id'))
    if (!Number.isInteger(id) || id < 1) return { error: 'Unknown team.' }
    const rawPhone = String(fd.get('phone') ?? '').trim().slice(0, 30)
    const rawEmail = String(fd.get('email') ?? '').trim().slice(0, 200)
    const phone = rawPhone ? normalizePhone(rawPhone) : null
    if (rawPhone && !phone) return { error: 'That WhatsApp number does not look right. Use e.g. 0300 1234567 or +92 300 1234567.' }
    if (rawEmail && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(rawEmail)) return { error: 'That email does not look right (or leave it empty).' }
    const ok = await updateTeamContact(id, phone, rawEmail || null)
    if (!ok) return { error: 'Unknown team.' }
    refresh()
    return { ok: true }
  } catch (e) {
    if (e instanceof OriginError) return { error: e.message }
    console.error('zls update contact failed', e instanceof Error ? e.message : e)
    return { error: 'Could not save. Try again in a minute.' }
  }
}
