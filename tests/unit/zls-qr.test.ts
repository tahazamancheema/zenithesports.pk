import { describe, expect, it } from 'vitest'
import { hashKey, normalizeKey } from '@/server/services/zls'
import { qrChoose, qrLookup } from '@/server/services/zls-qr'
import { sql } from './support/fixtures'

let teamSeq = 950_000
async function team(name: string, qualified = true) {
  const id = teamSeq++
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const body = Array.from({ length: 8 }, () => A[Math.floor(Math.random() * A.length)]).join('')
  const canonical = normalizeKey(body)!
  const s = sql()
  await s`insert into zenith.zls_teams (id, team_name, key_hash) values (${id}, ${name}, ${hashKey(canonical)})`
  if (qualified) await s`insert into zenith.zls_qr_teams (team_id) values (${id})`
  await s.end()
  return { id, key: canonical }
}

async function setup(id: number, capacity = 14) {
  const s = sql()
  await s`insert into zenith.zls_settings (id, qr_is_open) values (true, true) on conflict (id) do update set qr_is_open = true, qr_closes_at = null`
  await s`
    insert into zenith.zls_qr_groups (id, name, schedule_label, whatsapp_url, capacity)
    values (${id}, ${`QR ${id}`}, 'Thu 17 Dec · 10:40 PM PKT', ${`https://chat.whatsapp.com/QR${id}`}, ${capacity})
    on conflict (id) do nothing
  `
  await s.end()
}

describe('Zenith Legion Series Qualifiers Round', () => {
  it('only lets qualified teams in, with their first-round key', async () => {
    await setup(90)
    const out = await team('Not Qualified', false)
    expect(await qrLookup(out.key)).toMatchObject({ kind: 'not_qualified', team: 'NOT QUALIFIED' })
    expect((await qrChoose(out.key, 90, 'ip')).result).toEqual({ kind: 'not_qualified' })
    const inn = await team('Qualified')
    expect((await qrLookup(inn.key)).kind).toBe('pick')
  })

  it('numbers slots from 5 and keeps the choice final', async () => {
    await setup(91)
    const a = await team('Slot A')
    const b = await team('Slot B')
    expect((await qrChoose(a.key, 91, 'ip')).result).toMatchObject({ kind: 'done', fresh: true, group: { slots: [5] } })
    expect((await qrChoose(b.key, 91, 'ip')).result).toMatchObject({ kind: 'done', group: { slots: [5, 6] } })
    expect((await qrChoose(a.key, 90, 'ip')).result).toMatchObject({ kind: 'done', fresh: false, group: { id: 91 } })
  })

  it('never exceeds capacity under simultaneous joins', async () => {
    await setup(92, 3)
    const teams = await Promise.all(Array.from({ length: 8 }, (_, i) => team(`QR Racer ${i}`)))
    const results = (await Promise.all(teams.map((t) => qrChoose(t.key, 92, 'ip')))).map((r) => r.result)
    expect(results.filter((r) => r.kind === 'done')).toHaveLength(3)
    expect(results.filter((r) => r.kind === 'full')).toHaveLength(5)
  })
})
