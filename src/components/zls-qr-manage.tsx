'use client'

import { useActionState, useMemo, useState, useTransition } from 'react'
import { zlsQrCreateTeam, zlsQrQualify, zlsQrUnqualify, type ZlsCreateState } from '@/app/actions/zls-admin'
import type { QrCandidate } from '@/server/services/zls-admin'
import { qrWaMessage } from './zls-admin'
import { SubmitButton } from './form'

type Mode = 'previous' | 'new' | 'remove'

/**
 * Qualifiers Round list management on /admin/zls-links?round=qr:
 * mark first-round teams as qualified, create a brand-new team with a fresh
 * key, or take a team off the list before it has chosen a group.
 */
export function ZlsQrManage({ candidates, removable }: { candidates: QrCandidate[]; removable: { id: number; team: string }[] }) {
  const [mode, setMode] = useState<Mode>('previous')
  const tab = (m: Mode) => `rounded-md px-3 py-1.5 text-sm ${mode === m ? 'bg-white/10 font-semibold text-fg' : 'text-fg-3 hover:text-fg'}`
  return (
    <section className="panel-raised grid gap-5 p-5 sm:p-6">
      <div>
        <h2 className="t-label">Add qualified teams</h2>
        <p className="mt-1 text-sm text-fg-2">
          Teams you add here can open the Qualifiers Round page with their key and appear in the list below with a WhatsApp button.
        </p>
      </div>
      <div className="flex flex-wrap gap-1" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'previous'} className={tab('previous')} onClick={() => setMode('previous')}>
          From the first round
        </button>
        <button type="button" role="tab" aria-selected={mode === 'new'} className={tab('new')} onClick={() => setMode('new')}>
          Create a new team
        </button>
        <button type="button" role="tab" aria-selected={mode === 'remove'} className={tab('remove')} onClick={() => setMode('remove')}>
          Remove from list
        </button>
      </div>
      {mode === 'previous' && <FromPrevious candidates={candidates} />}
      {mode === 'new' && <CreateTeam />}
      {mode === 'remove' && <Remove removable={removable} />}
    </section>
  )
}

function FromPrevious({ candidates }: { candidates: QrCandidate[] }) {
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [msg, setMsg] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const shown = useMemo(() => {
    const s = q.trim().toUpperCase()
    return candidates.filter((c) => !s || c.team.includes(s) || String(c.id) === s || (c.group ?? '').toUpperCase().includes(s))
  }, [candidates, q])

  const toggle = (id: number) =>
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const add = () =>
    start(async () => {
      const r = await zlsQrQualify([...picked])
      if ('error' in r) setMsg(r.error)
      else {
        setMsg(`Added ${r.added} team${r.added === 1 ? '' : 's'} to the Qualifiers Round. Their WhatsApp buttons are in the list below.`)
        setPicked(new Set())
      }
    })

  const names = candidates.filter((c) => picked.has(c.id)).map((c) => c.team)

  return (
    <div className="grid gap-3">
      <input className="input" placeholder="Search team name, group (e.g. Group 5) or #" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="max-h-80 overflow-y-auto rounded-md border border-line">
        {shown.length === 0 && <li className="px-3 py-3 text-sm text-fg-3">No matching teams.</li>}
        {shown.map((c) => (
          <li key={c.id} className="border-b border-line last:border-0">
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-white/[0.03]">
              <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
              <span className="font-mono text-xs text-fg-3">#{c.id}</span>
              <span className="font-semibold text-fg">{c.team}</span>
              <span className="ml-auto text-right text-xs text-fg-3">{c.group ?? 'no first-round group'}</span>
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

function CreateTeam() {
  const [state, action] = useActionState<ZlsCreateState, FormData>(zlsQrCreateTeam, {})
  const [copied, setCopied] = useState(false)
  const c = state.created
  return (
    <div className="grid gap-4">
      {c && (
        <div className="rounded-lg border border-[#d9b25f]/40 bg-[#d9b25f]/[0.06] p-4">
          <p className="text-sm text-fg-2">
            Created <b className="text-fg">{c.team}</b> (#{c.id}) and added it to the Qualifiers Round.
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
              <a className="btn btn-primary btn-sm" href={`https://wa.me/${c.wa}?text=${encodeURIComponent(qrWaMessage(c.team, c.key))}`} target="_blank" rel="noopener noreferrer">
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
      <p className="text-xs text-fg-3">The key is random and unique. It works only on the Qualifiers Round page.</p>
    </div>
  )
}

function Remove({ removable }: { removable: { id: number; team: string }[] }) {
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
            const r = await zlsQrUnqualify(id)
            setMsg(r.ok ? 'Removed. That key no longer opens the Qualifiers Round.' : (r.error ?? 'Could not remove that team.'))
            setId(0)
          })
        }
      >
        {pending ? 'Removing…' : 'Remove from Qualifiers Round'}
      </button>
      {msg && <p className="text-sm text-fg-2">{msg}</p>}
      <p className="w-full text-xs text-fg-3">Only teams that have not chosen a group yet can be removed.</p>
    </div>
  )
}
