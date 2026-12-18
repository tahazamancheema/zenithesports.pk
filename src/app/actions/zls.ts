'use server'

import { after } from 'next/server'
import { failure, guardPublic } from '@/server/action-guard'
import { deliverPending } from '@/server/notify'
import { consume, RateLimitError } from '@/server/rate-limit'
import { choose, lookup, normalizeKey, type ZlsChoice, type ZlsLookup } from '@/server/services/zls'
import { qrChoose, qrLookup } from '@/server/services/zls-qr'
import { stageChoose, stageLookup } from '@/server/services/zls-stage'
import type { ZlsState } from '@/lib/zls-state'
import { STAGE_INFO, type ZlsStage } from '@/lib/zls-stages'

const WRONG_KEY = 'That key was not recognised. Check it against the message we sent you (it looks like ZLS-AB2C-3DEF).'
const CLOSED = 'Group selection is closed right now. Contact a Zenith admin on WhatsApp.'
const NOT_QUALIFIED = (team: string, round: string) =>
  `${team} is not on the qualified list for the ${round}. If your team qualified today, the list is updated daily — try again later or contact a Zenith admin on WhatsApp.`

type Round = {
  form: string
  name: string
  lookup: (key: string) => Promise<ZlsLookup>
  choose: (key: string, group: number, ip: string) => Promise<{ result: ZlsChoice; filled: boolean }>
  /** One group only (Grand Finals): place the team straight away instead of asking it to pick. */
  single?: boolean
}

const FIRST: Round = { form: 'zls', name: 'Legion Series', lookup, choose }
const QUALIFIERS_ROUND: Round = { form: 'zls-qr', name: 'Qualifiers Round', lookup: qrLookup, choose: qrChoose }
const stageRound = (stage: ZlsStage): Round => ({
  form: `zls-${stage}`,
  name: STAGE_INFO[stage].name,
  lookup: (key) => stageLookup(stage, key),
  choose: (key, group, ip) => stageChoose(stage, key, group, ip),
  single: STAGE_INFO[stage].single,
})

/**
 * One action, two intents: "lookup" (enter key) and "choose" (final group pick).
 * Limits are generous per network because Pakistani mobile carriers put many
 * players behind one IP; wrong keys have their own, stricter budget.
 */
async function handle(round: Round, prev: ZlsState, fd: FormData): Promise<ZlsState> {
  const typed = String(fd.get('key') ?? '').slice(0, 40)
  const back = (error: string): ZlsState =>
    prev.step === 'pick' ? { ...prev, error } : { step: 'key', key: typed, error }
  try {
    const ip = await guardPublic(round.form, fd, { max: 60, windowSeconds: 600 })
    const key = normalizeKey(typed)
    const wrongKey = async (): Promise<ZlsState> => {
      await consume(`zls:badkey:${ip}`, 20, 900)
      return { step: 'key', key: typed, error: WRONG_KEY }
    }
    if (!key) return await wrongKey()

    const fromLookup = async (r: ZlsLookup, error?: string): Promise<ZlsState> => {
      if (r.kind === 'invalid') return await wrongKey()
      if (r.kind === 'not_qualified') return { step: 'key', key: typed, error: NOT_QUALIFIED(r.team, round.name) }
      if (r.kind === 'chosen') return { step: 'done', team: r.team, group: r.group, fresh: false }
      if (r.kind === 'closed') return { step: 'key', key: typed, error: CLOSED }
      return { step: 'pick', key, team: r.team, groups: r.groups, error }
    }

    const pickIt = async (groupId: number): Promise<ZlsState> => {
      const { result: r, filled } = await round.choose(key, groupId, ip)
      // A group just filled: send the admin its slot list after the response.
      if (filled) after(() => deliverPending())
      if (r.kind === 'done') return { step: 'done', team: r.team, group: r.group, fresh: r.fresh }
      if (r.kind === 'invalid') return await wrongKey()
      if (r.kind === 'closed') return { step: 'key', key: typed, error: CLOSED }
      // Full, unknown or no longer eligible: show the refreshed state.
      const msg = r.kind === 'full' ? 'That group just filled up. Please choose another one.' : 'That group is not available. Please choose another one.'
      return await fromLookup(await round.lookup(key), msg)
    }

    if (fd.get('intent') === 'choose') {
      const groupId = Number(fd.get('group'))
      if (!Number.isInteger(groupId) || groupId < 1 || groupId > 99) return back('Choose a group first.')
      if (fd.get('agree') !== 'yes') return back('Tick the box to confirm you understand the choice is final.')
      return await pickIt(groupId)
    }

    const found = await round.lookup(key)
    // Grand Finals: there is nothing to choose, so a qualified team goes straight into the one group.
    if (round.single && found.kind === 'pick' && found.groups.length === 1 && found.groups[0].left > 0) return await pickIt(found.groups[0].id)
    return await fromLookup(found)
  } catch (e) {
    if (e instanceof RateLimitError) {
      const mins = Math.ceil(e.retryAfterSeconds / 60)
      return back(`Too many attempts from your network. Please wait about ${mins} minute${mins === 1 ? '' : 's'} and try again.`)
    }
    return back(failure(e).message ?? 'Something went wrong. Please try again.')
  }
}

/** First round: /zenithlegionseries */
export async function zlsAction(prev: ZlsState, fd: FormData): Promise<ZlsState> {
  return handle(FIRST, prev, fd)
}

/** Qualifiers Round: /zenithlegionseries/qualifiersround — qualified teams only. */
export async function zlsQrAction(prev: ZlsState, fd: FormData): Promise<ZlsState> {
  return handle(QUALIFIERS_ROUND, prev, fd)
}

/** Quarter Finals: /zenithlegionseries/quarterfinals — qualified teams only. */
export async function zlsQfAction(prev: ZlsState, fd: FormData): Promise<ZlsState> {
  return handle(stageRound('qf'), prev, fd)
}

/** Semi Finals: /zenithlegionseries/semifinals — qualified teams only. */
export async function zlsSfAction(prev: ZlsState, fd: FormData): Promise<ZlsState> {
  return handle(stageRound('sf'), prev, fd)
}

/** Grand Finals: /zenithlegionseries/grandfinals — qualified teams go straight into the one group. */
export async function zlsGfAction(prev: ZlsState, fd: FormData): Promise<ZlsState> {
  return handle(stageRound('gf'), prev, fd)
}
