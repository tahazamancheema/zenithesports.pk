import { describe, expect, it } from 'vitest'
import { normalizeWhatsAppUrl, parsePktLocal, scheduleLabelFor, toPktLocal } from '@/lib/zls-schedule'
import { addGroup, deleteGroup, scheduleData, setRoundOpen, updateGroup, type GroupInput } from '@/server/services/zls-schedule'
import { stageChoose } from '@/server/services/zls-stage'
import { hashKey, normalizeKey } from '@/server/services/zls'
import { sql } from './support/fixtures'

const input = (over: Partial<GroupInput> = {}): GroupInput => ({
  name: 'SF-X',
  scheduleLabel: 'Tue 29 Dec · 10:40 PM PKT',
  startsAt: parsePktLocal('2026-12-29T22:40'),
  whatsappUrl: 'https://chat.whatsapp.com/ScheduleTest01',
  capacity: 12,
  firstSlot: null,
  ...over,
})

describe('Legion Series schedule helpers', () => {
  it('keeps only the invite code of a WhatsApp link', () => {
    expect(normalizeWhatsAppUrl('https://chat.whatsapp.com/AbCdEfGh123TestCode9?s=cl&p=i&iam=2')).toBe('https://chat.whatsapp.com/AbCdEfGh123TestCode9')
    expect(normalizeWhatsAppUrl(' chat.whatsapp.com/invite/AbCdEfGh123TestCode9 ')).toBe('https://chat.whatsapp.com/AbCdEfGh123TestCode9')
    expect(normalizeWhatsAppUrl('https://evil.example/chat.whatsapp.com/abc')).toBeNull()
    expect(normalizeWhatsAppUrl('https://wa.me/923001234567')).toBeNull()
  })

  it('reads and writes Pakistan time', () => {
    const d = parsePktLocal('2026-12-24T22:40')!
    expect(d.toISOString()).toBe('2026-12-24T17:40:00.000Z')
    expect(toPktLocal(d.toISOString())).toBe('2026-12-24T22:40')
    expect(scheduleLabelFor(d)).toBe('Thu 24 Dec · 10:40 PM PKT')
    expect(scheduleLabelFor(parsePktLocal('2027-01-01T09:05')!)).toBe('Fri 1 Jan · 9:05 AM PKT')
    expect(parsePktLocal('24/12/2026')).toBeNull()
  })
})

describe('Legion Series schedule editor', () => {
  it('adds, edits and deletes an empty group', async () => {
    const added = await addGroup('sf', input())
    expect(added.result).toBe('ok')
    const id = added.id!
    expect(await updateGroup('sf', id, input({ name: 'SF-Y', capacity: 10, firstSlot: 7 }))).toBe('ok')
    const sf = (await scheduleData()).rounds.find((r) => r.round === 'sf')!
    expect(sf.groups.find((g) => g.id === id)).toMatchObject({ name: 'SF-Y', capacity: 10, firstSlot: 7, teamCount: 0 })
    expect(await deleteGroup('sf', id)).toBe('ok')
    expect(await deleteGroup('sf', id)).toBe('not_found')
  })

  it('protects groups that teams have already chosen', async () => {
    const added = await addGroup('sf', input({ name: 'SF-Z' }))
    const id = added.id!
    await setRoundOpen('sf', true, null)
    const canonical = normalizeKey('SCHD2345')!
    const s = sql()
    await s`insert into zenith.zls_teams (id, team_name, key_hash) values (975001, 'Schedule Team', ${hashKey(canonical)})`
    await s`insert into zenith.zls_stage_teams (stage, team_id) values ('sf', 975001)`
    await s.end()
    expect((await stageChoose('sf', canonical, id, 'ip')).result).toMatchObject({ kind: 'done' })
    expect(await updateGroup('sf', id, input({ name: 'SF-Z', capacity: 0 }))).toBe('below_teams')
    expect(await updateGroup('sf', id, input({ name: 'SF-Z', firstSlot: 9 }))).toBe('slot_locked')
    expect(await updateGroup('sf', id, input({ name: 'SF-Z renamed', whatsappUrl: 'https://chat.whatsapp.com/NewLink0001' }))).toBe('ok')
    expect(await deleteGroup('sf', id)).toBe('has_teams')
  })

  it('opens and closes each round', async () => {
    await setRoundOpen('qf', false, null)
    await setRoundOpen('qr', true, parsePktLocal('2026-12-20T23:59'))
    const d = await scheduleData()
    expect(d.rounds.map((r) => r.round)).toEqual(['first', 'qr', 'qf', 'sf', 'gf'])
    expect(d.rounds.find((r) => r.round === 'qf')!.open).toBe(false)
    expect(d.rounds.find((r) => r.round === 'qr')).toMatchObject({ open: true, closesAt: '2026-12-20T18:59:00.000Z' })
    await setRoundOpen('qf', true, null)
  })
})
