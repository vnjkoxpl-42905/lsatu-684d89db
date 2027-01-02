// The whole session on the real app: start, join, answer, show, cards, drops, refreshes, end, saved record.
import { room, checker, APP, PEOPLE, SHOTS } from './kit.mjs'
const { check, until, done } = checker()
const r = await room(), { backend: b } = r
const t = await r.person('joshua'), s = await r.person('casey')
const open = (p, path) => p.goto(APP + path, { waitUntil: 'domcontentloaded', timeout: 20000 })
const shot = (p, name) => p.screenshot({ path: SHOTS + name + '.png' })
const btn = (p, name, exact = true) => p.getByRole('button', { name, exact })
const row = (p, l) => p.locator('.q-row').nth('ABCDE'.indexOf(l))
const events = () => b.sql`select rev, side, body from live_events order by session_id, rev`
try {
  await Promise.all([open(s, '/classroom'), open(t, `/teacher/live/${PEOPLE.casey.id}`)])
  await t.locator('.live-find input').waitFor({ timeout: 25000 })
  check('no Join bar before a session starts', !(await s.locator('.live-join').count()))
  await t.locator('.live-find input').fill('PT101 S2 Q14')
  await until('question number search finds one question', async () => (await t.locator('.live-line').count()) === 1)
  await shot(t, '1-choose')
  // Line one up, then start with another.
  await t.locator('.live-find input').fill('pt102 s2 q3'); await t.getByRole('button', { name: /^Line up/ }).first().click()
  await t.locator('.live-find input').fill('PT101 S2 Q14')
  await until('search settles', async () => (await t.locator('.live-line b').first().innerText()).includes('Question 14'))
  // The student's page fails to ask once, just as the session starts.
  let missed = 0; await s.route(/rpc\/live_mine/, (r) => (missed++ ? r.fallback() : r.abort()))
  await t.locator('.live-line button').first().click()
  await t.locator('.q-row').first().waitFor()
  let q14; await until('he sees the answer before the student joins', async () => (q14 = (await t.locator('.live-known').innerText()).match(/Answer is ([A-E])/)?.[1]))
  await until('Join bar appears on the page the student has open, though its first question failed', async () => (await s.locator('.live-join').isVisible()) && missed > 1)
  await shot(s, '2-join-bar')
  await until('he sees Waiting to join', async () => (await t.locator('.live-here').innerText()).includes('Waiting to join'))
  const [live] = await Promise.all([s.context().waitForEvent('page'), s.locator('.live-go').click()])
  await live.locator('.q-row').first().waitFor({ timeout: 20000 })
  check('Join opens its own tab and leaves the other page alone', s.url().includes('/classroom') && live.url().endsWith('/live'))
  await until('each sees the other is there', async () => (await live.locator('.live-here').innerText()).includes('Joshua is here') && /Reading/.test(await t.locator('.live-here').innerText()))
  const stim = (p) => p.locator('.q-stim').innerText()
  check('same question on both', (await stim(live)) === (await stim(t)))
  await shot(live, '3-student'); await shot(t, '3-teacher')

  // Picks and cross-outs show on his side.
  const wrong = 'ABCDE'.split('').find((l) => l !== q14), other = 'ABCDE'.split('').filter((l) => l !== q14 && l !== wrong)[1]
  const pick = (p, l) => row(p, l).locator('.q-letter').click({ timeout: 2500 })
  await pick(live, wrong)
  await until('his bar shows the pick and that it is incorrect', async () => (await t.locator('.live-known strong').innerText()).replace(/\s+/g, ' ').includes(`${wrong}, incorrect`))
  await live.getByRole('button', { name: `Cross out choice ${other}` }).click()
  await until('cross-out reaches the database', async () => (await events()).some((e) => e.body.k === 'out' && e.body.l === other))
  await pick(t, q14).catch(() => {}); await t.waitForTimeout(200)
  check('he cannot change the answer by clicking a choice', !(await events()).some((e) => e.side === 't' && ['pick', 'out'].includes(e.body.k)))

  // The clock.
  await btn(t, 'Timer').click(); await btn(t, '1:30').click()
  const time = async (p) => { const m = (await p.locator('.q-top').innerText()).match(/(\d+):(\d\d)/); return m ? +m[1] * 60 + +m[2] : null }
  await until('timer shows on the student side', async () => { const x = await time(live); return x !== null && x > 80 && x <= 90 })
  check('clocks agree within a second', Math.abs((await time(live)) - (await time(t))) <= 1, [await time(live), await time(t)])
  await btn(t, 'Stop the clock').click()
  await until('student told the clock is stopped', async () => (await live.locator('.live-status').innerText()).includes('clock is stopped'))
  await btn(t, 'Start the clock').click()
  await until('student can work again', async () => !(await live.locator('.live-status').innerText()).includes('stopped'))

  // Highlighting, both directions.
  const mark = async (p, a, z) => { await p.getByRole('button', { name: /yellow/i }).first().click().catch(async () => { await p.getByRole('button', { name: /highlight|mark/i }).first().click(); await p.getByRole('button', { name: /yellow/i }).first().click() })
    const box = await p.locator('.q-stim').boundingBox(); await p.mouse.move(box.x + a, box.y + 14); await p.mouse.down(); await p.mouse.move(box.x + z, box.y + 14, { steps: 6 }); await p.mouse.up() }
  await mark(live, 6, 160)
  await until('student highlight shows on his page', async () => (await t.locator('.q-stim [data-highlight-id]').count()) > 0)
  await mark(t, 220, 330)
  await until('his highlight shows on the student page', async () => (await live.locator('.live-mark[data-by=t]').count()) === 1)
  await live.keyboard.press('Escape')

  // Submit; no result reaches the student until he shows it.
  await btn(live, 'Submit').click()
  await until('he sees Submitted', async () => (await t.locator('.live-here').innerText()).includes('Submitted'))
  check('student page shows no result', !(await live.locator('.q-verdict').allInnerTexts()).some((x) => /correct/i.test(x)) && !/incorrect|correct answer/i.test(await live.locator('.live-app').innerText()))
  await t.waitForTimeout(400)
  check('nothing sent to the student names the right answer', !b.log.some((l) => l.who === PEOPLE.casey.id && /correct/i.test(l.text)))
  await shot(live, '4-student-sent'); await shot(t, '4-teacher-sent')
  await btn(t, 'Show answer').click()
  await until('Show answer reaches the student', async () => /correct|answer/i.test((await live.locator('.q-row').allInnerTexts()).join(' ')) && (await live.locator('.q-verdict').count()) > 0)
  await shot(live, '5-student-shown')
  await btn(t, 'Try again').click()
  await until('try again clears the page for the student', async () => (await btn(live, 'Submit').isVisible()) && !(await live.locator('.q-verdict').allInnerTexts()).some((x) => /correct/i.test(x)))

  // Lost connection: the student keeps working, nothing is lost or doubled.
  await live.context().setOffline(true); b.cut()
  await pick(live, 'A'); await pick(live, 'B'); await pick(live, q14)
  await until('student is told the connection is lost', async () => (await live.locator('.live-status').innerText()).startsWith('Connection lost'), 12000)
  const before = (await events()).length
  await live.context().setOffline(false)
  await until('work done offline arrives in order', async () => (await events()).slice(before).filter((e) => e.body.k === 'pick').map((e) => e.body.l).join('').endsWith(`B${q14}`), 12000)
  await until('he sees the final pick', async () => (await t.locator('.live-known strong').innerText()).replace(/\s+/g, ' ').includes(`${q14}, correct`), 9000)
  await until('the notice goes away', async () => !(await live.locator('.live-status').innerText()).startsWith('Connection lost'))
  // Broadcasts dropped, sockets fine: the timed re-read catches up.
  b.state.mute = true
  await btn(live, 'Submit').click()
  await until('a missed broadcast is caught up', async () => (await t.locator('.live-here').innerText()).includes('Submitted'), 13000)
  b.state.mute = false
  // Refresh on each side.
  await Promise.all([live.reload({ waitUntil: 'domcontentloaded' }), t.reload({ waitUntil: 'domcontentloaded' })])
  await until('refresh brings both back to the same place', async () => (await live.locator('.live-sent').isVisible()) && (await t.locator('.live-here').innerText()).includes('Submitted'), 25000)
  await until('his refresh keeps the first answer', async () => (await t.locator('.live-known').innerText()).includes(`First ${wrong}, now ${q14}`))

  // Cards.
  await btn(t, 'Put a card on', false).click(); await t.locator('.live-pick .live-find input').fill('only if')
  await t.locator('.live-pick .live-line button').first().click()
  await until('card opens on the student side', () => live.locator('.live-side').isVisible())
  check('the stimulus stays in view beside the card', (await live.locator('.q-stim').boundingBox()).width > 200)
  check('the student cannot read the answers early', !/Correct code/.test(await live.locator('.live-side').innerText()) && !/Correct code/.test(await live.locator('.live-side').innerHTML()))
  await live.locator('.live-reply textarea').pressSequentially('gate open -> code', { delay: 25 })
  await until('he sees what the student writes', async () => (await t.locator('.live-reply output').innerText()) === 'gate open -> code')
  await btn(t, 'Show answer: Diagram').click()
  await until('one answer shows, the other stays closed', async () => (await live.locator('.live-answer').count()) === 1)
  await t.locator('.live-card-text .live-bit').first().click()
  await until('the matching piece lights up in the sentence and the diagram', async () => (await live.locator('.live-side [data-lit=true]').allInnerTexts()).join('|') === 'The gate opens|Gate opens')
  const dimmed = live.locator('.live-card-text .live-bit[data-dim=true]').first()
  await dimmed.evaluate(async el => Promise.allSettled(el.getAnimations().map(animation => animation.finished)))
  check('the rest of the sentence stays legible during a highlight', await dimmed.evaluate(el => Number(getComputedStyle(el).opacity) >= 0.7))
  await t.waitForTimeout(250); await shot(live, '6-student-card'); await shot(t, '6-teacher-card')
  await btn(t, 'Fill the page').click()
  await until('card fills the student page', async () => (await live.locator('.live-side').getAttribute('data-full')) === 'true')
  await btn(t, 'Put a card on', false).click(); await t.getByRole('button', { name: /^Your own example/ }).first().click()
  await t.locator('.live-own').waitFor(); await t.keyboard.type('Dogs bark only if they are awake.', { delay: 12 })
  await until('his own example shows as he types', async () => (await live.locator('.live-typed').innerText()) === 'Dogs bark only if they are awake.')
  await btn(t, 'Close card').click()
  await until('closing the card brings the choices back', async () => !(await live.locator('.live-side').count()) && (await live.locator('.q-row').first().isVisible()))

  // Next, lined up before the session began.
  await btn(t, 'Next question').click()
  await until('the lined-up question opens on both', async () => (await live.locator('.q-top').innerText()).includes('PrepTest 102') && (await t.locator('.q-top').innerText()).includes('PrepTest 102'))
  const startAt = await time(live)
  await btn(t, 'Put a card on', false).click(); await t.locator('.live-pick .live-line button').nth(2).click()
  await until('card stops the clock', async () => (await live.locator('.live-status').innerText()).includes('stopped'))
  const held = await time(live); await live.waitForTimeout(1600); check('the clock holds while a card is up', (await time(live)) === held && held >= startAt)
  await btn(t, 'Close card').click()
  await until('and starts again after', async () => (await time(live)) > held, 5000)
  await btn(t, 'Record an answer', false).click(); await btn(t, 'Casey said C').click()
  await until('an answer said aloud is recorded', async () => (await events()).some((e) => e.body.k === 'said' && e.body.l === 'C'))
  check('the student never sees his private actions', !b.log.some((l) => l.who === PEOPLE.casey.id && /"queue"|"note"/.test(l.text)))

  // End and read back.
  await btn(t, 'End session').click(); await t.getByRole('alertdialog').waitFor(); await t.getByRole('alertdialog').getByRole('button', { name: 'End session' }).click()
  await until('student sees Session ended', () => live.getByText('Session ended').isVisible())
  await t.locator('.live-record table').waitFor()
  await until('saved record has both answers', async () => { const x = (await t.locator('.live-record').innerText()).replace(/\s+/g, ' '); return x.includes('said aloud') && x.includes('gate open -> code') && x.includes('Dogs bark') })
  await btn(t, 'Marked page', false).first().click(); await t.locator('.live-shot .q-row').first().waitFor()
  check('marked page keeps both people’s highlights', (await t.locator('.live-shot [data-highlight-id]').count()) > 0 && (await t.locator('.live-shot .live-mark[data-by=t]').count()) > 0)
  await t.locator('.live-note textarea').fill('Stem first next time.'); await t.keyboard.press('Tab')
  await until('his note saves after the session', async () => (await events()).some((e) => e.body.k === 'note'))
  await shot(t, '7-saved')
  await until('Join bar is gone', async () => !(await s.locator('.live-join').count()), 8000)
  // The student's page in the teacher's dashboard.
  await open(t, `/teacher/students/${PEOPLE.casey.id}/work`)
  await until('the session is listed on the student Work page', () => t.getByRole('region', { name: 'Live sessions' }).getByRole('button').first().isVisible(), 20000)
  await t.getByRole('region', { name: 'Live sessions' }).getByRole('button').first().click()
  await until('and opens to the same record, with his note', async () => { const x = await t.locator('.live-record').innerText(); return x.includes('PrepTest 101') && x.includes('gate open -> code') }, 15000)
  await btn(t, 'Marked page', false).first().click(); await until('note is there', () => t.locator('.live-note').getByText('Stem first next time.').isVisible())
  await shot(t, '8-dossier')
  if (!process.env.SMALL) {
    check('Start live session is on the test student', await t.getByRole('link', { name: 'Start live session' }).isVisible())
    await open(t, `/teacher/students/${PEOPLE.drew.id}/work`); await btn(t, 'Assign work', false).first().waitFor({ timeout: 15000 })
    check('and on nobody else', !(await t.getByRole('link', { name: 'Start live session' }).count()))
  }
  const all = await b.sql`select rev, cid from live_events order by rev`
  check('every action saved once, in order', all.every((e, i) => Number(e.rev) === i + 1) && new Set(all.map((e) => e.cid)).size === all.length)
  check('attempts untouched', (await b.sql`select count(*)::int n from attempts`)[0].n === 1)
} catch (e) { check('ran to the end: ' + e.message.split('\n').slice(0, 3).join(' '), false); await shot(t, 'err-t'); for (const [i, p] of s.context().pages().entries()) await shot(p, 'err-s' + i) }
console.log('page errors', r.faults.slice(0, 8), 'blocked', [...r.outside])
await r.stop(); process.exit(done() ? 1 : 0)
