'use client'

import { useActionState, useEffect, useMemo, useState } from 'react'
import { zlsPfAction, zlsSfAction } from '@/app/actions/zls'
import { ZLS_START, type ZlsState } from '@/lib/zls-state'
import { STAGE_INFO, type ZlsStage } from '@/lib/zls-stages'
import type { ZlsChosen, ZlsGroup } from '@/server/services/zls'
import { FormGuard, SubmitButton } from './form'
import { ZlsCountdown } from './zls-fx'

const ACTIONS = { sf: zlsSfAction, pf: zlsPfAction }

/** Group selection for one round (Semi-Finals or Pre-Finals): key → group → WhatsApp. */
export function ZlsPortal({ token, stage }: { token: string; stage: ZlsStage }) {
  const [state, action] = useActionState(ACTIONS[stage], ZLS_START)
  const step = state.step === 'key' ? 1 : state.step === 'pick' ? 2 : 3
  return (
    <div className="grid gap-8">
      <Stepper step={step} />
      {state.step === 'done' ? (
        <Done state={state} />
      ) : state.step === 'pick' ? (
        <Pick key={state.groups.map((g) => g.left).join('.')} state={state} action={action} token={token} stage={stage} />
      ) : (
        <KeyStep state={state} action={action} token={token} stage={stage} />
      )}
    </div>
  )
}

const STEPS = ['Enter key', 'Pick group', 'Join WhatsApp']

function Stepper({ step }: { step: number }) {
  return (
    <ol className="mx-auto flex w-full max-w-xl items-center" aria-label="Progress">
      {STEPS.map((s, i) => {
        const n = i + 1
        const st = n < step ? 'done' : n === step ? 'now' : 'next'
        return (
          <li key={s} className="zls-step flex flex-1 items-center" data-state={st} aria-current={st === 'now' ? 'step' : undefined}>
            <span className="flex flex-col items-center gap-2">
              <span className="zls-step-dot zls-label grid h-9 w-9 place-items-center rounded-full border border-[var(--zls-line)] text-sm text-[var(--zls-ice)]">
                {st === 'done' ? '✓' : n}
              </span>
              <span className={`zls-label text-[11px] ${st === 'next' ? 'text-[rgba(216,239,255,0.45)]' : 'text-white'}`}>{s}</span>
            </span>
            {n < STEPS.length && (
              <span aria-hidden className="mx-2 mb-6 h-px flex-1 bg-[var(--zls-line)]">
                <span className="block h-full bg-[var(--zls-electric)] transition-all duration-700" style={{ width: n < step ? '100%' : '0%' }} />
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

function Alert({ message }: { message?: string }) {
  if (!message) return null
  return (
    <div role="alert" className="zls-rise flex gap-3 border border-[rgba(255,120,120,0.45)] bg-[rgba(255,80,80,0.08)] px-4 py-3 text-sm text-white">
      <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rotate-45 bg-[#ff7a7a]" />
      <span>{message}</span>
    </div>
  )
}

/** "Sun 27 Dec · 10:40 PM PKT" → ["Sun 27 Dec", "10:40 PM PKT"]. */
const splitSchedule = (label: string) => {
  const [date, time] = label.split(' · ')
  return { date, time: time ?? '' }
}

/** Formats typing into ZLS-XXXX-XXXX. */
function formatKey(raw: string) {
  let s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (s.startsWith('ZLS')) s = s.slice(3)
  s = s.slice(0, 8)
  if (!s) return raw.toUpperCase().startsWith('Z') ? raw.toUpperCase().slice(0, 4) : ''
  return `ZLS-${s.slice(0, 4)}${s.length > 4 ? `-${s.slice(4)}` : ''}`
}

function KeyStep({ state, action, token, stage }: { state: Extract<ZlsState, { step: 'key' }>; action: (fd: FormData) => void; token: string; stage: ZlsStage }) {
  const [key, setKey] = useState(state.key ?? '')
  const ready = /^ZLS-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key)
  return (
    <section className="zls-panel zls-cut zls-rise mx-auto w-full max-w-xl p-6 sm:p-9">
      <form action={action} className="relative grid gap-6" noValidate>
        <FormGuard token={token} />
        <input type="hidden" name="intent" value="lookup" />
        <div className="text-center">
          <p className="zls-label text-[12px] text-[var(--zls-ice)]">Step 1 of 3</p>
          <h2 className="zls-display mt-2 text-[clamp(1.6rem,5vw,2.2rem)] text-white">Enter your team key</h2>
          <p className="mt-3 text-sm leading-relaxed text-[rgba(216,239,255,0.75)]">
            Use the same key Zenith sent your captain on WhatsApp or email. It looks like{' '}
            <span className="zls-label whitespace-nowrap text-white">ZLS-AB2C-3DEF</span>.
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
            className="zls-input zls-cut"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            inputMode="text"
            maxLength={20}
            placeholder="ZLS-XXXX-XXXX"
            value={key}
            onChange={(e) => setKey(formatKey(e.target.value))}
            required
          />
          <p className="mt-2 text-center text-xs text-[rgba(216,239,255,0.5)]">Letters and numbers only — the dashes are added for you.</p>
        </div>
        <SubmitButton pendingLabel="Checking your key…" className="zls-btn w-full">
          {ready ? 'Find my team →' : 'Continue →'}
        </SubmitButton>
        <details className="text-sm text-[rgba(216,239,255,0.7)]">
          <summary className="zls-label cursor-pointer list-none text-center text-[12px] text-[var(--zls-ice)] hover:text-white">Lost your key? ▾</summary>
          <p className="mt-2 text-center">
            Your key was sent when you registered. Search your WhatsApp or email for “ZLS-”. Still can’t find it? Message a Zenith admin — only teams qualified for the {STAGE_INFO[stage].name} can enter.
          </p>
        </details>
      </form>
    </section>
  )
}

function SlotBar({ used, capacity }: { used: number; capacity: number }) {
  return (
    <div className="flex gap-1.5" aria-hidden>
      {Array.from({ length: capacity }, (_, i) => (
        <span key={i} className="zls-slot" data-on={i < used} style={{ animationDelay: `${i * 70}ms` }} />
      ))}
    </div>
  )
}

function GroupCard({ g, on, onPick }: { g: ZlsGroup; on: boolean; onPick: () => void }) {
  const full = g.left <= 0
  const used = g.capacity - g.left
  const { date, time } = splitSchedule(g.schedule)
  return (
    <div className="zls-group zls-panel zls-cut flex flex-col gap-4 p-5" data-on={on} data-full={full}>
      <label className={`flex flex-col gap-4 ${full ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
        <input type="radio" name="group-pick" value={g.id} className="sr-only" disabled={full} checked={on} onChange={onPick} />
        <span className="flex items-start justify-between gap-3">
          <span className="zls-display text-[1.6rem] leading-none text-white">{g.name}</span>
          {full ? (
            <span className="zls-label border border-[var(--zls-line)] px-2 py-0.5 text-[11px] text-[rgba(216,239,255,0.6)]">Full</span>
          ) : on ? (
            <span className="zls-label bg-white px-2 py-0.5 text-[11px] text-[var(--zls-navy-900)]">Selected ✓</span>
          ) : (
            <span className="zls-label border border-[var(--zls-line)] px-2 py-0.5 text-[11px] text-[var(--zls-ice)]">Tap to pick</span>
          )}
        </span>
        <span className="zls-plate flex items-stretch px-4 py-2.5">
          <span className="flex-1">
            <span className="zls-label block text-[10px] text-[var(--zls-ice)]">Date</span>
            <span className="zls-label block text-[1.35rem] leading-tight text-white">{date}</span>
          </span>
          <span aria-hidden className="mx-3 w-px bg-[var(--zls-line)]" />
          <span className="flex-1">
            <span className="zls-label block text-[10px] text-[var(--zls-ice)]">Time</span>
            <span className="zls-label block text-[1.35rem] leading-tight text-white">{time.replace(' PKT', '')}</span>
          </span>
        </span>
        {g.startsAt && (
          <span className="zls-label text-[12px] text-[rgba(216,239,255,0.65)]">
            Starts in <ZlsCountdown at={g.startsAt} className="text-white" />
          </span>
        )}
        <span className="grid gap-2">
          <SlotBar used={used} capacity={g.capacity} />
          <span className="zls-label text-[12px] text-[rgba(216,239,255,0.7)]">
            {used}/{g.capacity} teams · {full ? 'no slots left' : <span className="text-white">{`${g.left} slot${g.left === 1 ? '' : 's'} left`}</span>}
          </span>
        </span>
      </label>
      <details className="text-sm">
        <summary className="zls-label cursor-pointer list-none text-[12px] text-[var(--zls-ice)] hover:text-white">{g.teams.length ? `Teams in this group (${g.teams.length}) ▾` : 'No teams yet — be the first'}</summary>
        {g.teams.length > 0 && (
          <ol className="mt-2 grid max-h-52 gap-1 overflow-auto pr-1 text-[13px] text-[rgba(216,239,255,0.8)]">
            {g.teams.map((t, i) => (
              <li key={`${t}-${i}`} className="flex gap-2">
                <span className="zls-label w-6 shrink-0 text-right text-[var(--zls-ice)]">{g.slots[i] ?? i + 1}</span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
        )}
      </details>
    </div>
  )
}

function Pick({ state, action, token, stage }: { state: Extract<ZlsState, { step: 'pick' }>; action: (fd: FormData) => void; token: string; stage: ZlsStage }) {
  const [selected, setSelected] = useState<number | null>(null)
  const [agree, setAgree] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const group = state.groups.find((g) => g.id === selected) ?? null
  const open = state.groups.filter((g) => g.left > 0).length

  useEffect(() => {
    if (!reviewing) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setReviewing(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [reviewing])

  return (
    <form action={action} className="grid gap-8 pb-28" noValidate>
      <FormGuard token={token} />
      <input type="hidden" name="intent" value="choose" />
      <input type="hidden" name="key" value={state.key} />
      <input type="hidden" name="group" value={selected ?? ''} />
      <input type="hidden" name="agree" value={agree ? 'yes' : ''} />

      <section className="zls-panel zls-cut zls-rise p-6 sm:p-8">
        <p className="zls-label text-[12px] text-[var(--zls-ice)]">Step 2 of 3 · {STAGE_INFO[stage].name}</p>
        <h2 className="zls-display mt-2 text-[clamp(1.5rem,4.5vw,2.3rem)] text-white">
          Pick a group for <span className="zls-chrome">{state.team}</span>
        </h2>
        <ul className="mt-5 grid gap-3 text-sm text-[rgba(216,239,255,0.82)] sm:grid-cols-3">
          <li className="zls-plate px-4 py-3">
            <b className="zls-label block text-[13px] text-white">Check the date</b>
            Each group plays on its own day at the time shown.
          </li>
          <li className="zls-plate px-4 py-3">
            <b className="zls-label block text-[13px] text-white">{state.groups[0]?.capacity ?? 9} teams per group</b>
            Full groups are locked. {open} group{open === 1 ? '' : 's'} still open.
          </li>
          <li className="zls-plate px-4 py-3">
            <b className="zls-label block text-[13px] text-white">It’s final</b>
            Once you confirm, your group can’t be changed.
          </li>
        </ul>
      </section>

      <Alert message={state.error} />

      <fieldset disabled={reviewing} className="grid gap-5 sm:grid-cols-2">
        <legend className="sr-only">Groups</legend>
        {state.groups.map((g, i) => (
          <div key={g.id} className="zls-rise" style={{ animationDelay: `${120 + i * 90}ms` }}>
            <GroupCard g={g} on={selected === g.id} onPick={() => setSelected(g.id)} />
          </div>
        ))}
      </fieldset>

      {/* Sticky action bar: always tells the captain what to do next. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--zls-line)] bg-[rgba(3,10,26,0.92)] px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
          <p className="min-w-0 text-sm text-[rgba(216,239,255,0.8)]">
            {group ? (
              <>
                <span className="zls-label block text-[11px] text-[var(--zls-ice)]">Selected</span>
                <span className="zls-label block truncate text-[17px] text-white">
                  {group.name} · {splitSchedule(group.schedule).date}
                </span>
              </>
            ) : (
              <span className="zls-label text-[14px]">Tap a group above to select it</span>
            )}
          </p>
          <button type="button" className="zls-btn shrink-0" disabled={!group} onClick={() => setReviewing(true)}>
            Continue →
          </button>
        </div>
      </div>

      {reviewing && group && (
        <div className="fixed inset-0 z-40 grid place-items-end bg-[rgba(1,4,12,0.78)] p-3 backdrop-blur-sm sm:place-items-center" role="dialog" aria-modal="true" aria-labelledby="zls-confirm-title">
          <div className="zls-panel zls-cut zls-rise w-full max-w-lg p-6 sm:p-8">
            <p className="zls-label text-[12px] text-[var(--zls-ice)]">Final check</p>
            <h3 id="zls-confirm-title" className="zls-display mt-2 text-[2rem] leading-none text-white">
              {group.name}
            </h3>
            <div className="zls-plate mt-5 flex px-4 py-3">
              <span className="flex-1">
                <span className="zls-label block text-[10px] text-[var(--zls-ice)]">Date</span>
                <span className="zls-label block text-[1.4rem] text-white">{splitSchedule(group.schedule).date}</span>
              </span>
              <span className="flex-1">
                <span className="zls-label block text-[10px] text-[var(--zls-ice)]">Time</span>
                <span className="zls-label block text-[1.4rem] text-white">{splitSchedule(group.schedule).time.replace(' PKT', '')} PKT</span>
              </span>
            </div>
            <p className="mt-5 text-sm text-[rgba(216,239,255,0.85)]">
              <b className="text-white">{state.team}</b> will play in {group.name}. This cannot be changed later, not even by request.
            </p>
            <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm text-[rgba(216,239,255,0.9)]">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#3d8bff]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>I understand. My team will play at this date and time, and the choice is final.</span>
            </label>
            <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto]">
              <ConfirmButton disabled={!agree} name={group.name} />
              <button type="button" className="zls-btn zls-btn-ghost" onClick={() => setReviewing(false)}>
                Back
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  )
}

function ConfirmButton({ disabled, name }: { disabled: boolean; name: string }) {
  if (disabled)
    return (
      <button type="button" className="zls-btn w-full" disabled>
        Tick the box to confirm
      </button>
    )
  return (
    <SubmitButton pendingLabel="Locking it in…" className="zls-btn w-full">
      Confirm {name}
    </SubmitButton>
  )
}

const REDIRECT_SECONDS = 6

function Burst() {
  const shards = useMemo(
    () => Array.from({ length: 22 }, (_, i) => ({ r: `${(360 / 22) * i + Math.random() * 10}deg`, d: `${-(140 + Math.random() * 160)}px`, delay: `${Math.random() * 120}ms` })),
    [],
  )
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-visible">
      {shards.map((s, i) => (
        <span key={i} className="zls-shard" style={{ ['--r' as string]: s.r, ['--d' as string]: s.d, animationDelay: s.delay }} />
      ))}
    </div>
  )
}

function Done({ state }: { state: Extract<ZlsState, { step: 'done' }> }) {
  const g: ZlsChosen = state.group
  const { date, time } = splitSchedule(g.schedule)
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
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <section className="zls-panel zls-cut zls-rise relative p-7 text-center sm:p-10">
        {state.fresh && <Burst />}
        <div role="status">
          <p className="zls-label text-[13px] text-[var(--zls-ice)]">{state.fresh ? 'Locked in — you’re in!' : 'Your group'}</p>
          <p className="zls-label mt-3 text-[1.2rem] text-white">{state.team}</p>
          <h2 className="zls-display zls-chrome mt-1 text-[clamp(2.4rem,9vw,4rem)] leading-[0.95]">{g.name}</h2>
          <div className="zls-plate mx-auto mt-6 flex max-w-md px-5 py-3 text-left">
            <span className="flex-1">
              <span className="zls-label block text-[10px] text-[var(--zls-ice)]">Date</span>
              <span className="zls-label block text-[1.45rem] text-white">{date}</span>
            </span>
            <span className="flex-1">
              <span className="zls-label block text-[10px] text-[var(--zls-ice)]">Time</span>
              <span className="zls-label block text-[1.45rem] text-white">{time}</span>
            </span>
          </div>
          {g.startsAt && (
            <p className="zls-label mt-3 text-[13px] text-[rgba(216,239,255,0.7)]">
              Match starts in <ZlsCountdown at={g.startsAt} className="text-white" />
            </p>
          )}
          {!state.fresh && <p className="mt-4 text-sm text-[rgba(216,239,255,0.75)]">Your team already chose this group. Group choices are final.</p>}
        </div>

        <div className="mx-auto mt-7 max-w-md border border-[rgba(37,211,102,0.45)] bg-[rgba(37,211,102,0.08)] px-4 py-3 text-sm text-white">
          <b>Step 3: join your group’s WhatsApp now.</b> Room ID, password and all match updates are shared there.
          {state.fresh && left > 0 && <span className="zls-label mt-1 block text-[13px] text-[#4ff08f]">Opening WhatsApp in {left}…</span>}
        </div>
        <a href={g.whatsappUrl} target="_blank" rel="noopener noreferrer" className="zls-btn zls-btn-wa mt-6 w-full max-w-md">
          <svg aria-hidden viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3a.5.5 0 0 0 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.5-.3Z" />
          </svg>
          Join WhatsApp group
        </a>
        <p className="mt-4 text-xs text-[rgba(216,239,255,0.55)]">Keep your key. Entering it here again shows this page and link again.</p>
      </section>

      <section className="zls-panel zls-cut zls-rise p-6 sm:p-8" style={{ animationDelay: '200ms' }}>
        <div className="flex items-baseline justify-between gap-4">
          <p className="zls-label text-[15px] text-white">Teams in {g.name}</p>
          <p className="zls-label text-[14px] text-[var(--zls-ice)]">
            {g.teams.length}/{g.capacity}
          </p>
        </div>
        <div className="mt-3">
          <SlotBar used={g.teams.length} capacity={g.capacity} />
        </div>
        <ol className="mt-5 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {g.teams.map((t, i) => (
            <li key={`${t}-${i}`} className={`flex gap-3 ${t === state.team ? 'text-white' : 'text-[rgba(216,239,255,0.75)]'}`}>
              <span className="zls-label w-6 shrink-0 text-right text-[var(--zls-ice)]">{g.slots[i] ?? i + 1}</span>
              <span className={t === state.team ? 'font-semibold' : ''}>
                {t}
                {t === state.team ? ' (you)' : ''}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
