import 'server-only'
import { createDecipheriv, createHash } from 'node:crypto'
import { cookies } from 'next/headers'
import { hmac, safeEqual } from '../crypto'
import { db } from '../db'
import { env, isProd } from '../env'
import { upper } from './zls'

/**
 * Zenith Legion Series — admin send page (/admin/zls-links).
 *
 * Access uses the ZenithHisaab password: it is checked against the same
 * Supabase Auth account the Hisaab ledger signs in with (public/hisaab/admin/
 * config.js), and the account must be a Hisaab admin. Changing the Hisaab
 * password changes this page's password too. A signed cookie then keeps the
 * admin in for 12 hours.
 */

// Public values, identical to public/hisaab/admin/config.js (the anon key is public by design).
const HISAAB_SUPABASE_URL = 'https://tzxvmmmxxcaiocmeejng.supabase.co'
const HISAAB_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR6eHZtbW14eGNhaW9jbWVlam5nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYzNzExMjMsImV4cCI6MjA5MTk0NzEyM30.z2rAj3HbpGTaY9mWpxPrjrYVlFPNd7zEA02BMcbjg_0'
const HISAAB_LOGIN_EMAIL = 'hisaab@zenithesports.pk'

const COOKIE = 'zls_admin'
const COOKIE_PATH = '/admin/zls-links'
const SESSION_SECONDS = 12 * 3600

export async function verifyHisaabPassword(password: string): Promise<boolean> {
  if (!password || password.length > 200) return false
  const res = await fetch(`${HISAAB_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: HISAAB_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: HISAAB_LOGIN_EMAIL, password }),
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  })
  if (!res.ok) return false
  const { access_token: token } = (await res.json()) as { access_token?: string }
  if (!token) return false
  const auth = { apikey: HISAAB_ANON_KEY, Authorization: `Bearer ${token}` }
  try {
    // Same check the Hisaab app makes: the account must be listed as a Hisaab admin.
    const admins = await fetch(`${HISAAB_SUPABASE_URL}/rest/v1/hisaab_admins?select=user_id&limit=1`, {
      headers: auth,
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    })
    if (!admins.ok) return false
    const rows = (await admins.json()) as unknown[]
    return Array.isArray(rows) && rows.length > 0
  } finally {
    // Do not leave a Hisaab session behind.
    await fetch(`${HISAAB_SUPABASE_URL}/auth/v1/logout?scope=local`, { method: 'POST', headers: auth, signal: AbortSignal.timeout(5000) }).catch(() => {})
  }
}

const sign = (exp: number) => hmac(`zls-admin:${exp}`).slice(0, 48)

export async function startAdminSession() {
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS
  ;(await cookies()).set(COOKIE, `${exp}.${sign(exp)}`, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'strict',
    path: COOKIE_PATH,
    maxAge: SESSION_SECONDS,
  })
}

export async function endAdminSession() {
  ;(await cookies()).set(COOKIE, '', { httpOnly: true, secure: isProd, sameSite: 'strict', path: COOKIE_PATH, maxAge: 0 })
}

export async function isAdmin(): Promise<boolean> {
  const raw = (await cookies()).get(COOKIE)?.value ?? ''
  const [expRaw, sig] = raw.split('.')
  const exp = Number(expRaw)
  if (!Number.isFinite(exp) || !sig || exp < Date.now() / 1000) return false
  return safeEqual(sig, sign(exp))
}

// ─── keys ────────────────────────────────────────────────────────────────────

/** key_enc = base64url(iv[12] ‖ tag[16] ‖ ciphertext), AES-256-GCM, key = sha256(ZLS_KEY_SECRET). */
function decryptKey(enc: string | null): string | null {
  if (!enc || !env.ZLS_KEY_SECRET) return null
  try {
    const raw = Buffer.from(enc, 'base64url')
    const key = createHash('sha256').update(env.ZLS_KEY_SECRET).digest()
    const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
    d.setAuthTag(raw.subarray(12, 28))
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8')
  } catch {
    return null
  }
}

export const keysConfigured = () => Boolean(env.ZLS_KEY_SECRET)

// ─── data ────────────────────────────────────────────────────────────────────

export type AdminTeam = {
  id: number
  team: string
  phone: string | null
  /** Digits for wa.me (international, no +), or null when the number is unusable. */
  wa: string | null
  email: string | null
  key: string | null
  groupId: number | null
  waSentAt: string | null
  waSentBy: string | null
  emailSentAt: string | null
  /** Qualifiers Round only: the day staff added the team to the qualified list. */
  qualifiedOn?: string
}
export type AdminGroup = {
  id: number
  name: string
  schedule: string
  capacity: number
  /** In slot order. phone is null in the Qualifiers Round (slot lists carry names only). */
  teams: { id: number; team: string; phone: string | null; slot: number }[]
}

export async function adminData(): Promise<{ teams: AdminTeam[]; groups: AdminGroup[]; open: boolean }> {
  const rows = await db()<
    {
      id: number
      teamName: string
      phone: string | null
      email: string | null
      keyEnc: string | null
      groupId: number | null
      waSentAt: Date | null
      waSentBy: string | null
      emailSentAt: Date | null
      chosenAt: Date | null
    }[]
  >`
    select id, team_name, phone, email, key_enc, group_id, wa_sent_at, wa_sent_by, email_sent_at, chosen_at
      from zenith.zls_teams order by id
  `
  const groups = await db()<{ id: number; name: string; scheduleLabel: string; capacity: number }[]>`
    select id, name, schedule_label, capacity from zenith.zls_groups order by starts_at nulls last, id
  `
  const [s] = await db()<{ open: boolean }[]>`
    select exists (select 1 from zenith.zls_settings where is_open and (closes_at is null or closes_at > now())) as open
  `
  const teams: AdminTeam[] = rows.map((r) => ({
    id: r.id,
    team: upper(r.teamName),
    phone: r.phone,
    wa: r.phone && /^\+\d{10,15}$/.test(r.phone) ? r.phone.slice(1) : null,
    email: r.email,
    key: decryptKey(r.keyEnc),
    groupId: r.groupId,
    waSentAt: r.waSentAt ? r.waSentAt.toISOString() : null,
    waSentBy: r.waSentBy,
    emailSentAt: r.emailSentAt ? r.emailSentAt.toISOString() : null,
  }))
  const byGroup = [...rows]
    .filter((r) => r.groupId !== null)
    .sort((a, b) => (a.chosenAt?.getTime() ?? 0) - (b.chosenAt?.getTime() ?? 0) || a.id - b.id)
  return {
    teams,
    open: s.open,
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      schedule: g.scheduleLabel,
      capacity: g.capacity,
      teams: byGroup.filter((r) => r.groupId === g.id).map((r, i) => ({ id: r.id, team: upper(r.teamName), phone: r.phone, slot: i + 1 })),
    })),
  }
}

export async function markWhatsAppSent(teamId: number, by: string) {
  await db()`
    update zenith.zls_teams set wa_sent_at = now(), wa_sent_by = ${by.slice(0, 40)}
     where id = ${teamId}
  `
}

export async function unmarkWhatsAppSent(teamId: number) {
  await db()`update zenith.zls_teams set wa_sent_at = null, wa_sent_by = null where id = ${teamId}`
}

// ─── Qualifiers Round ────────────────────────────────────────────────────────

/** Qualified teams only (zenith.zls_qr_teams), newest day first, then by team number. */
export async function qrAdminData(): Promise<{ teams: AdminTeam[]; groups: AdminGroup[]; open: boolean }> {
  const rows = await db()<
    {
      id: number
      teamName: string
      phone: string | null
      email: string | null
      keyEnc: string | null
      groupId: number | null
      slot: number | null
      waSentAt: Date | null
      waSentBy: string | null
      qualifiedOn: Date
    }[]
  >`
    select t.id, t.team_name, t.phone, t.email, t.key_enc, q.group_id, q.slot, q.wa_sent_at, q.wa_sent_by, q.qualified_on
      from zenith.zls_qr_teams q join zenith.zls_teams t on t.id = q.team_id
     order by q.qualified_on desc, t.id
  `
  const groups = await db()<{ id: number; name: string; scheduleLabel: string; capacity: number }[]>`
    select id, name, schedule_label, capacity from zenith.zls_qr_groups order by starts_at nulls last, id
  `
  const [s] = await db()<{ open: boolean }[]>`
    select exists (select 1 from zenith.zls_settings where qr_is_open and (qr_closes_at is null or qr_closes_at > now())) as open
  `
  return {
    open: s.open,
    teams: rows.map((r) => ({
      id: r.id,
      team: upper(r.teamName),
      phone: r.phone,
      wa: r.phone && /^\+\d{10,15}$/.test(r.phone) ? r.phone.slice(1) : null,
      email: r.email,
      key: decryptKey(r.keyEnc),
      groupId: r.groupId,
      waSentAt: r.waSentAt ? r.waSentAt.toISOString() : null,
      waSentBy: r.waSentBy,
      emailSentAt: null,
      qualifiedOn: r.qualifiedOn.toISOString().slice(0, 10),
    })),
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      schedule: g.scheduleLabel,
      capacity: g.capacity,
      teams: rows
        .filter((r) => r.groupId === g.id && r.slot !== null)
        .sort((a, b) => a.slot! - b.slot!)
        .map((r) => ({ id: r.id, team: upper(r.teamName), phone: null, slot: r.slot! })),
    })),
  }
}

export async function markQrWhatsAppSent(teamId: number, by: string) {
  await db()`
    update zenith.zls_qr_teams set wa_sent_at = now(), wa_sent_by = ${by.slice(0, 40)}
     where team_id = ${teamId}
  `
}

export async function unmarkQrWhatsAppSent(teamId: number) {
  await db()`update zenith.zls_qr_teams set wa_sent_at = null, wa_sent_by = null where team_id = ${teamId}`
}
