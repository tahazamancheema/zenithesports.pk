'use client'

import { useActionState, useEffect, useState } from 'react'
import { zlsAction, zlsGfAction, zlsQfAction, zlsQrAction, zlsSfAction } from '@/app/actions/zls'
import { ZLS_START, type ZlsState } from '@/lib/zls-state'
import type { ZlsRound } from '@/lib/zls-stages'
import { FormGuard, SubmitButton } from './form'

const GOLD = '#d9b25f'

const ACTIONS = { first: zlsAction, qr: zlsQrAction, qf: zlsQfAction, sf: zlsSfAction, gf: zlsGfAction }

/**
 * round: 'first' = /zenithlegionseries, 'qr' = /zenithlegionseries/qualifiersround,
 * 'qf' / 'sf' / 'gf' = Quarter Finals, Semi Finals, Grand Finals (qualified teams only).
 */
export function ZlsPortal({ token, round = 'first' }: { token: string; round?: ZlsRound }) {
  const [state, action] = useActionState(ACTIONS[round], ZLS_START)
  if (state.step === 'done') return <Done state={state} />
  if (state.step === 'pick') return <Pick key={state.groups.map((g) => g.left).join('.')} state={state} action={action} token={token} />
  return <KeyStep state={state} action={action} token={token} single={round === 'gf'} />
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`relative rounded-2xl border border-[rgba(217,178,95,0.28)] bg-[linear-gradient(180deg,rgba(20,18,14,0.92),rgba(8,9,12,0.92))] p-6 shadow-[0_30px_80px_-30px_rgba(217,178,95,0.25)] sm:p-8 ${className}`}
    >
      <span aria-hidden className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[#d9b25f] to-transparent opacity-70" />
      {children}
    </div>
  )
}

function Alert({ message }: { message?: string }) {
  if (!message) return null
  return (
    <div role="alert" className="flex gap-3 rounded-lg border border-[color-mix(in_oklab,var(--color-bad)_45%,transparent)] bg-[color-mix(in_oklab,var(--color-bad)_9%,transparent)] px-4 py-3 text-sm text-fg">
      <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rotate-45 bg-bad" />
      <span>{message}</span>
    </div>
  )
}

function Slots({ used, capacity }: { used: number; capacity: number }) {
  const pct = Math.min(100, Math.round((used / capacity) * 100))
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]" aria-hidden>
      <div className="h-full rounded-full bg-gradient-to-r from-[#a8823a] to-[#f3dc9b]" style={{ width: `${pct}%` }} />
    </div>
  )
}

/** "Thu 10 Dec · 8:20 PM PKT" → a highlighted date | time block. */
function Schedule({ label, big = false }: { label: string; big?: boolean }) {
  const [date, time] = label.split(' · ')
  const text = big ? 'text-[clamp(1.25rem,3.5vw,1.75rem)]' : 'text-lg'
  return (
    <span className="flex items-stretch overflow-hidden rounded-xl border border-[rgba(217,178,95,0.55)] bg-[linear-gradient(135deg,rgba(217,178,95,0.20),rgba(217,178,95,0.06))] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
      <span className="flex flex-1 flex-col px-3 py-2.5">
        <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#d9b25f]">Date</span>
        <span className={`font-display uppercase leading-tight tracking-wide text-fg ${text}`}>{date}</span>
      </span>
      {time && (
        <>
          <span aria-hidden className="w-px bg-[rgba(217,178,95,0.45)]" />
          <span className="flex flex-1 flex-col px-3 py-2.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#d9b25f]">Time</span>
            <span className={`font-display uppercase leading-tight tracking-wide text-[#f3dc9b] ${text}`}>{time}</span>
          </span>
        </>
      )}
    </span>
  )
}

function KeyStep({ state, action, token, single = false }: { state: Extract<ZlsState, { step: 'key' }>; action: (fd: FormData) => void; token: string; single?: boolean }) {
  return (
    <Card className="mx-auto max-w-xl">
      <form action={action} className="relative grid gap-6" noValidate>
        <FormGuard token={token} />
        <input type="hidden" name="intent" value="lookup" />
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#d9b25f]">{single ? 'One step' : 'Step 1 of 2'}</p>
          <h2 className="mt-3 font-display text-xl uppercase tracking-wide">Enter your team key</h2>
          <p className="mt-3 text-sm text-fg-2">
            Only the team captain should use it. It looks like <span className="font-mono text-fg">ZLS-AB2C-3DEF</span>.
          </p>
        </div>
        <Alert message={state.error} />
        <div>
          <label htmlFor="zls-key" className="sr-only">
            Team key
          </label>
          <input
            id="zls-key"
            name="key"
            className="w-full rounded-xl border border-white/15 bg-black/40 px-5 py-4 text-center font-mono text-xl tracking-[0.18em] text-fg uppercase outline-none transition focus:border-[#d9b25f] focus:shadow-[0_0_0_4px_rgba(217,178,95,0.15)]"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            placeholder="ZLS-XXXX-XXXX"
            defaultValue={state.key}
            required
          />
        </div>
        <SubmitButton pendingLabel="Checking…" className="btn btn-primary w-full justify-center">
          Continue →
        </SubmitButton>
      </form>
    </Card>
  )
}

function Pick({ state, action, token }: { state: Extract<ZlsState, { step: 'pick' }>; action: (fd: FormData) => void; token: string }) {
  const [selected, setSelected] = useState<number | null>(null)
  const [agree, setAgree] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const group = state.groups.find((g) => g.id === selected) ?? null

  return (
    <form action={action} className="grid gap-8" noValidate>
      <FormGuard token={token} />
      <input type="hidden" name="intent" value="choose" />
      <input type="hidden" name="key" value={state.key} />
      <input type="hidden" name="group" value={selected ?? ''} />
      <input type="hidden" name="agree" value={agree ? 'yes' : ''} />

      <Card>
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#d9b25f]">Step 2 of 2</p>
        <h2 className="mt-3 font-display text-xl uppercase tracking-wide">
          Choose a group for <span style={{ color: GOLD }}>{state.team}</span>
        </h2>
        <ul className="mt-5 grid gap-2 text-sm text-fg-2 sm:grid-cols-2">
          <li>◆ Each group plays on its own date and time — check them carefully.</li>
          <li>◆ Every group holds {state.groups[0]?.capacity ?? 18} teams. Full groups are locked.</li>
          <li>
            ◆ <strong className="text-fg">Your choice is final</strong> — it cannot be changed, not even on request.
          </li>
          <li>◆ After confirming, you get your group’s WhatsApp link.</li>
        </ul>
      </Card>

      <Alert message={state.error} />

      <fieldset disabled={reviewing}>
        <legend className="mb-4 font-mono text-[11px] uppercase tracking-[0.3em] text-fg-3">Groups</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {state.groups.map((g) => {
            const full = g.left <= 0
            const on = selected === g.id
            const used = g.capacity - g.left
            return (
              <div
                key={g.id}
                className={`relative flex flex-col gap-3 rounded-2xl border p-5 transition ${
                  full
                    ? 'border-white/5 bg-white/[0.015] opacity-55'
                    : on
                      ? 'border-[#d9b25f] bg-[rgba(217,178,95,0.08)] shadow-[0_0_0_1px_#d9b25f,0_20px_60px_-25px_rgba(217,178,95,0.6)]'
                      : 'border-white/10 bg-white/[0.025] hover:border-[rgba(217,178,95,0.55)]'
                }`}
              >
                <label className={`flex flex-col gap-2 ${full ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                  <input type="radio" name="group-pick" value={g.id} className="sr-only" disabled={full} checked={on} onChange={() => setSelected(g.id)} />
                  <span className="flex items-center justify-between gap-3">
                    <span className="font-display text-base uppercase tracking-wide">{g.name}</span>
                    {full ? (
                      <span className="rounded-full border border-white/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-fg-3">Full</span>
                    ) : on ? (
                      <span className="rounded-full bg-[#d9b25f] px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-black">Selected</span>
                    ) : null}
                  </span>
                  <Schedule label={g.schedule} />
                  <Slots used={used} capacity={g.capacity} />
                  <span className="font-mono text-xs text-fg-3">
                    {used}/{g.capacity} teams · {full ? 'no slots left' : `${g.left} slot${g.left === 1 ? '' : 's'} left`}
                  </span>
                </label>
                <details className="group/roster text-sm">
                  <summary className="cursor-pointer list-none font-mono text-[11px] uppercase tracking-widest text-[#d9b25f] hover:text-[#f3dc9b]">
                    {g.teams.length ? `See teams (${g.teams.length}) ▾` : 'No teams yet'}
                  </summary>
                  {g.teams.length > 0 && (
                    <ol className="mt-2 grid max-h-48 gap-1 overflow-auto pr-1 text-xs text-fg-2">
                      {g.teams.map((t, i) => (
                        <li key={`${t}-${i}`} className="flex gap-2">
                          <span className="w-5 shrink-0 text-right font-mono text-fg-3">{g.slots[i] ?? i + 1}.</span>
                          <span>{t}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </details>
              </div>
            )
          })}
        </div>
      </fieldset>

      {!reviewing ? (
        <Card className="grid gap-5">
          <label className="flex cursor-pointer items-start gap-3 text-sm text-fg-2">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-[#d9b25f]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>I understand and agree: my team will play at the date and time of the group I choose, and this choice cannot be changed later.</span>
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary" disabled={!group || !agree} onClick={() => setReviewing(true)}>
              {group ? `Review: ${group.name} →` : 'Select a group'}
            </button>
          </div>
        </Card>
      ) : (
        group && (
          <Card className="grid gap-5 border-[#d9b25f]">
            <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#d9b25f]">Final confirmation</p>
            <p className="font-display text-xl uppercase tracking-wide">{group.name}</p>
            <Schedule label={group.schedule} big />
            <p className="text-sm text-fg-2">
              <strong className="text-fg">{state.team}</strong> will be placed in {group.name}. This is final and cannot be undone or changed.
            </p>
            <div className="flex flex-wrap gap-3">
              <SubmitButton pendingLabel="Confirming…">Yes, join {group.name}</SubmitButton>
              <button type="button" className="btn btn-ghost" onClick={() => setReviewing(false)}>
                Go back
              </button>
            </div>
          </Card>
        )
      )}
    </form>
  )
}

const REDIRECT_SECONDS = 5

function Done({ state }: { state: Extract<ZlsState, { step: 'done' }> }) {
  const g = state.group
  // Right after confirming, count down and open the group's WhatsApp automatically.
  const [left, setLeft] = useState(state.fresh ? REDIRECT_SECONDS : 0)
  useEffect(() => {
    if (!state.fresh) return
    const tick = setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000)
    const go = setTimeout(() => window.location.assign(g.whatsappUrl), REDIRECT_SECONDS * 1000)
    return () => {
      clearInterval(tick)
      clearTimeout(go)
    }
  }, [state.fresh, g.whatsappUrl])
  return (
    <div className="mx-auto grid max-w-3xl gap-6" style={{ animation: 'rise 700ms var(--ease-out-expo) both' }}>
      <Card className="text-center" >
        <div role="status">
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#d9b25f]">{state.fresh ? 'You’re in' : 'Your group'}</p>
          <h2 className="mt-4 font-display text-[clamp(1.5rem,4vw,2.2rem)] uppercase tracking-wide">
            {state.team}
            <span className="mt-2 block" style={{ color: GOLD }}>
              {g.name}
            </span>
          </h2>
          <div className="mx-auto mt-5 max-w-md text-left">
            <Schedule label={g.schedule} big />
          </div>
          {!state.fresh && <p className="mt-3 text-sm text-fg-2">Your team already chose this group. Group choices are final and cannot be changed.</p>}
        </div>
        <div className="mx-auto mt-6 max-w-md rounded-xl border border-[#25D366]/50 bg-[#25D366]/10 px-4 py-3 text-sm text-fg">
          <strong>Join your group’s WhatsApp now.</strong> Your group is final and can’t be changed — all match details are shared in the WhatsApp group.
          {state.fresh && left > 0 && <span className="mt-1 block font-mono text-xs text-[#25D366]">Taking you to WhatsApp in {left}…</span>}
        </div>
        <a
          href={g.whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-7 inline-flex items-center justify-center gap-3 rounded-full bg-[#25D366] px-7 py-4 font-semibold text-black shadow-[0_15px_40px_-12px_rgba(37,211,102,0.7)] transition hover:brightness-110"
        >
          <svg aria-hidden viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3a.5.5 0 0 0 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.5-.3Z" />
          </svg>
          Join the {g.name} WhatsApp group
        </a>
        <p className="mt-4 text-xs text-fg-3">Keep your key. Opening this page again with it shows this link again.</p>
      </Card>

      <Card>
        <div className="flex items-baseline justify-between gap-4">
          <p className="font-display text-sm uppercase tracking-wide">Teams in {g.name}</p>
          <p className="font-mono text-xs text-fg-3">
            {g.teams.length}/{g.capacity}
          </p>
        </div>
        <div className="mt-3">
          <Slots used={g.teams.length} capacity={g.capacity} />
        </div>
        <ol className="mt-5 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {g.teams.map((t, i) => (
            <li key={`${t}-${i}`} className={`flex gap-2 ${t === state.team ? 'text-[#f3dc9b]' : 'text-fg-2'}`}>
              <span className="w-6 shrink-0 text-right font-mono text-fg-3">{g.slots[i] ?? i + 1}.</span>
              <span>
                {t}
                {t === state.team ? ' (you)' : ''}
              </span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  )
}
