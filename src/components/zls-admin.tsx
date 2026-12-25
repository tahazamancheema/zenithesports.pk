'use client'

import { useActionState, useMemo, useState } from 'react'
import {
  zlsAdminLogin,
  zlsAdminLogout,
  zlsMarkSent,
  zlsMoveTeam,
  zlsQrMarkSent,
  zlsQrUnmarkSent,
  zlsStageMarkSent,
  zlsStageUnmarkSent,
  zlsUnmarkSent,
  type ZlsLoginState,
} from '@/app/actions/zls-admin'
import { ROUND_NAME, STAGE_INFO, type ZlsRound, type ZlsStage } from '@/lib/zls-stages'
import type { AdminGroup, AdminTeam } from '@/server/services/zls-admin'
import { SubmitButton } from './form'

const PORTAL = 'https://www.zenithesports.pk/zenithlegionseries'
const QR_PORTAL = 'https://www.zenithesports.pk/zenithlegionseries'
const ADMINS = ['Admin 1', 'Admin 2', 'Admin 3', 'Admin 4', 'Admin 5']

export type { ZlsRound }

/** 24 hours from the moment the admin opens the message, in Pakistan time: "Sat 26 Dec, 3:10 PM PKT". */
function deadline24h() {
  const d = new Date(Date.now() + 24 * 3600 * 1000)
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]))
  return `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute} ${String(p.dayPeriod).toUpperCase()} PKT`
}

/** Semi-Finals / Pre-Finals invite: same key as before, the round's schedule, the steps and the rules. */
export function stageWaMessage(stage: ZlsStage, team: string, key: string, capacity?: number, schedule: string[] = []) {
  const s = STAGE_INFO[stage]
  return [
    `*Zenith Legion Series — ${s.name}* 🏆`,
    '',
    `Congratulations *${team}*, you have qualified for the ${s.name}!`,
    `Your team key (same as before): *${key}*`,
    '',
    `Pick your ${s.name} group here:`,
    `https://www.zenithesports.pk${s.path}`,
    ...(schedule.length ? ['', `*${s.name} schedule:*`, ...schedule.map((l) => `• ${l}`)] : []),
    '',
    '*How it works:*',
    '1. Open the link and enter your team key',
    '2. Look at the groups — check the date and time, the free slots and the teams already in each',
    '3. Pick one, confirm, then join your group’s WhatsApp',
    '',
    `⏰ *Deadline: ${deadline24h()}* — choose your group within 24 hours of this message.`,
    `🏁 *First come, first serve.*${capacity ? ` Each group has only ${capacity} slots — when a group is full it closes, so pick early.` : ' When a group is full it closes, so pick early.'}`,
    '⚠️ Your choice is FINAL — it cannot be changed later.',
    '🔒 Don’t share your key. Anyone who has it can choose a group for your team.',
    '',
    '— Zenith Esports',
  ].join('\n')
}

/** Qualifiers Round invite: same key as the first round, qualified teams only. */
export function qrWaMessage(team: string, key: string) {
  return [
    '*Zenith Legion Series — Qualifiers Round* 🏆',
    '',
    `Congratulations *${team}*, you have qualified!`,
    `Your team key (same as before): *${key}*`,
    '',
    'Choose your Qualifiers Round group here:',
    QR_PORTAL,
    '',
    '*How it works:*',
    '1. Open the link and enter your team key',
    '2. Look at the groups — each plays on its own date at 10:40 PM, and you can see which teams are already in each',
    '3. Pick one, confirm, then join your group’s WhatsApp',
    '',
    '⚠️ Your choice is FINAL — it cannot be changed later.',
    '⏳ Each group has only 14 slots. When a group is full it closes.',
    '🔒 Don’t share your key. Anyone who has it can choose a group for your team.',
    '',
    '— Zenith Esports',
  ].join('\n')
}

export function waMessage(team: string, key: string) {
  return [
    '*Zenith Legion Series — Group Selection*',
    '',
    `Team: *${team}*`,
    `Your team key: *${key}*`,
    '',
    'Choose your group here:',
    PORTAL,
    '',
    '*How it works:*',
    '1. Open the link and enter your team key',
    '2. Look at the groups — each has its own date & time, and you can see which teams are already in each',
    '3. Pick one, confirm, then join your group’s WhatsApp',
    '',
    '⚠️ Your choice is FINAL — it cannot be changed later.',
    '⏳ Each group has only 18 slots. When a group is full it closes.',
    '🔒 Don’t share your key. Anyone who has it can choose a group for your team.',
    '',
    '— Zenith Esports',
  ].join('\n')
}

export function ZlsAdminLogin() {
  const [state, action] = useActionState<ZlsLoginState, FormData>(zlsAdminLogin, {})
  return (
    <form action={action} className="panel-raised grid gap-5 p-8">
      <div>
        <p className="t-label">Zenith Legion Series</p>
        <h1 className="t-display mt-3 text-xl">Legion Series admin</h1>
        <p className="mt-2 text-sm text-fg-2">Enter the ZenithHisaab password.</p>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-bad">
          {state.error}
        </p>
      )}
      <input name="password" type="password" className="input" autoComplete="current-password" placeholder="Password" required autoFocus />
      <SubmitButton pendingLabel="Checking…">Open →</SubmitButton>
    </form>
  )
}

type Filter = 'todo' | 'sent' | 'nogroup' | 'all'

export function ZlsAdminBoard({
  teams,
  groups,
  open,
  keysReady,
  round = 'first',
}: {
  teams: AdminTeam[]
  groups: AdminGroup[]
  open: boolean
  keysReady: boolean
  round?: ZlsRound
}) {
  const qr = round === 'qr'
  const stage = round !== 'first' && round !== 'qr' ? round : null
  const capacity = groups[0]?.capacity
  const schedule = groups.map((g) => `${g.name} — ${g.schedule}`)
  const message = stage ? (team: string, key: string) => stageWaMessage(stage, team, key, capacity, schedule) : qr ? qrWaMessage : waMessage
  const mark = stage ? (id: number, by: string) => zlsStageMarkSent(stage, id, by) : qr ? zlsQrMarkSent : zlsMarkSent
  const unmark = stage ? (id: number) => zlsStageUnmarkSent(stage, id) : qr ? zlsQrUnmarkSent : zlsUnmarkSent
  const later = round !== 'first'
  const [admin, setAdmin] = useState(0) // 0 = everyone's list, 1..5 = that admin's share
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  // Clicks made on this page: a name = marked sent, null = undone. Rows touched here never jump out of the list.
  const [sent, setSent] = useState<Record<number, string | null>>({})
  const [copied, setCopied] = useState<number | null>(null)

  const per = Math.ceil(teams.length / ADMINS.length)
  const groupName = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups])
  const isSent = (t: AdminTeam) => (t.id in sent ? sent[t.id] !== null : Boolean(t.waSentAt))
  const sentBy = (t: AdminTeam) => (t.id in sent ? sent[t.id] : t.waSentBy)

  const shown = teams.filter((t, i) => {
    if (admin && Math.floor(i / per) + 1 !== admin) return false
    const touched = t.id in sent
    if (filter === 'todo' && !touched && isSent(t)) return false
    if (filter === 'sent' && !touched && !isSent(t)) return false
    if (filter === 'nogroup' && t.groupId !== null) return false
    const needle = q.trim().toLowerCase()
    return !needle || t.team.toLowerCase().includes(needle) || (t.phone ?? '').includes(needle) || String(t.id) === needle
  })

  const totalSent = teams.filter(isSent).length
  const chosen = teams.filter((t) => t.groupId !== null).length

  function open_(t: AdminTeam) {
    const by = admin ? ADMINS[admin - 1] : 'admin'
    setSent((s) => ({ ...s, [t.id]: by }))
    void mark(t.id, by)
  }

  function undo(t: AdminTeam) {
    setSent((s) => ({ ...s, [t.id]: null }))
    void unmark(t.id)
  }

  async function copyGroup(g: AdminGroup) {
    const text = [`${g.name} — ${g.schedule} (${g.teams.length}/${g.capacity})`, ...g.teams.map((t) => `${t.slot}. ${t.team}${t.phone ? ` — ${t.phone}` : ''}`)].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(g.id)
      setTimeout(() => setCopied(null), 1500)
    } catch {
      window.prompt('Copy the slot list:', text)
    }
  }

  return (
    <div className="grid gap-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="t-label">Zenith Legion Series{later ? ` · ${ROUND_NAME[round]}` : ''}</p>
          <h1 className="t-display mt-2 text-2xl">{stage ? `Teams qualified for the ${STAGE_INFO[stage].name}` : later ? 'Qualified teams & slot lists' : 'Send keys & slot lists'}</h1>
          <p className="mt-2 text-sm text-fg-2">
            {teams.length} {later ? 'qualified ' : ''}teams · WhatsApp opened for {totalSent} · {chosen} have chosen a group · selection is{' '}
            <strong className={open ? 'text-[#25D366]' : 'text-bad'}>{open ? 'OPEN' : 'CLOSED'}</strong>
          </p>
        </div>
        <form action={zlsAdminLogout}>
          <button className="btn btn-ghost btn-sm">Sign out</button>
        </form>
      </header>

      {!keysReady && (
        <p role="alert" className="rounded border border-bad/50 px-4 py-3 text-sm text-bad">
          Keys cannot be shown: ZLS_KEY_SECRET is not set on this deployment.
        </p>
      )}

      {/* ── Groups & slot lists ─────────────────────────────────────────── */}
      <section>
        <h2 className="t-label mb-4">Groups</h2>
        {groups.length === 0 ? (
          <p className="text-sm text-fg-3">No groups set up yet. Groups and their WhatsApp links are loaded in the Supabase SQL editor (see RUNBOOK).</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {groups.map((g) => {
              const full = g.teams.length >= g.capacity
              return (
                <details key={g.id} className={`panel p-4 ${full ? 'border-[#d9b25f]' : ''}`} open={full}>
                  <summary className="cursor-pointer list-none">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{g.name}</span>
                      <span className={`font-mono text-xs ${full ? 'text-[#d9b25f]' : 'text-fg-3'}`}>
                        {g.teams.length}/{g.capacity}
                        {full ? ' · FULL' : ''}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs text-fg-3">{g.schedule}</span>
                  </summary>
                  <ol className="mt-3 grid gap-1 text-xs text-fg-2">
                    {g.teams.map((t) => (
                      <li key={t.id}>
                        {t.slot}. {t.team} <span className="text-fg-3">{t.phone ?? ''}</span>
                      </li>
                    ))}
                  </ol>
                  {g.teams.length > 0 && (
                    <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={() => copyGroup(g)}>
                      {copied === g.id ? 'Copied ✓' : 'Copy slot list'}
                    </button>
                  )}
                </details>
              )
            })}
          </div>
        )}
      </section>

      {/* ── WhatsApp send list ──────────────────────────────────────────── */}
      <section className="grid gap-4">
        <h2 className="t-label">{stage ? `Qualified for the ${STAGE_INFO[stage].name} — send each team its WhatsApp invite` : 'WhatsApp send list'}</h2>
        <div className="flex flex-wrap items-center gap-3">
          <select className="input w-auto" value={admin} onChange={(e) => setAdmin(Number(e.target.value))} aria-label="Whose list">
            <option value={0}>Everyone</option>
            {ADMINS.map((a, i) => (
              <option key={a} value={i + 1}>
                {a} (#{i * per + 1}–{Math.min((i + 1) * per, teams.length)})
              </option>
            ))}
          </select>
          <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Filter">
            <option value="todo">Not sent yet</option>
            <option value="sent">Sent</option>
            <option value="nogroup">No group chosen</option>
            <option value="all">All</option>
          </select>
          <input className="input w-56" placeholder="Search team, number or #" value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="text-sm text-fg-3">{shown.length} shown</span>
        </div>

        <div className="overflow-x-auto rounded border border-line">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/[0.03] text-xs uppercase tracking-wider text-fg-3">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Team</th>
                <th className="px-3 py-2">WhatsApp</th>
                <th className="px-3 py-2">Key</th>
                <th className="px-3 py-2">Group</th>
                <th className="px-3 py-2">Send</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => {
                const done = isSent(t)
                const href = t.wa && t.key ? `https://wa.me/${t.wa}?text=${encodeURIComponent(message(t.team, t.key))}` : null
                return (
                  <tr key={t.id} className="border-t border-line">
                    <td className="px-3 py-2 font-mono text-fg-3">{t.id}</td>
                    <td className="px-3 py-2">
                      {t.team}
                      {t.qualifiedOn && <span className="block font-mono text-[10px] text-fg-3">qualified {t.qualifiedOn}</span>}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{t.phone ?? '—'}</td>
                    <td className="px-3 py-2 font-mono text-xs">{t.key ?? '—'}</td>
                    <td className="px-3 py-2 text-xs">
                      <GroupPicker team={t} groups={groups} round={round} label={t.groupId ? groupName.get(t.groupId) : undefined} />
                    </td>
                    <td className="px-3 py-2">
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => {
                            // Rebuild the text on click so the 24-hour deadline counts from the moment it is sent.
                            e.currentTarget.href = `https://wa.me/${t.wa}?text=${encodeURIComponent(message(t.team, t.key!))}`
                            open_(t)
                          }}
                          className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${done ? 'border border-[#25D366]/50 text-[#25D366]' : 'bg-[#25D366] text-black'}`}
                        >
                          {done ? `Sent ✓ ${sentBy(t) ?? ''} · open again` : 'Open WhatsApp →'}
                        </a>
                      ) : null}
                      {href && done && (
                        <button type="button" onClick={() => undo(t)} className="ml-2 text-xs text-fg-3 underline hover:text-fg">
                          Undo
                        </button>
                      )}
                      {href ? null : (
                        <span className="text-xs text-bad">{t.key ? 'No usable number — email only' : 'Key missing'}</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-fg-3">
          Tip: choose your name in the first box so your share of the list shows and “Sent” records who sent it. Clicked by mistake? Press Undo. Send one about every 5–10 seconds, not in bursts.
        </p>
      </section>
    </div>
  )
}

/** Shows a team's group; an admin can change it (or take the team out of its group). */
function GroupPicker({ team, groups, round, label }: { team: AdminTeam; groups: AdminGroup[]; round: ZlsRound; label?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const change = async (value: string) => {
    const groupId = value === '' ? null : Number(value)
    if (groupId === team.groupId) return
    const target = groupId === null ? 'no group (the team can choose again)' : (groups.find((g) => g.id === groupId)?.name ?? `group ${groupId}`)
    if (!window.confirm(`Move ${team.team} to ${target}?`)) return
    setBusy(true)
    setError(null)
    const r = await zlsMoveTeam(round, team.id, groupId)
    setBusy(false)
    if (!r.ok) setError(r.error ?? 'Could not move the team.')
  }
  return (
    <div className="grid gap-1">
      <select
        className="input h-8 w-auto min-w-40 py-0 text-xs"
        value={team.groupId ?? ''}
        disabled={busy}
        onChange={(e) => void change(e.target.value)}
        aria-label={`Group for ${team.team}`}
        title={label ?? 'No group yet'}
      >
        <option value="">— no group —</option>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name} ({g.teams.length}/{g.capacity})
          </option>
        ))}
      </select>
      {error && <span className="text-bad">{error}</span>}
    </div>
  )
}
