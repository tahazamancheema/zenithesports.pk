'use client'

import { useActionState, useMemo, useState, useTransition } from 'react'
import {
  zlsQrCreateTeam,
  zlsQrQualify,
  zlsQrUnqualify,
  zlsStageCreateTeam,
  zlsStageQualify,
  zlsStageUnqualify,
  type ZlsCreateState,
} from '@/app/actions/zls-admin'
import { ROUND_NAME, STAGE_INFO, type ZlsStage } from '@/lib/zls-stages'
import type { QrCandidate, StageCandidate } from '@/server/services/zls-admin'
import { qrWaMessage, stageWaMessage } from './zls-admin'
import { SubmitButton } from './form'

type Mode = 'previous' | 'new' | 'remove'
type ListRound = 'qr' | ZlsStage
type Candidate = QrCandidate & { previous?: boolean }

const qualify = (round: ListRound, ids: number[]) => (round === 'qr' ? zlsQrQualify(ids) : zlsStageQualify(round, ids))
const unqualify = (round: ListRound, id: number) => (round === 'qr' ? zlsQrUnqualify(id) : zlsStageUnqualify(round, id))
const previousName = (round: ListRound) => (round === 'qr' ? 'the first round' : `the ${ROUND_NAME[STAGE_INFO[round].previous]}`)

/** Qualifiers Round only (kept for existing imports). */
export function ZlsQrManage(props: { candidates: QrCandidate[]; removable: { id: number; team: string }[] }) {
  return <ZlsRoundManage round="qr" {...props} />
}

/**
 * Qualified-team list management on /zenithlegionseries/admin?round=sf|pf:
 * add teams that already have a key (they keep it), create a brand-new team
 * with a fresh key, or take a team off the list before it has chosen a group.
 */
export function ZlsRoundManage({
  round,
  candidates,
  removable,
  capacity,
  schedule = [],
}: {
  round: ListRound
  candidates: (QrCandidate | StageCandidate)[]
  removable: { id: number; team: string }[]
  capacity?: number
  /** "Group 1 — Sun 27 Dec · 10:40 PM PKT" lines for the WhatsApp invite. */
  schedule?: string[]
}) {
  const [mode, setMode] = useState<Mode>('previous')
  const name = ROUND_NAME[round]
  const tab = (m: Mode) => `rounded-md px-3 py-1.5 text-sm ${mode === m ? 'bg-white/10 font-semibold text-fg' : 'text-fg-3 hover:text-fg'}`
  return (
    <section className="panel-raised grid gap-5 p-5 sm:p-6">
      <div>
        <h2 className="t-label">Add qualified teams</h2>
        <p className="mt-1 text-sm text-fg-2">
          Teams you add here can open the {name} page with their key and appear in the list below with a WhatsApp button.
        </p>
      </div>
      <div className="flex flex-wrap gap-1" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'previous'} className={tab('previous')} onClick={() => setMode('previous')}>
          {round === 'qr' ? 'From the first round' : 'Teams that already have a key'}
        </button>
        <button type="button" role="tab" aria-selected={mode === 'new'} className={tab('new')} onClick={() => setMode('new')}>
          Create a new team
        </button>
        <button type="button" role="tab" aria-selected={mode === 'remove'} className={tab('remove')} onClick={() => setMode('remove')}>
          Remove from list
        </button>
      </div>
      {mode === 'previous' && <FromPrevious round={round} candidates={candidates} />}
      {mode === 'new' && <CreateTeam round={round} capacity={capacity} schedule={schedule} />}
      {mode === 'remove' && <Remove round={round} removable={removable} />}
    </section>
  )
}

function FromPrevious({ round, candidates }: { round: ListRound; candidates: Candidate[] }) {
  const [q, setQ] = useState('')
  // Stages: show teams from the previous round first; every other registered team only on request.
  const hasPrevious = round !== 'qr' && candidates.some((c) => c.previous)
  const [everyone, setEveryone] = useState(false)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [msg, setMsg] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const shown = useMemo(() => {
    const s = q.trim().toUpperCase()
    return candidates.filter(
      (c) => (!hasPrevious || everyone || c.previous) && (!s || c.team.includes(s) || String(c.id) === s || (c.group ?? '').toUpperCase().includes(s)),
    )
  }, [candidates, q, hasPrevious, everyone])

  const toggle = (id: number) =>
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const add = () =>
    start(async () => {
      const r = await qualify(round, [...picked])
      if ('error' in r) setMsg(r.error)
      else {
        setMsg(`Added ${r.added} team${r.added === 1 ? '' : 's'} to the ${ROUND_NAME[round]}. Their WhatsApp buttons are in the list below.`)
        setPicked(new Set())
      }
    })

  const names = candidates.filter((c) => picked.has(c.id)).map((c) => c.team)

  return (
    <div className="grid gap-3">
      <input className="input" placeholder="Search team name, group (e.g. Group 5) or #" value={q} onChange={(e) => setQ(e.target.value)} />
      {hasPrevious && (
        <label className="flex items-center gap-2 text-xs text-fg-2">
          <input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} />
          Also show teams that are not in {previousName(round)} (every registered team keeps its key)
        </label>
      )}
      <ul className="max-h-80 overflow-y-auto rounded-md border border-line">
        {shown.length === 0 && <li className="px-3 py-3 text-sm text-fg-3">No matching teams.</li>}
        {shown.map((c) => (
          <li key={c.id} className="border-b border-line last:border-0">
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-white/[0.03]">
              <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
              <span className="font-mono text-xs text-fg-3">#{c.id}</span>
              <span className="font-semibold text-fg">{c.team}</span>
              <span className="ml-auto text-right text-xs text-fg-3">{c.group ?? 'no group yet'}</span>
            </label>
          </li>
        ))}
      </ul>
      {names.length > 0 && <p className="text-xs text-fg-2">Selected: {names.join(', ')}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary" disabled={picked.size === 0 || pending} onClick={add} aria-busy={pending}>
          {pending ? 'Adding…' : `Mark ${picked.size || ''} as qualified`}
        </button>
        {msg && (
          <p role="status" className="text-sm text-fg-2">
            {msg}
          </p>
        )}
      </div>
    </div>
  )
}

function CreateTeam({ round, capacity, schedule }: { round: ListRound; capacity?: number; schedule: string[] }) {
  const [state, action] = useActionState<ZlsCreateState, FormData>(round === 'qr' ? zlsQrCreateTeam : zlsStageCreateTeam.bind(null, round), {})
  const message = (team: string, key: string) => (round === 'qr' ? qrWaMessage(team, key) : stageWaMessage(round, team, key, capacity, schedule))
  const [copied, setCopied] = useState(false)
  const c = state.created
  return (
    <div className="grid gap-4">
      {c && (
        <div className="rounded-lg border border-[#d9b25f]/40 bg-[#d9b25f]/[0.06] p-4">
          <p className="text-sm text-fg-2">
            Created <b className="text-fg">{c.team}</b> (#{c.id}) and added it to the {ROUND_NAME[round]}.
          </p>
          <p className="mt-2 font-mono text-2xl tracking-[0.12em] text-fg">{c.key}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                void navigator.clipboard.writeText(c.key)
                setCopied(true)
              }}
            >
              {copied ? 'Copied ✓' : 'Copy key'}
            </button>
            {c.wa && (
              <a className="btn btn-primary btn-sm" href={`https://wa.me/${c.wa}?text=${encodeURIComponent(message(c.team, c.key))}`} target="_blank" rel="noopener noreferrer" onClick={(e) => { e.currentTarget.href = `https://wa.me/${c.wa}?text=${encodeURIComponent(message(c.team, c.key))}` }}>
                Send on WhatsApp
              </a>
            )}
          </div>
        </div>
      )}
      <form action={action} className="grid gap-3 sm:grid-cols-3" key={c?.id ?? 'form'} onSubmit={() => setCopied(false)}>
        <label className="grid gap-1 text-sm">
          <span className="text-fg-2">Team name</span>
          <input name="name" className="input" required minLength={2} maxLength={120} defaultValue={state.values?.name} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-fg-2">WhatsApp number</span>
          <input name="phone" className="input" inputMode="tel" placeholder="0300 1234567" defaultValue={state.values?.phone} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-fg-2">Email (optional)</span>
          <input name="email" type="email" className="input" defaultValue={state.values?.email} />
        </label>
        {state.error && (
          <p role="alert" className="text-sm text-bad sm:col-span-3">
            {state.error}
          </p>
        )}
        <div className="sm:col-span-3">
          <SubmitButton pendingLabel="Creating…">Create team & generate key</SubmitButton>
        </div>
      </form>
      <p className="text-xs text-fg-3">
        The key is random and unique. It works on the {ROUND_NAME[round]} page, and on later rounds once you add the team there.
      </p>
    </div>
  )
}

function Remove({ round, removable }: { round: ListRound; removable: { id: number; team: string }[] }) {
  const [id, setId] = useState(0)
  const [msg, setMsg] = useState<string | null>(null)
  const [pending, start] = useTransition()
  if (removable.length === 0) return <p className="text-sm text-fg-3">No team can be removed: every team on the list has already chosen a group.</p>
  return (
    <div className="flex flex-wrap items-center gap-3">
      <select className="input w-auto" value={id} onChange={(e) => setId(Number(e.target.value))} aria-label="Team to remove">
        <option value={0}>Choose a team…</option>
        {removable.map((t) => (
          <option key={t.id} value={t.id}>
            {t.team} (#{t.id})
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn btn-ghost"
        disabled={!id || pending}
        onClick={() =>
          start(async () => {
            const r = await unqualify(round, id)
            setMsg(r.ok ? `Removed. That key no longer opens the ${ROUND_NAME[round]}.` : (r.error ?? 'Could not remove that team.'))
            setId(0)
          })
        }
      >
        {pending ? 'Removing…' : `Remove from ${ROUND_NAME[round]}`}
      </button>
      {msg && <p className="text-sm text-fg-2">{msg}</p>}
      <p className="w-full text-xs text-fg-3">Only teams that have not chosen a group yet can be removed.</p>
    </div>
  )
}
