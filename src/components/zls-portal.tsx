'use client'

import { useActionState, useState } from 'react'
import { zlsAction } from '@/app/actions/zls'
import { ZLS_START, type ZlsState } from '@/lib/zls-state'
import { FormGuard, SubmitButton } from './form'

const PAGE = '/zenith-legend-series'

export function ZlsPortal({ token }: { token: string }) {
  const [state, action] = useActionState(zlsAction, ZLS_START)
  if (state.step === 'done') return <Done state={state} />
  if (state.step === 'pick') return <Pick key={state.groups.map((g) => g.left).join('.')} state={state} action={action} token={token} />
  return <KeyStep state={state} action={action} token={token} />
}

function Alert({ message }: { message?: string }) {
  if (!message) return null
  return (
    <div role="alert" className="flex gap-3 rounded-sm border border-[color-mix(in_oklab,var(--color-bad)_40%,transparent)] bg-[color-mix(in_oklab,var(--color-bad)_7%,transparent)] px-4 py-3 text-sm text-fg">
      <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rotate-45 bg-bad" />
      <span>{message}</span>
    </div>
  )
}

function KeyStep({ state, action, token }: { state: Extract<ZlsState, { step: 'key' }>; action: (fd: FormData) => void; token: string }) {
  return (
    <form action={action} className="panel-raised relative grid gap-6 p-6 sm:p-8" noValidate>
      <FormGuard token={token} />
      <input type="hidden" name="intent" value="lookup" />
      <div>
        <p className="t-label">Step 1 of 2</p>
        <h2 className="t-display mt-3 text-xl">Enter your team key</h2>
        <p className="mt-3 text-sm text-fg-2">Your key was sent to your team’s WhatsApp number and email. It looks like <span className="font-mono text-fg">ZLS-AB2C-3DEF</span>.</p>
      </div>
      <Alert message={state.error} />
      <div>
        <label htmlFor="zls-key" className="field-label">
          Team key
        </label>
        <input
          id="zls-key"
          name="key"
          className="input font-mono text-lg tracking-[0.12em] uppercase"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          placeholder="ZLS-XXXX-XXXX"
          defaultValue={state.key}
          required
        />
      </div>
      <div>
        <SubmitButton pendingLabel="Checking…">Continue →</SubmitButton>
      </div>
    </form>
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

      <div className="panel-raised p-6 sm:p-8">
        <p className="t-label">Step 2 of 2</p>
        <h2 className="t-display mt-3 text-xl">
          Choose a group for <span className="t-accent">{state.team}</span>
        </h2>
        <ul className="mt-5 grid gap-2 text-sm text-fg-2">
          <li>• Each group plays on its own date and time. Pick one your whole team can attend.</li>
          <li>
            • <strong className="text-fg">Your choice is final.</strong> Once you confirm, your group cannot be changed — not by you, and not on request.
          </li>
          <li>• Each team can join only one group. Your key works for your team only.</li>
          <li>• After confirming you’ll get your group’s WhatsApp link. Opening this page again with your key shows it again.</li>
        </ul>
      </div>

      <Alert message={state.error} />

      <fieldset disabled={reviewing}>
        <legend className="field-label mb-3">Available groups</legend>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {state.groups.map((g) => {
            const full = g.left <= 0
            const on = selected === g.id
            return (
              <label
                key={g.id}
                className={`panel relative flex cursor-pointer flex-col gap-2 p-4 transition-colors ${full ? 'cursor-not-allowed opacity-45' : 'hover:border-[var(--accent)]'} ${on ? 'border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_8%,transparent)]' : ''}`}
              >
                <input
                  type="radio"
                  name="group-pick"
                  value={g.id}
                  className="sr-only"
                  disabled={full}
                  checked={on}
                  onChange={() => setSelected(g.id)}
                />
                <span className="flex items-center justify-between gap-3">
                  <span className="t-display text-base">{g.name}</span>
                  {on && <span className="node node-fill" aria-hidden />}
                </span>
                <span className="text-sm text-fg">{g.schedule}</span>
                <span className={`font-mono text-xs ${full ? 'text-bad' : 'text-fg-3'}`}>
                  {full ? 'Full' : `${g.left} of ${g.capacity} slots left`}
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>

      {!reviewing ? (
        <div className="grid gap-5">
          <label className="flex cursor-pointer items-start gap-3 text-sm text-fg-2">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--accent)]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>I understand and agree: my team will play at the date and time of the group I choose, and this choice cannot be changed later.</span>
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary" disabled={!group || !agree} onClick={() => setReviewing(true)}>
              Review my choice →
            </button>
            <a href={PAGE} className="btn btn-ghost">
              Use a different key
            </a>
          </div>
        </div>
      ) : (
        group && (
          <div className="panel-raised grid gap-5 border-[var(--accent)] p-6" aria-live="polite">
            <p id="zls-confirm" className="t-display text-lg">
              Join {group.name} — {group.schedule}?
            </p>
            <p className="text-sm text-fg-2">
              <strong className="text-fg">{state.team}</strong> will be placed in {group.name}. This is final and cannot be undone or changed.
            </p>
            <div className="flex flex-wrap gap-3">
              <SubmitButton pendingLabel="Confirming…">Yes, join {group.name}</SubmitButton>
              <button type="button" className="btn btn-ghost" onClick={() => setReviewing(false)}>
                Go back
              </button>
            </div>
          </div>
        )
      )}
    </form>
  )
}

function Done({ state }: { state: Extract<ZlsState, { step: 'done' }> }) {
  const g = state.group
  return (
    <div className="panel-raised relative grid gap-6 overflow-hidden p-6 sm:p-8" role="status" style={{ animation: 'rise 700ms var(--ease-out-expo) both' }}>
      <div>
        <p className="t-label">{state.fresh ? 'Confirmed' : 'Your group'}</p>
        <h2 className="t-display mt-3 text-2xl">
          {state.team} is in <span className="t-accent">{g.name}</span>
        </h2>
        <p className="mt-3 text-lg text-fg">{g.schedule}</p>
        {!state.fresh && <p className="mt-3 text-sm text-fg-2">Your team already chose this group. Group choices are final and cannot be changed.</p>}
      </div>
      <div>
        <a href={g.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
          Join the {g.name} WhatsApp group →
        </a>
        <p className="mt-3 text-sm text-fg-3">
          Keep your key. Opening this page again with it will show this link again.
        </p>
      </div>
    </div>
  )
}
