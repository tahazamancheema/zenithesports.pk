'use client'

import { useActionState, useMemo, useState, useTransition } from 'react'
import { zlsStageQualify, zlsUpdateTeamContact, type ZlsContactState } from '@/app/actions/zls-admin'
import { STAGE_INFO, ZLS_STAGES, type ZlsStage } from '@/lib/zls-stages'
import type { DirectoryTeam } from '@/server/services/zls-admin'
import { SubmitButton } from './form'

type Filter = 'all' | 'registration' | 'admin' | 'sf' | 'pf' | 'not-qualified' | 'no-phone'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All teams' },
  { id: 'registration', label: 'Registered' },
  { id: 'admin', label: 'Added by admins' },
  { id: 'sf', label: 'Qualified: Semi-Finals' },
  { id: 'pf', label: 'Qualified: Pre-Finals' },
  { id: 'not-qualified', label: 'Not qualified yet' },
  { id: 'no-phone', label: 'No WhatsApp number' },
]

/**
 * Every team that has a key — registered through the form or created by staff —
 * with its contact, key and the rounds it is qualified for. Staff can fix a
 * missing number and add a team to a round from here.
 */
export function ZlsTeamDirectory({ teams }: { teams: DirectoryTeam[] }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [copied, setCopied] = useState<number | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const count = (f: Filter) => teams.filter((t) => matches(t, f)).length
  const shown = useMemo(() => {
    const s = q.trim().toUpperCase()
    return teams.filter(
      (t) =>
        matches(t, filter) &&
        (!s || t.team.includes(s) || String(t.id) === s.replace('#', '') || (t.phone ?? '').replace(/\D/g, '').includes(s.replace(/\D/g, '') || '¤')),
    )
  }, [teams, filter, q])

  const qualify = (stage: ZlsStage, t: DirectoryTeam) =>
    start(async () => {
      const r = await zlsStageQualify(stage, [t.id])
      setMsg('error' in r ? r.error : `${t.team} added to the ${STAGE_INFO[stage].name} list. Send its invite from the ${STAGE_INFO[stage].name} tab.`)
    })

  return (
    <section className="grid gap-5">
      <div>
        <p className="t-label text-[#d9b25f]">All teams</p>
        <h1 className="t-display mt-2 text-2xl">Every team with a key</h1>
        <p className="mt-1 max-w-3xl text-sm text-fg-2">
          {count('registration')} registered through the form and {count('admin')} added by admins (bought slots, replacements). Every team keeps its key
          for the whole tournament. To add a team that bought a slot, use “Create a new team” on the Semi-Finals or Pre-Finals tab.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-3 py-1.5 text-xs ${filter === f.id ? 'bg-white/15 font-semibold text-fg' : 'border border-line text-fg-2 hover:text-fg'}`}
          >
            {f.label} <span className="text-fg-3">{count(f.id)}</span>
          </button>
        ))}
      </div>
      <input className="input" placeholder="Search team name, # or phone number" value={q} onChange={(e) => setQ(e.target.value)} />
      {msg && (
        <p className="text-sm text-fg-2" role="status">
          {msg}
        </p>
      )}

      <div className="overflow-x-auto rounded-md border border-line">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-fg-3">
            <tr>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Team</th>
              <th className="px-3 py-2">WhatsApp / email</th>
              <th className="px-3 py-2">Key</th>
              <th className="px-3 py-2">Qualified for</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-fg-3">
                  No matching teams.
                </td>
              </tr>
            )}
            {shown.map((t) => (
              <tr key={t.id} className="border-t border-line align-top">
                <td className="px-3 py-2 font-mono text-fg-3">{t.id}</td>
                <td className="px-3 py-2">
                  <span className="font-semibold text-fg">{t.team}</span>
                  <span className={`mt-1 block w-fit rounded px-1.5 py-0.5 text-[10px] ${t.source === 'admin' ? 'bg-[#d9b25f]/15 text-[#d9b25f]' : 'bg-white/5 text-fg-3'}`}>
                    {t.source === 'admin' ? 'Added by admin' : 'Registered'}
                  </span>
                </td>
                <td className="px-3 py-2">
                  {editing === t.id ? (
                    <ContactForm team={t} onDone={() => setEditing(null)} />
                  ) : (
                    <div className="grid gap-1">
                      {t.wa ? (
                        <a className="font-mono text-xs text-[#25D366] hover:underline" href={`https://wa.me/${t.wa}`} target="_blank" rel="noopener noreferrer">
                          {t.phone}
                        </a>
                      ) : (
                        <span className="text-xs font-semibold text-[#ff8a8a]">{t.phone ? `${t.phone} (not usable)` : 'No number'}</span>
                      )}
                      {t.email && <span className="text-xs text-fg-3">{t.email}</span>}
                      <button type="button" className="w-fit text-xs text-fg-2 underline hover:text-fg" onClick={() => setEditing(t.id)}>
                        {t.phone ? 'Edit' : 'Add number'}
                      </button>
                    </div>
                  )}
                </td>
                <td className="px-3 py-2">
                  {t.key ? (
                    <button
                      type="button"
                      className="font-mono text-xs text-fg hover:underline"
                      title="Copy key"
                      onClick={() => {
                        void navigator.clipboard.writeText(t.key!)
                        setCopied(t.id)
                      }}
                    >
                      {t.key} {copied === t.id ? '✓' : ''}
                    </button>
                  ) : (
                    <span className="text-xs text-fg-3">unavailable</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1.5">
                    {ZLS_STAGES.map((stage) => {
                      const on = t.stages.find((s) => s.stage === stage)
                      return on ? (
                        <span key={stage} className="rounded-full bg-[#3aa0ff]/15 px-2 py-0.5 text-xs text-[#8cc8ff]">
                          {STAGE_INFO[stage].name}
                          {on.group ? ` · ${on.group}` : ' · no group yet'}
                        </span>
                      ) : (
                        <button
                          key={stage}
                          type="button"
                          disabled={pending}
                          onClick={() => qualify(stage, t)}
                          className="rounded-full border border-dashed border-line px-2 py-0.5 text-xs text-fg-3 hover:text-fg"
                        >
                          + {STAGE_INFO[stage].name}
                        </button>
                      )
                    })}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function matches(t: DirectoryTeam, f: Filter) {
  switch (f) {
    case 'all':
      return true
    case 'registration':
    case 'admin':
      return t.source === f
    case 'sf':
    case 'pf':
      return t.stages.some((s) => s.stage === f)
    case 'not-qualified':
      return t.stages.length === 0
    case 'no-phone':
      return !t.wa
  }
}

function ContactForm({ team, onDone }: { team: DirectoryTeam; onDone: () => void }) {
  const [state, action] = useActionState(async (prev: ZlsContactState, fd: FormData) => {
    const r = await zlsUpdateTeamContact(prev, fd)
    if (r.ok) onDone()
    return r
  }, {})
  return (
    <form action={action} className="grid min-w-56 gap-2">
      <input type="hidden" name="id" value={team.id} />
      <input className="input" name="phone" defaultValue={team.phone ?? ''} placeholder="WhatsApp, e.g. 0300 1234567" aria-label="WhatsApp number" />
      <input className="input" name="email" defaultValue={team.email ?? ''} placeholder="Email (optional)" aria-label="Email" />
      {state.error && <p className="text-xs text-[#ff8a8a]">{state.error}</p>}
      <div className="flex gap-2">
        <SubmitButton className="btn btn-primary btn-sm">Save</SubmitButton>
        <button type="button" className="btn btn-sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  )
}
