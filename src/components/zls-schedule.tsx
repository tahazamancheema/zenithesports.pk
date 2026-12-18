'use client'

import { startTransition, useActionState, type FormEvent } from 'react'
import {
  zlsAddGroup,
  zlsDeleteGroup,
  zlsSetAdminEmail,
  zlsSetRoundOpen,
  zlsUpdateGroup,
  type ZlsScheduleState,
} from '@/app/actions/zls-admin'
import { toPktLocal } from '@/lib/zls-schedule'
import type { ZlsRound } from '@/lib/zls-stages'
import type { ScheduleGroup, ScheduleRound } from '@/server/services/zls-schedule'
import { SubmitButton } from './form'

type Action = (state: ZlsScheduleState, fd: FormData) => Promise<ZlsScheduleState>

/** useActionState that keeps what the admin typed when the server says no (React resets a form after its action). */
function useForm(action: Action) {
  const [state, run] = useActionState(action, {})
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(() => run(fd))
  }
  return { state, run, onSubmit }
}

function Status({ state }: { state: ZlsScheduleState }) {
  if (state.error)
    return (
      <p role="alert" className="text-sm text-bad">
        {state.error}
      </p>
    )
  if (state.ok)
    return (
      <p role="status" className="text-sm text-[#d9b25f]">
        {state.ok}
      </p>
    )
  return null
}

const nextName = (round: ZlsRound, groups: ScheduleGroup[]) => {
  const n = groups.length + 1
  return round === 'first' ? `Group ${n}` : round === 'qr' ? `QR-${n}` : round === 'gf' ? 'GF' : `${round.toUpperCase()}-${n}`
}

/** /admin?tab=schedule — every round's open/close switch and every group's details, editable. */
export function ZlsSchedule({ rounds, adminEmail }: { rounds: ScheduleRound[]; adminEmail: string | null }) {
  return (
    <div className="grid gap-10">
      <p className="max-w-3xl text-sm text-fg-2">
        Times are Pakistan time. Leave the schedule text empty and it is written from the date, e.g. “Thu 24 Dec · 10:40 PM PKT”. A WhatsApp link can be pasted
        in any form; only the invite code is kept. Teams per group cannot go below the teams already in a group, and a group can only be deleted while it is empty.
      </p>
      {rounds.map((r) => (
        <RoundSection key={r.round} r={r} />
      ))}
      <AlertEmail email={adminEmail} />
    </div>
  )
}

function RoundSection({ r }: { r: ScheduleRound }) {
  return (
    <section className="panel-raised grid gap-5 p-5 sm:p-6" aria-labelledby={`round-${r.round}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id={`round-${r.round}`} className="t-label">
          {r.name}
        </h2>
        <span className={`rounded-full px-3 py-1 text-xs ${r.open ? 'bg-[#d9b25f]/15 text-[#d9b25f]' : 'border border-line text-fg-3'}`}>
          {r.open ? 'Group selection open' : 'Group selection closed'}
        </span>
      </div>
      <OpenForm key={`${r.round}-${r.open}-${r.closesAt}`} r={r} />
      <div className="grid gap-4">
        {r.groups.map((g) => (
          <GroupForm key={`${g.id}-${JSON.stringify(g)}`} round={r.round} g={g} />
        ))}
        {r.groups.length === 0 && <p className="text-sm text-fg-3">No groups yet.</p>}
      </div>
      <details className="rounded-md border border-dashed border-line p-4">
        <summary className="cursor-pointer text-sm font-semibold text-fg">Add a group to the {r.name}</summary>
        <div className="mt-4">
          <AddGroupForm key={r.groups.length} round={r.round} groups={r.groups} />
        </div>
      </details>
    </section>
  )
}

function OpenForm({ r }: { r: ScheduleRound }) {
  const { state, run, onSubmit } = useForm(zlsSetRoundOpen)
  return (
    <form action={run} onSubmit={onSubmit} className="grid gap-3 rounded-md border border-line p-4 sm:grid-cols-[auto_1fr_auto] sm:items-end">
      <input type="hidden" name="round" value={r.round} />
      <fieldset className="flex gap-4 text-sm">
        <legend className="mb-1 text-fg-2">Teams can pick a group</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="open" value="yes" defaultChecked={r.open} /> Open
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="open" value="no" defaultChecked={!r.open} /> Closed
        </label>
      </fieldset>
      <label className="grid gap-1 text-sm">
        <span className="text-fg-2">Close automatically at (optional)</span>
        <input name="closesAt" type="datetime-local" className="input" defaultValue={toPktLocal(r.closesAt)} />
      </label>
      <SubmitButton className="btn btn-ghost btn-sm" pendingLabel="Saving…">
        Save
      </SubmitButton>
      <div className="sm:col-span-3">
        <Status state={state} />
      </div>
    </form>
  )
}

function GroupFields({ round, g, defaults }: { round: ZlsRound; g?: ScheduleGroup; defaults: Partial<ScheduleGroup> }) {
  const locked = !!g && g.teamCount > 0
  return (
    <>
      <label className="grid gap-1 text-sm">
        <span className="text-fg-2">Name</span>
        <input name="name" className="input" required maxLength={60} defaultValue={defaults.name} />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="text-fg-2">Date &amp; time (PKT)</span>
        <input name="startsAt" type="datetime-local" className="input" defaultValue={toPktLocal(defaults.startsAt ?? null)} />
      </label>
      <label className="grid gap-1 text-sm sm:col-span-2">
        <span className="text-fg-2">Schedule text shown on the page</span>
        <input name="scheduleLabel" className="input" maxLength={80} placeholder="Written from the date if empty" defaultValue={defaults.scheduleLabel} />
      </label>
      <label className="grid gap-1 text-sm sm:col-span-2">
        <span className="text-fg-2">WhatsApp group link</span>
        <input name="whatsappUrl" className="input" required inputMode="url" placeholder="https://chat.whatsapp.com/…" defaultValue={defaults.whatsappUrl} />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="text-fg-2">Teams per group</span>
        <input name="capacity" type="number" className="input" required min={Math.max(1, g?.teamCount ?? 1)} max={100} defaultValue={defaults.capacity} />
      </label>
      {round !== 'first' && (
        <label className="grid gap-1 text-sm">
          <span className="text-fg-2">First slot number</span>
          <input
            name="firstSlot"
            type="number"
            className="input"
            min={1}
            max={99}
            defaultValue={defaults.firstSlot ?? 5}
            readOnly={locked}
            title={locked ? 'Teams are already in this group, so the slots stay as they are.' : undefined}
          />
        </label>
      )}
    </>
  )
}

function GroupForm({ round, g }: { round: ZlsRound; g: ScheduleGroup }) {
  const save = useForm(zlsUpdateGroup)
  const del = useForm(zlsDeleteGroup)
  return (
    <div className="rounded-md border border-line p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold text-fg">{g.name}</h3>
        <span className="text-xs text-fg-3">
          {g.teamCount} of {g.capacity} teams
        </span>
      </div>
      <form action={save.run} onSubmit={save.onSubmit} className="grid gap-3 sm:grid-cols-4">
        <input type="hidden" name="round" value={round} />
        <input type="hidden" name="id" value={g.id} />
        <GroupFields round={round} g={g} defaults={g} />
        <div className="flex flex-wrap items-center gap-3 sm:col-span-4">
          <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Saving…">
            Save {g.name}
          </SubmitButton>
          <Status state={save.state} />
        </div>
      </form>
      {g.teamCount === 0 && (
        <form action={del.run} onSubmit={del.onSubmit} className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-sm">
          <input type="hidden" name="round" value={round} />
          <input type="hidden" name="id" value={g.id} />
          <label className="flex items-center gap-2 text-fg-2">
            <input type="checkbox" name="confirm" value="yes" required /> Delete this empty group
          </label>
          <SubmitButton className="btn btn-ghost btn-sm" pendingLabel="Deleting…">
            Delete
          </SubmitButton>
          <Status state={del.state} />
        </form>
      )}
    </div>
  )
}

function AddGroupForm({ round, groups }: { round: ZlsRound; groups: ScheduleGroup[] }) {
  const add = useForm(zlsAddGroup)
  const last = groups[groups.length - 1]
  return (
    <form action={add.run} onSubmit={add.onSubmit} className="grid gap-3 sm:grid-cols-4">
      <input type="hidden" name="round" value={round} />
      <GroupFields round={round} defaults={{ name: nextName(round, groups), capacity: last?.capacity ?? 12, firstSlot: last?.firstSlot ?? 5 }} />
      <div className="flex flex-wrap items-center gap-3 sm:col-span-4">
        <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Adding…">
          Add group
        </SubmitButton>
        <Status state={add.state} />
      </div>
    </form>
  )
}

function AlertEmail({ email }: { email: string | null }) {
  const { state, run, onSubmit } = useForm(zlsSetAdminEmail)
  return (
    <section className="panel-raised grid gap-3 p-5 sm:p-6">
      <h2 className="t-label">Group-full alert email</h2>
      <p className="text-sm text-fg-2">When a group fills up, a note goes to this address.</p>
      <form action={run} onSubmit={onSubmit} className="flex flex-wrap items-end gap-3" key={email ?? ''}>
        <label className="grid min-w-64 flex-1 gap-1 text-sm">
          <span className="text-fg-2">Email</span>
          <input name="email" type="email" className="input" defaultValue={email ?? ''} />
        </label>
        <SubmitButton className="btn btn-ghost btn-sm" pendingLabel="Saving…">
          Save
        </SubmitButton>
      </form>
      <Status state={state} />
    </section>
  )
}
