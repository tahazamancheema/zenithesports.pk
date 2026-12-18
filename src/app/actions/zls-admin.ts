'use server'

import { refresh } from 'next/cache'
import { consume, RateLimitError } from '@/server/rate-limit'
import { assertSameOrigin, ipHash, OriginError } from '@/server/request'
import { isZlsStage, type ZlsStage } from '@/lib/zls-stages'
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
