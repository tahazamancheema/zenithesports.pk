'use server'

import { refresh } from 'next/cache'
import { consume, RateLimitError } from '@/server/rate-limit'
import { assertSameOrigin, ipHash, OriginError } from '@/server/request'
import {
  endAdminSession,
  isAdmin,
  markQrWhatsAppSent,
  markWhatsAppSent,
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
