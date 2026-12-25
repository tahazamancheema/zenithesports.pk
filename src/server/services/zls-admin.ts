import 'server-only'
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from 'node:crypto'
import { cookies } from 'next/headers'
import { ROUND_NAME, STAGE_INFO, type ZlsStage } from '@/lib/zls-stages'
import { hmac, safeEqual } from '../crypto'
import { db } from '../db'
import { env, isProd } from '../env'
import { hashKey, upper } from './zls'

/**
 * Zenith Legion Series — admin send page (/admin).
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
const COOKIE_PATH = '/zenithlegionseries/admin'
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

function encryptKey(plain: string): string {
  if (!env.ZLS_KEY_SECRET) throw new Error('ZLS_KEY_SECRET is not set')
  const key = createHash('sha256').update(env.ZLS_KEY_SECRET).digest()
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url')
}

const KEY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** A fresh random key in the canonical ZLS-XXXX-XXXX form (crypto-random, no look-alike characters). */
function generateKey() {
  const body = Array.from({ length: 8 }, () => KEY_ALPHABET[randomInt(KEY_ALPHABET.length)]).join('')
  return `ZLS-${body.slice(0, 4)}-${body.slice(4)}`
}

/** Pakistani numbers in any common form (0300 1234567, 92300…, +92 300-…) → +92300…; others need a leading +. */
export function normalizePhone(input: string): string | null {
  const d = input.replace(/[\s\-().]/g, '')
  let out: string
  if (/^03\d{9}$/.test(d)) out = `+92${d.slice(1)}`
  else if (/^923\d{9}$/.test(d)) out = `+${d}`
  else if (/^00\d{10,15}$/.test(d)) out = `+${d.slice(2)}`
  else out = d
  return /^\+\d{10,15}$/.test(out) ? out : null
}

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

/** First-round teams that are not on the Qualifiers Round list yet (to mark as qualified). */
export type QrCandidate = { id: number; team: string; group: string | null }

export async function qrCandidates(): Promise<QrCandidate[]> {
  const rows = await db()<{ id: number; teamName: string; groupName: string | null; scheduleLabel: string | null }[]>`
    select t.id, t.team_name, g.name as group_name, g.schedule_label
      from zenith.zls_teams t
      left join zenith.zls_groups g on g.id = t.group_id
     where not exists (select 1 from zenith.zls_qr_teams q where q.team_id = t.id)
     order by g.starts_at nulls last, t.group_id nulls last, t.team_name
  `
  return rows.map((r) => ({ id: r.id, team: upper(r.teamName), group: r.groupName ? `${r.groupName} · ${r.scheduleLabel}` : null }))
}

/** Adds first-round teams to the Qualifiers Round list. Teams keep their existing key. */
export async function qualifyTeams(ids: number[]) {
  if (ids.length === 0) return 0
  const rows = await db()`
    insert into zenith.zls_qr_teams (team_id)
    select id from zenith.zls_teams where id = any(${ids}::int[])
    on conflict do nothing
    returning team_id
  `
  return rows.length
}

/** Takes a team off the list, only while it has not chosen a group (the database blocks the rest). */
export async function unqualifyTeam(id: number) {
  const rows = await db()`delete from zenith.zls_qr_teams where team_id = ${id} and group_id is null returning team_id`
  return rows.length > 0
}

/**
 * Creates a brand-new team straight into the Qualifiers Round with a fresh
 * random key (stored only as a hash plus the encrypted copy shown here).
 */
export async function createQrTeam(name: string, phone: string | null, email: string | null) {
  return createTeamInto('qr', name, phone, email)
}

async function createTeamInto(round: 'qr' | { stage: ZlsStage }, name: string, phone: string | null, email: string | null) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const key = generateKey()
    try {
      const id = await db().begin(async (tx) => {
        await tx`lock table zenith.zls_teams in share row exclusive mode`
        const [{ next }] = await tx<{ next: number }[]>`select coalesce(max(id), 0) + 1 as next from zenith.zls_teams`
        await tx`
          insert into zenith.zls_teams (id, team_name, phone, email, key_hash, key_enc)
          values (${next}, ${name}, ${phone}, ${email}, ${hashKey(key)}, ${encryptKey(key)})
        `
        if (round === 'qr') await tx`insert into zenith.zls_qr_teams (team_id) values (${next})`
        else await tx`insert into zenith.zls_stage_teams (stage, team_id) values (${round.stage}, ${next})`
        return next
      })
      return { id, team: upper(name), key, wa: phone ? phone.slice(1) : null }
    } catch (e) {
      // A key collision (one in ~850 billion) just retries with a new key.
      if (e instanceof Error && 'constraint_name' in e && (e as { constraint_name?: string }).constraint_name === 'zls_teams_key_hash_key') continue
      throw e
    }
  }
  throw new Error('Could not generate a unique key')
}

/**
 * Staff move: put a team in another group, or take it out of its group (groupId null).
 * Uses the staff override, so the "final choice" lock is lifted for this one change;
 * the group capacity is still enforced by the database. In the Qualifiers Round the
 * team gets the lowest free slot in its new group.
 */
export async function moveTeam(round: 'first' | 'qr' | ZlsStage, teamId: number, groupId: number | null): Promise<'ok' | 'full' | 'no_group' | 'not_found'> {
  try {
    return await db().begin(async (tx) => {
      await tx`select set_config('zenith.zls_override', 'on', true)`
      const rows =
        round !== 'first' && round !== 'qr'
          ? await tx`
              update zenith.zls_stage_teams
                 set group_id = ${groupId}, slot = null,
                     chosen_at = case when ${groupId}::smallint is null then null else now() end
               where stage = ${round} and team_id = ${teamId}
              returning team_id`
          : round === 'qr'
          ? await tx`
              update zenith.zls_qr_teams
                 set group_id = ${groupId}, slot = null,
                     chosen_at = case when ${groupId}::smallint is null then null else now() end
               where team_id = ${teamId}
              returning team_id`
          : await tx`
              update zenith.zls_teams
                 set group_id = ${groupId},
                     chosen_at = case when ${groupId}::smallint is null then null else coalesce(chosen_at, now()) end
               where id = ${teamId}
              returning id`
      return rows.length ? 'ok' : 'not_found'
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (msg.includes('zls_full')) return 'full'
    if (msg.includes('zls_no_group')) return 'no_group'
    throw e
  }
}

// ─── Knockout stages (Quarter Finals, Semi Finals, Grand Finals) ─────────────

/** Teams on a stage's list (zenith.zls_stage_teams), newest day first, then by team number. */
export async function stageAdminData(stage: ZlsStage): Promise<{ teams: AdminTeam[]; groups: AdminGroup[]; open: boolean }> {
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
      from zenith.zls_stage_teams q join zenith.zls_teams t on t.id = q.team_id
     where q.stage = ${stage}
     order by q.qualified_on desc, t.id
  `
  const groups = await db()<{ id: number; name: string; scheduleLabel: string; capacity: number }[]>`
    select id, name, schedule_label, capacity from zenith.zls_stage_groups where stage = ${stage} order by starts_at nulls last, id
  `
  const [s] = await db()<{ open: boolean }[]>`
    select exists (select 1 from zenith.zls_stages where code = ${stage} and is_open and (closes_at is null or closes_at > now())) as open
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

export async function markStageWhatsAppSent(stage: ZlsStage, teamId: number, by: string) {
  await db()`
    update zenith.zls_stage_teams set wa_sent_at = now(), wa_sent_by = ${by.slice(0, 40)}
     where stage = ${stage} and team_id = ${teamId}
  `
}

export async function unmarkStageWhatsAppSent(stage: ZlsStage, teamId: number) {
  await db()`update zenith.zls_stage_teams set wa_sent_at = null, wa_sent_by = null where stage = ${stage} and team_id = ${teamId}`
}

/** A team that can be added to a stage. previous = it is on the previous round's list. */
export type StageCandidate = QrCandidate & { previous: boolean }

/**
 * Every registered team not yet on this stage's list. Teams from the previous round
 * come first, labelled with their group there; the rest are labelled with their
 * first-round group, so wildcards can still be added.
 */
export async function stageCandidates(stage: ZlsStage): Promise<StageCandidate[]> {
  const prev = STAGE_INFO[stage].previous
  const rows =
    prev === 'qr'
      ? await db()<{ id: number; teamName: string; prevGroup: string | null; inPrev: boolean; firstGroup: string | null; firstSchedule: string | null }[]>`
          select t.id, t.team_name, pg.name as prev_group, (q.team_id is not null) as in_prev, g.name as first_group, g.schedule_label as first_schedule
            from zenith.zls_teams t
            left join zenith.zls_qr_teams q on q.team_id = t.id
            left join zenith.zls_qr_groups pg on pg.id = q.group_id
            left join zenith.zls_groups g on g.id = t.group_id
           where not exists (select 1 from zenith.zls_stage_teams s where s.stage = ${stage} and s.team_id = t.id)
           order by (q.team_id is null), pg.starts_at nulls last, t.team_name`
      : await db()<{ id: number; teamName: string; prevGroup: string | null; inPrev: boolean; firstGroup: string | null; firstSchedule: string | null }[]>`
          select t.id, t.team_name, pg.name as prev_group, (q.team_id is not null) as in_prev, g.name as first_group, g.schedule_label as first_schedule
            from zenith.zls_teams t
            left join zenith.zls_stage_teams q on q.team_id = t.id and q.stage = ${prev}
            left join zenith.zls_stage_groups pg on pg.stage = q.stage and pg.id = q.group_id
            left join zenith.zls_groups g on g.id = t.group_id
           where not exists (select 1 from zenith.zls_stage_teams s where s.stage = ${stage} and s.team_id = t.id)
           order by (q.team_id is null), pg.starts_at nulls last, t.team_name`
  const prevName = ROUND_NAME[prev]
  return rows.map((r) => ({
    id: r.id,
    team: upper(r.teamName),
    previous: r.inPrev,
    group: r.inPrev ? (r.prevGroup ?? `${prevName}, no group`) : r.firstGroup ? `First round: ${r.firstGroup} · ${r.firstSchedule}` : null,
  }))
}

/** Adds existing teams to a stage's list. Teams keep their existing key. */
export async function qualifyStageTeams(stage: ZlsStage, ids: number[]) {
  if (ids.length === 0) return 0
  const rows = await db()`
    insert into zenith.zls_stage_teams (stage, team_id)
    select ${stage}, id from zenith.zls_teams where id = any(${ids}::int[])
    on conflict do nothing
    returning team_id
  `
  return rows.length
}

/** Takes a team off a stage's list, only while it has not chosen a group (the database blocks the rest). */
export async function unqualifyStageTeam(stage: ZlsStage, id: number) {
  const rows = await db()`delete from zenith.zls_stage_teams where stage = ${stage} and team_id = ${id} and group_id is null returning team_id`
  return rows.length > 0
}

/** Creates a brand-new team straight into a stage with a fresh random key. */
export async function createStageTeam(stage: ZlsStage, name: string, phone: string | null, email: string | null) {
  return createTeamInto({ stage }, name, phone, email)
}

// ─── all teams ───────────────────────────────────────────────────────────────

export type DirectoryTeam = {
  id: number
  team: string
  phone: string | null
  wa: string | null
  email: string | null
  key: string | null
  /** 'registration' = signed up through the form; 'admin' = created by staff (bought slot, replacement). */
  source: 'registration' | 'admin'
  /** Knockout stages the team is on the list for, with its group there if it picked one. */
  stages: { stage: ZlsStage; group: string | null }[]
}

/** Every team with a key — registered and staff-created — for the admin's all-teams tab. */
export async function allTeams(): Promise<DirectoryTeam[]> {
  const rows = await db()<
    { id: number; teamName: string; phone: string | null; email: string | null; keyEnc: string | null; source: string; stages: { stage: ZlsStage; group: string | null }[] | null }[]
  >`
    select t.id, t.team_name, t.phone, t.email, t.key_enc, t.source,
           (select json_agg(json_build_object('stage', s.stage, 'group', g.name) order by st.sort)
              from zenith.zls_stage_teams s
              join zenith.zls_stages st on st.code = s.stage
              left join zenith.zls_stage_groups g on g.stage = s.stage and g.id = s.group_id
             where s.team_id = t.id) as stages
      from zenith.zls_teams t
     order by t.id
  `
  return rows.map((r) => ({
    id: r.id,
    team: upper(r.teamName),
    phone: r.phone,
    wa: r.phone && /^\+\d{10,15}$/.test(r.phone) ? r.phone.slice(1) : null,
    email: r.email,
    key: decryptKey(r.keyEnc),
    source: r.source === 'registration' ? 'registration' : 'admin',
    stages: (r.stages ?? []).filter((s) => s.stage in STAGE_INFO),
  }))
}

/** Sets a team's WhatsApp number and email (null clears it). */
export async function updateTeamContact(id: number, phone: string | null, email: string | null) {
  const rows = await db()`update zenith.zls_teams set phone = ${phone}, email = ${email} where id = ${id} returning id`
  return rows.length > 0
}
