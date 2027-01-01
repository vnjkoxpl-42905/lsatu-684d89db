// Runs migrations 0062 and 0063 on a throwaway Postgres and checks who can start, join, act in and read a live session.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { PEOPLE, startDb } from '../../e2e/live-session/backend.mjs'
const { joshua, casey, drew, gone, other } = PEOPLE
const db = await startDb(55472); let checks = 0
const ok = (a, b, what) => { assert.deepEqual(a, b, what); checks++ }
const rpc = async (who, fn, ...args) => (await db.as(who?.id, (t) => t.unsafe(`select to_jsonb(public.${fn}(${args.map((_, i) => `$${i + 1}`).join(',')})) v`, args.map((a) => (typeof a === 'object' && a ? t.json(a) : a)))))[0].v
const no = async (work, code) => { await assert.rejects(work, (e) => { assert.equal(e.code, code, e.message); return true }); checks++ }
const ev = (k, more = {}, extra = {}) => ({ cid: randomUUID(), ago: 0, body: { k, ...more }, ...extra })
const act = (who, s, ...e) => rpc(who, 'live_act', s, e)
try {
  const before = await db.sql`select * from attempts`
  await no(rpc(casey, 'live_start', drew.id), '42501'); await no(rpc(null, 'live_start', casey.id), '42501')
  await no(rpc(joshua, 'live_start', gone.id), '22023'); await no(rpc(joshua, 'live_start', joshua.id), '22023')
  const s = await rpc(joshua, 'live_start', casey.id)
  ok(await rpc(joshua, 'live_start', casey.id), s, 'a second start reopens the same session')
  await no(rpc(other, 'live_start', casey.id), '55000')
  ok((await rpc(casey, 'live_mine')).id, s); ok(await rpc(drew, 'live_mine'), null); ok(await rpc(joshua, 'live_mine'), null)
  for (const who of [drew, other, gone]) { await no(rpc(who, 'live_state', s, 0), '42501'); await no(act(who, s, ev('pick', { l: 'A' })), '42501') }
  // Actions, numbering, repeats
  const pick = ev('pick', { l: 'B' })
  await act(joshua, s, ev('open', { qid: 'PT1-S1-Q1' }), ev('note', { text: 'secret note' }), ev('queue', { list: ['secret-queue'] }))
  await act(casey, s, ev('join')); ok((await act(casey, s, ev('join'))).rows, [], 'joining again adds nothing')
  const first = await act(casey, s, pick), again = await act(casey, s, pick)
  ok(again.rows, first.rows, 'a repeated send is saved once'); ok(again.rev, first.rev)
  for (const k of ['show', 'open', 'said', 'end', 'note', 'card', 'row', 'nonsense']) await no(act(casey, s, ev(k)), '22023')
  for (const k of ['pick', 'join', 'reply', 'send']) await no(act(joshua, s, ev(k)), '22023')
  await no(act(casey, s, ev('reply', { text: 'x'.repeat(9000) })), '22023'); await no(rpc(casey, 'live_act', s, []), '22023')
  await no(rpc(casey, 'live_act', s, Array.from({ length: 21 }, () => ev('flag'))), '22023')
  // A refused action in a batch saves none of the batch
  const at = (await rpc(joshua, 'live_state', s, 0)).rev
  await no(act(casey, s, ev('flag'), ev('show', { on: true })), '22023'); ok((await rpc(joshua, 'live_state', s, 0)).rev, at)
  // What the student can see
  const hers = await rpc(casey, 'live_state', s, 0), his = await rpc(joshua, 'live_state', s, 0)
  assert(!/secret/.test(JSON.stringify(hers))); checks++; assert(/secret note/.test(JSON.stringify(his))); checks++
  ok(hers.rows.map((r) => r.rev), his.rows.map((r) => r.rev), 'no holes in the numbering'); ok(hers.rows.map((r) => r.rev), [1, 2, 3, 4, 5])
  const sent = await db.sql`select payload::text p from realtime.messages where topic like 'live:%'`; assert(sent.length && !sent.some((m) => /secret/.test(m.p))); checks++
  ok((await rpc(casey, 'live_state', s, 4)).rows.length, 1, 'a laptop can ask for only what it missed')
  // Tables
  ok((await db.as(casey.id, (t) => t`select * from live_sessions`)).length, 0); ok((await db.as(casey.id, (t) => t`select * from live_events`)).length, 0)
  ok((await db.as(joshua.id, (t) => t`select * from live_sessions`)).length, 1); await no(db.as(null, (t) => t`select * from live_sessions`), '42501')
  for (const who of [joshua, casey]) { await no(db.as(who.id, (t) => t`insert into live_events values (${s}, 99, gen_random_uuid(), 't', now(), '{}')`), '42501'); await no(db.as(who.id, (t) => t`update live_sessions set status = 'ended'`), '42501'); await no(db.as(who.id, (t) => t`delete from live_events`), '42501') }
  // Channels
  const join = (who, topic, ext) => db.as(who?.id, async (t) => { await t`select set_config('realtime.topic', ${topic}, true)`; return t`insert into realtime.messages(topic, extension) values (${topic}, ${ext})` })
  const reads = async (who, topic) => (await db.as(who.id, async (t) => { await t`select set_config('realtime.topic', ${topic}, true)`; return t`select 1 from realtime.messages` })).length > 0
  ok([await reads(casey, `live:${s}`), await reads(joshua, `live:${s}`), await reads(drew, `live:${s}`), await reads(other, `live:${s}`), await reads(casey, 'live:nonsense'), await reads(casey, 'live:' + randomUUID())], [true, true, false, false, false, false])
  ok([await reads(casey, `user:${casey.id}`), await reads(casey, `user:${drew.id}`)], [true, false], 'the existing user channel rule still holds')
  await join(casey, `live:${s}`, 'presence'); checks++
  await no(join(casey, `live:${s}`, 'broadcast'), '42501'); await no(join(drew, `live:${s}`, 'presence'), '42501')
  // The unsaved channel: both people in the session and nobody else, and it never opens the saved one
  ok([await reads(casey, `ink:${s}`), await reads(joshua, `ink:${s}`), await reads(drew, `ink:${s}`), await reads(other, `ink:${s}`), await reads(casey, 'ink:nonsense'), await reads(casey, `ink:${randomUUID()}`)], [true, true, false, false, false, false])
  await join(casey, `ink:${s}`, 'broadcast'); await join(joshua, `ink:${s}`, 'broadcast'); checks += 2
  for (const who of [drew, other, gone]) await no(join(who, `ink:${s}`, 'broadcast'), '42501')
  await no(join(casey, `ink:${s}`, 'presence'), '42501'); await no(join(casey, 'ink:nonsense', 'broadcast'), '42501'); await no(join(casey, `live:${s}`, 'broadcast'), '42501')
  // Time: kept by the server, allows for work done offline, never runs backwards
  const old = (await act(casey, s, ev('flag', {}, { ago: 1e12 }))).rows[0].at, last = first.rows[0].at; assert(old >= last); checks++
  // Both sides at once: every action saved, numbered without holes
  await Promise.all(Array.from({ length: 40 }, (_, i) => act(i % 2 ? casey : joshua, s, ev('ink', { i }))))
  const all = (await rpc(joshua, 'live_state', s, 0)).rows; ok(all.map((r) => r.rev), all.map((_, i) => i + 1)); ok(all.filter((r) => r.body.k === 'ink').length, 40)
  ok(all.every((r, i) => !i || r.at >= all[i - 1].at), true, 'time is in order')
  // End
  await act(joshua, s, ev('end')); ok(await rpc(casey, 'live_mine'), null)
  await no(act(casey, s, ev('pick', { l: 'C' })), '55000'); await no(act(joshua, s, ev('open', { qid: 'x' })), '55000'); await act(joshua, s, ev('note', { text: 'after' })); checks++
  ok([await reads(casey, `live:${s}`), await reads(casey, `ink:${s}`)], [false, false]); await no(join(casey, `ink:${s}`, 'broadcast'), '42501'); const s2 = await rpc(joshua, 'live_start', casey.id); assert.notEqual(s2, s); checks++
  await db.sql`update profiles set archived_at = now() where class_id = ${casey.id}`; ok(await rpc(casey, 'live_mine'), null); await no(rpc(casey, 'live_state', s2, 0), '42501')
  ok(await db.sql`select * from attempts`, before, 'existing work is untouched')
  console.log(`PASS ${checks} checks`)
} finally { await db.stop() }
