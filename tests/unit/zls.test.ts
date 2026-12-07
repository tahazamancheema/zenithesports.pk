import { describe, expect, it } from 'vitest'
import { choose, hashKey, lookup, normalizeKey } from '@/server/services/zls'
import { sql } from './support/fixtures'

let teamSeq = 900_000
async function team(name: string) {
  const id = teamSeq++
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const body = Array.from({ length: 8 }, () => A[Math.floor(Math.random() * A.length)]).join('')
  const canonical = normalizeKey(body)!
  const s = sql()
  await s`insert into zenith.zls_teams (id, team_name, key_hash) values (${id}, ${name}, ${hashKey(canonical)})`
  await s.end()
  return { id, key: canonical }
}

async function setup(capacity = 10) {
  const s = sql()
  await s`insert into zenith.zls_settings (id, is_open) values (true, true) on conflict (id) do update set is_open = true, closes_at = null`
  await s`
    insert into zenith.zls_groups (id, name, schedule_label, whatsapp_url, capacity)
    values (98, 'Group X', 'Sat 8 PM', 'https://chat.whatsapp.com/TestX', ${capacity}),
           (99, 'Group Y', 'Sun 8 PM', 'https://chat.whatsapp.com/TestY', ${capacity})
    on conflict (id) do nothing
  `
  await s.end()
}

describe('Zenith Legion Series group portal', () => {
  it('normalises keys however they are typed', () => {
    expect(normalizeKey('zls-ab2c-3def')).toBe('ZLS-AB2C-3DEF')
    expect(normalizeKey(' ZLS AB2C 3DEF ')).toBe('ZLS-AB2C-3DEF')
    expect(normalizeKey('ab2c3def')).toBe('ZLS-AB2C-3DEF')
    expect(normalizeKey('ZLS-AB2C-3DE')).toBeNull()
    expect(normalizeKey('ZLS-AB0C-3DEF')).toBeNull()
  })

  it('lets a team choose once, then only ever shows that group', async () => {
    await setup()
    const t = await team('Alpha')
    const before = await lookup(t.key)
    expect(before.kind).toBe('pick')
    const first = (await choose(t.key, 98, 'ip')).result
    expect(first).toMatchObject({ kind: 'done', fresh: true, group: { id: 98, whatsappUrl: 'https://chat.whatsapp.com/TestX' } })
    const second = (await choose(t.key, 99, 'ip')).result
    expect(second).toMatchObject({ kind: 'done', fresh: false, group: { id: 98 } })
    expect(await lookup(t.key)).toMatchObject({ kind: 'chosen', group: { id: 98 } })
  })

  it('rejects unknown keys and never reveals WhatsApp links before a choice', async () => {
    await setup()
    expect(await lookup('ZLS-ZZZZ-ZZZZ')).toEqual({ kind: 'invalid' })
    const t = await team('Bravo')
    const r = await lookup(t.key)
    expect(JSON.stringify(r)).not.toContain('chat.whatsapp.com')
  })

  it('never lets a group exceed its capacity, even under simultaneous joins', async () => {
    const s = sql()
    await s`insert into zenith.zls_settings (id, is_open) values (true, true) on conflict (id) do update set is_open = true`
    await s`insert into zenith.zls_groups (id, name, schedule_label, whatsapp_url, capacity) values (97, 'Group Z', 'Mon', 'https://chat.whatsapp.com/TestZ', 3)`
    await s.end()
    const teams = await Promise.all(Array.from({ length: 8 }, (_, i) => team(`Racer ${i}`)))
    const results = (await Promise.all(teams.map((t) => choose(t.key, 97, 'ip')))).map((r) => r.result)
    expect(results.filter((r) => r.kind === 'done')).toHaveLength(3)
    expect(results.filter((r) => r.kind === 'full')).toHaveLength(5)
    const c = sql()
    const [g] = await c<{ teamCount: number; n: number }[]>`
      select team_count, (select count(*)::int from zenith.zls_teams where group_id = 97) as n from zenith.zls_groups where id = 97
    `
    await c.end()
    expect(g).toEqual({ teamCount: 3, n: 3 })
  })

  it('blocks changing a chosen group directly in the database without the staff override', async () => {
    await setup()
    const t = await team('Charlie')
    await choose(t.key, 99, 'ip')
    const s = sql()
    await expect(s`update zenith.zls_teams set group_id = 98 where id = ${t.id}`).rejects.toThrow(/zls_locked/)
    await expect(s`update zenith.zls_groups set team_count = 0 where id = 99`).rejects.toThrow(/automatically/)
    await s.end()
  })

  it('refuses new choices while closed, but still shows an existing choice', async () => {
    await setup()
    const done = await team('Delta')
    await choose(done.key, 98, 'ip')
    const waiting = await team('Echo')
    const s = sql()
    await s`update zenith.zls_settings set is_open = false`
    try {
      expect((await choose(waiting.key, 98, 'ip')).result).toEqual({ kind: 'closed' })
      expect(await lookup(waiting.key)).toMatchObject({ kind: 'closed' })
      expect(await lookup(done.key)).toMatchObject({ kind: 'chosen', group: { id: 98 } })
    } finally {
      await s`update zenith.zls_settings set is_open = true`
      await s.end()
    }
  })

  it('shows every group roster before choosing, and only the own group after', async () => {
    await setup()
    const a = await team('Roster A')
    const b = await team('Roster B')
    await choose(a.key, 98, 'ip')
    const before = await lookup(b.key)
    expect(before.kind).toBe('pick')
    if (before.kind !== 'pick') return
    expect(before.groups.find((g) => g.id === 98)?.teams).toContain('Roster A')
    await choose(b.key, 99, 'ip')
    const after = await lookup(b.key)
    expect(after.kind).toBe('chosen')
    if (after.kind !== 'chosen') return
    expect(after.group.teams).toContain('Roster B')
    expect(after.group.teams).not.toContain('Roster A')
    expect(JSON.stringify(after)).not.toContain('"groups"')
  })
})
