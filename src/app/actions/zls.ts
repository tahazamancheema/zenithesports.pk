'use server'

import { after } from 'next/server'
import { failure, guardPublic } from '@/server/action-guard'
import { deliverPending } from '@/server/notify'
import { consume, RateLimitError } from '@/server/rate-limit'
import { choose, lookup, normalizeKey } from '@/server/services/zls'
import type { ZlsState } from '@/lib/zls-state'

const WRONG_KEY = 'That key was not recognised. Check it against the message we sent you (it looks like ZLS-AB2C-3DEF).'
const CLOSED = 'Group selection is closed right now. Contact a Zenith admin on WhatsApp.'

/**
 * One action, two intents: "lookup" (enter key) and "choose" (final group pick).
 * Limits are generous per network because Pakistani mobile carriers put many
 * players behind one IP; wrong keys have their own, stricter budget.
 */
export async function zlsAction(prev: ZlsState, fd: FormData): Promise<ZlsState> {
  const typed = String(fd.get('key') ?? '').slice(0, 40)
  const back = (error: string): ZlsState =>
    prev.step === 'pick' ? { ...prev, error } : { step: 'key', key: typed, error }
  try {
    const ip = await guardPublic('zls', fd, { max: 60, windowSeconds: 600 })
    const key = normalizeKey(typed)
    const wrongKey = async (): Promise<ZlsState> => {
      await consume(`zls:badkey:${ip}`, 20, 900)
      return { step: 'key', key: typed, error: WRONG_KEY }
    }
    if (!key) return await wrongKey()

    if (fd.get('intent') === 'choose') {
      const groupId = Number(fd.get('group'))
      if (!Number.isInteger(groupId) || groupId < 1 || groupId > 99) return back('Choose a group first.')
      if (fd.get('agree') !== 'yes') return back('Tick the box to confirm you understand the choice is final.')
      const { result: r, filled } = await choose(key, groupId, ip)
      // A group just filled: send the admin its slot list after the response.
      if (filled) after(() => deliverPending())
      if (r.kind === 'done') return { step: 'done', team: r.team, group: r.group, fresh: r.fresh }
      if (r.kind === 'invalid') return await wrongKey()
      if (r.kind === 'closed') return { step: 'key', key: typed, error: CLOSED }
      // Full or unknown: show the refreshed list so they can pick again.
      const fresh = await lookup(key)
      const msg = r.kind === 'full' ? 'That group just filled up. Please choose another one.' : 'That group is not available. Please choose another one.'
      if (fresh.kind === 'pick') return { step: 'pick', key, team: fresh.team, groups: fresh.groups, error: msg }
      if (fresh.kind === 'chosen') return { step: 'done', team: fresh.team, group: fresh.group, fresh: false }
      return { step: 'key', key: typed, error: CLOSED }
    }

    const r = await lookup(key)
    if (r.kind === 'invalid') return await wrongKey()
    if (r.kind === 'chosen') return { step: 'done', team: r.team, group: r.group, fresh: false }
    if (r.kind === 'closed') return { step: 'key', key: typed, error: CLOSED }
    return { step: 'pick', key, team: r.team, groups: r.groups }
  } catch (e) {
    if (e instanceof RateLimitError) {
      const mins = Math.ceil(e.retryAfterSeconds / 60)
      return back(`Too many attempts from your network. Please wait about ${mins} minute${mins === 1 ? '' : 's'} and try again.`)
    }
    return back(failure(e).message ?? 'Something went wrong. Please try again.')
  }
}
