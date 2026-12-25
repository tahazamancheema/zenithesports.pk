import { describe, expect, it } from 'vitest'
import { choose, hashKey, normalizeKey } from '@/server/services/zls'
import { qrLookup } from '@/server/services/zls-qr'
import { stageChoose, stageLookup } from '@/server/services/zls-stage'
import type { ZlsStage } from '@/lib/zls-stages'
import { sql } from './support/fixtures'

let teamSeq = 970_000
async function team(name: string, stages: ZlsStage[] = []) {
  const id = teamSeq++
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const body = Array.from({ length: 8 }, () => A[Math.floor(Math.random() * A.length)]).join('')
  const canonical = normalizeKey(body)!
  const s = sql()
  await s`insert into zenith.zls_teams (id, team_name, key_hash) values (${id}, ${name}, ${hashKey(canonical)})`
  for (const st of stages) await s`insert into zenith.zls_stage_teams (stage, team_id) values (${st}, ${id})`
  await s.end()
  return { id, key: canonical }
}

async function setup(stage: ZlsStage, id: number, capacity = 11, open = true) {
  const s = sql()
  await s`update zenith.zls_stages set is_open = ${open}, closes_at = null where code = ${stage}`
  await s`
    insert into zenith.zls_stage_groups (stage, id, name, schedule_label, whatsapp_url, capacity)
    values (${stage}, ${id}, ${`${stage} ${id}`}, 'Thu 24 Dec · 10:40 PM PKT', ${`https://chat.whatsapp.com/ST${id}`}, ${capacity})
    on conflict do nothing
  `
  await s.end()
}

describe('Zenith Legion Series knockout stages', () => {
  it('only lets teams on the stage list in, with the key they already have', async () => {
    await setup('sf', 1)
    const out = await team('Out Team')
    expect(await stageLookup('sf', out.key)).toMatchObject({ kind: 'not_qualified', team: 'OUT TEAM' })
    expect((await stageChoose('sf', out.key, 1, 'ip')).result).toEqual({ kind: 'not_qualified' })
    const inn = await team('In Team', ['sf'])
    expect((await stageLookup('sf', inn.key)).kind).toBe('pick')
    expect((await stageLookup('pf', inn.key)).kind).toBe('not_qualified')
  })

  it('numbers slots from 5, keeps the choice final and keeps stages apart', async () => {
    await setup('sf', 2)
    await setup('pf', 2, 12)
    const a = await team('Stage A', ['sf', 'pf'])
    const b = await team('Stage B', ['sf'])
    expect((await stageChoose('sf', a.key, 2, 'ip')).result).toMatchObject({ kind: 'done', fresh: true, group: { slots: [5] } })
    expect((await stageChoose('sf', b.key, 2, 'ip')).result).toMatchObject({ kind: 'done', group: { slots: [5, 6] } })
    expect((await stageChoose('sf', a.key, 1, 'ip')).result).toMatchObject({ kind: 'done', fresh: false, group: { id: 2 } })
    // Same group id in another stage is a different group.
    expect((await stageChoose('pf', a.key, 2, 'ip')).result).toMatchObject({ kind: 'done', fresh: true, group: { slots: [5] } })
  })

  it('refuses picks while a stage is closed', async () => {
    await setup('pf', 1, 12, false)
    const t = await team('Closed Team', ['pf'])
    expect(await stageLookup('pf', t.key)).toMatchObject({ kind: 'closed' })
    expect((await stageChoose('pf', t.key, 1, 'ip')).result).toEqual({ kind: 'closed' })
    const s = sql()
    await s`update zenith.zls_stages set is_open = true where code = 'pf'`
    await s.end()
    expect((await stageChoose('pf', t.key, 1, 'ip')).result).toMatchObject({ kind: 'done' })
  })

  it('never exceeds capacity under simultaneous joins', async () => {
    await setup('pf', 3, 3)
    const teams = await Promise.all(Array.from({ length: 8 }, (_, i) => team(`Stage Racer ${i}`, ['pf'])))
    const results = (await Promise.all(teams.map((t) => stageChoose('pf', t.key, 3, 'ip')))).map((r) => r.result)
    expect(results.filter((r) => r.kind === 'done')).toHaveLength(3)
    expect(results.filter((r) => r.kind === 'full')).toHaveLength(5)
  })

  it('keeps a stage-only team out of the first round and the Qualifiers Round', async () => {
    const t = await team('Wildcard', ['sf'])
    expect((await qrLookup(t.key)).kind).toBe('not_qualified')
    const s = sql()
    await s`insert into zenith.zls_settings (id, is_open) values (true, true) on conflict (id) do update set is_open = true, closes_at = null`
    const [g] = await s<{ id: number }[]>`select id from zenith.zls_groups order by id limit 1`
    await s.end()
    if (g) expect((await choose(t.key, g.id, 'ip')).result).toEqual({ kind: 'closed' })
  })
})
