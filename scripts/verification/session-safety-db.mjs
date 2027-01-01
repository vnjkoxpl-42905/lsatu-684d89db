// Local-only acceptance checks for the inactive 0065 safety proposal.
// startDb creates a uniquely named throwaway database and applies 0062-0064 unchanged.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PEOPLE, startDb } from '../../e2e/live-session/backend.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const migrations = ['0062_live_session.sql', '0063_live_ink.sql', '0064_live_board.sql']
const digest = (name) => createHash('sha256').update(readFileSync(path.join(root, 'drizzle/migrations', name))).digest('hex')
const before = migrations.map(digest)
const db = await startDb(55_833)
let checks = 0
const ok = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++ }
const no = async (work, code) => { await assert.rejects(work, (error) => { assert.equal(error.code, code, error.message); return true }); checks++ }
const rpc = async (who, fn, ...args) => (await db.as(who?.id, (t) => t.unsafe(
  `select to_jsonb(public.${fn}(${args.map((_, i) => `$${i + 1}`).join(',')})) v`,
  args.map((arg) => (typeof arg === 'object' && arg ? t.json(arg) : arg)),
)))[0].v
const ev = (k, body = {}) => ({ cid: randomUUID(), ago: 0, body: { k, ...body } })
const act = (who, id, ...events) => rpc(who, 'live_act', id, events)

try {
  await db.sql.unsafe(readFileSync(path.join(root, 'drizzle/proposals/0065_live_session_safety.sql'), 'utf8'))

  const attemptBefore = await db.sql`select * from attempts`
  await no(rpc(null, 'live_history'), '42501')
  await no(rpc(PEOPLE.other, 'live_history'), '42501')

  // Fresh waiting sessions remain open and absent from the student history list.
  const waiting = await rpc(PEOPLE.joshua, 'live_start', PEOPLE.casey.id)
  ok(await rpc(PEOPLE.casey, 'live_mine'), { id: waiting, status: 'waiting' })
  ok(await rpc(PEOPLE.casey, 'live_history'), [])
  ok((await rpc(PEOPLE.joshua, 'live_start', PEOPLE.casey.id)), waiting, 'same teacher/student start stays idempotent')
  await no(rpc(PEOPLE.other, 'live_start', PEOPLE.casey.id), '55000')

  // Waiting timeout is conservative, produces a numbered server end, and stays out of joined history.
  await db.sql`update live_sessions set created_at = now() - interval '61 minutes' where id = ${waiting}`
  ok(await rpc(PEOPLE.casey, 'live_mine'), null)
  const waitingState = await rpc(PEOPLE.joshua, 'live_state', waiting, 0)
  ok(waitingState.status, 'ended')
  ok(waitingState.rows.at(-1).body, { k: 'end' })
  ok(waitingState.rows.at(-1).rev, waitingState.rev)
  ok(await rpc(PEOPLE.casey, 'live_history'), [])
  await no(act(PEOPLE.casey, waiting, ev('pick', { l: 'A' })), '55000')

  // A joined stale session keeps its old actions, saves the whiteboard, and appears in own history.
  const old = await rpc(PEOPLE.joshua, 'live_start', PEOPLE.casey.id)
  await act(PEOPLE.casey, old, ev('join'))
  const drawing = { id: 'safety-board-1', type: 'freedraw', version: 1, versionNonce: 1, x: 10, y: 20 }
  await act(PEOPLE.joshua, old, ev('note', { text: 'teacher-only safety note' }), ev('board', { on: true }), ev('els', { els: [drawing] }))
  await db.sql`update live_sessions set created_at = now() - interval '5 hours', joined_at = now() - interval '4 hours 1 minute' where id = ${old}`
  await db.sql`update live_events set at = now() - interval '4 hours 1 minute' where session_id = ${old}`
  // A laptop waking from sleep may write before the first read. Closure must commit
  // even though the attempted edit cannot be applied to a closed room.
  const late = await act(PEOPLE.casey, old, ev('pick', { l: 'D' }))
  ok(late.closed, true)
  ok(late.rows, [])
  ok((await db.sql`select status from live_sessions where id = ${old}`)[0].status, 'ended')
  ok((await db.sql`select count(*)::int n from live_events where session_id = ${old} and body->>'k' = 'pick'`)[0].n, 0)
  const oldState = await rpc(PEOPLE.joshua, 'live_state', old, 0)
  ok(oldState.status, 'ended')
  ok(oldState.rows.slice(0, 4).map((row) => row.body.k), ['join', 'note', 'board', 'els'])
  ok(oldState.rows.at(-1).body, { k: 'end' })
  ok((await db.sql`select id, student_id, created_by from smartboard_sessions where id = ${old}`)[0], {
    id: old, student_id: PEOPLE.casey.id, created_by: PEOPLE.joshua.id,
  })
  const history = await rpc(PEOPLE.casey, 'live_history')
  ok(history.map((row) => row.id), [old])
  assert(!JSON.stringify(history).includes('els')); checks++
  const studentEnded = await rpc(PEOPLE.casey, 'live_state', old, 0)
  assert(!JSON.stringify(studentEnded).includes('teacher-only safety note')); checks++

  // A healthy joined session remains readable and cannot be stolen or replaced.
  const fresh = await rpc(PEOPLE.other, 'live_start', PEOPLE.drew.id)
  await act(PEOPLE.drew, fresh, ev('join'))
  ok((await rpc(PEOPLE.drew, 'live_state', fresh, 0)).status, 'live')
  await no(rpc(PEOPLE.joshua, 'live_state', fresh, 0), '42501')
  await no(act(PEOPLE.joshua, fresh, ev('end')), '42501')

  // Teacher raw reads are restricted to sessions they own, including after ending.
  ok((await db.as(PEOPLE.joshua.id, (t) => t`select id from live_sessions order by id`)).map((r) => r.id).sort(), [waiting, old].sort())
  ok((await db.as(PEOPLE.other.id, (t) => t`select id from live_sessions order by id`)).map((r) => r.id), [fresh])
  ok((await db.as(PEOPLE.other.id, (t) => t`select session_id from live_events where session_id = ${old}`)).length, 0)
  await no(db.as(null, (t) => t`select * from live_sessions`), '42501')

  // Two simultaneous starts for the same teacher produce one open session.
  await act(PEOPLE.other, fresh, ev('end'))
  const concurrent = await Promise.allSettled([
    rpc(PEOPLE.joshua, 'live_start', PEOPLE.casey.id),
    rpc(PEOPLE.joshua, 'live_start', PEOPLE.drew.id),
  ])
  ok(concurrent.filter((r) => r.status === 'fulfilled').length, 1)
  const failed = concurrent.find((r) => r.status === 'rejected')
  assert(failed && ['55000', '23505'].includes(failed.reason.code), 'second concurrent teacher start is rejected'); checks++
  ok((await db.sql`select count(*)::int n from live_sessions where teacher_id = ${PEOPLE.joshua.id} and status <> 'ended'`)[0].n, 1)

  // Archived students lose discovery and the narrow history RPC, while all prior work remains.
  await db.sql`update profiles set archived_at = now() where class_id = ${PEOPLE.casey.id}`
  await no(rpc(PEOPLE.casey, 'live_history'), '42501')
  ok(await rpc(PEOPLE.casey, 'live_mine'), null)
  ok(await db.sql`select * from attempts`, attemptBefore)
  ok(migrations.map(digest), before, 'the proposal leaves deployed migrations unchanged')
  console.log(`PASS ${checks} safety checks`)
} finally {
  await db.stop()
}
