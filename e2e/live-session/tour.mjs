// Every moment of a session, photographed on both laptops, and how each change of screen arrives.
//   SMALL=1 OUT=before node e2e/live-session/tour.mjs [dark]
import { mkdirSync, writeFileSync } from 'node:fs'
import { room, APP, PEOPLE, SHOTS } from './kit.mjs'
const scheme = process.argv[2] ?? 'light', OUT = `${SHOTS}../tour/${process.env.OUT ?? 'before'}-${scheme}/`; mkdirSync(OUT, { recursive: true })
const r = await room({ scheme }), t = await r.person('joshua', { width: 1440, height: 900 }), s0 = await r.person('casey', { width: 1366, height: 768 })
let s = s0, n = 0, stopped = false; const report = []
const open = (p, path) => p.goto(APP + path, { waitUntil: 'domcontentloaded', timeout: 20000 })
const b = (p, name, exact = true) => p.getByRole('button', { name, exact }).first()
const shot = async (name, wait = 650) => { await t.waitForTimeout(wait); const k = String(++n).padStart(2, '0'); await Promise.all([t.screenshot({ path: `${OUT}${k}-${name}-teacher.png` }), s.screenshot({ path: `${OUT}${k}-${name}-student.png` })]) }
// An ordinary home connection, so a wait that a student would see is seen here.
for (const p of [t, s0]) { const c = await p.context().newCDPSession(p); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 70, downloadThroughput: 1.5e6, uploadThroughput: 6e5 }) }
/** Notes what is on the page in every frame, and keeps each change. */
const film = (p) => p.evaluate(() => {
  const f = { at: performance.now(), log: [], run: true }; window.__film = f
  const see = () => { const q = (x) => document.querySelector(x), seen = [q('.live-load')?.innerText ? `WAIT "${q('.live-load').innerText}"` : '', q('.q-row') ? 'question' : '', q('.live-side') ? 'panel' : '', q('.excalidraw') ? 'board' : '', q('.q-title')?.innerText ?? ''].filter(Boolean).join(' | ') || 'blank'; if (f.log.at(-1)?.[1] !== seen) f.log.push([Math.round(performance.now() - f.at), seen]); if (f.run) requestAnimationFrame(see) }
  see() })
const cut = (p) => p.evaluate(() => { window.__film.run = false; return window.__film.log })
const change = async (name, act, ready) => { await Promise.all([film(t), film(s)]); await act(); await ready(); await t.waitForTimeout(900); report.push({ name, teacher: await cut(t), student: await cut(s) }) }
const item = (text) => () => s.waitForFunction((x) => document.querySelector('.q-title')?.textContent.includes(x) && document.querySelector('.q-row'), text, { timeout: 15000 })
const find = async (text) => { const f = t.locator('.live-find input').last(); await f.fill(text); await t.waitForTimeout(900) }
const line = () => t.locator('.live-line button').first()
try {
  await Promise.all([open(s0, '/classroom'), open(t, `/teacher/live/${PEOPLE.casey.id}`)]); await t.locator('.live-find input').waitFor({ timeout: 25000 }); await t.waitForTimeout(1200); await shot('lobby')
  await find('PT102 S2 Q3'); await t.getByRole('button', { name: /^Line up/ }).first().click(); await find('PT101 S2 Q14'); await shot('lobby-found')
  await film(t); await line().click(); await t.locator('.q-row').first().waitFor(); await t.waitForTimeout(900); report.push({ name: 'start the session', teacher: await cut(t) })
  await s0.locator('.live-join').waitFor({ timeout: 15000 }); await shot('join-bar')
  const at = Date.now(), [live] = await Promise.all([s0.context().waitForEvent('page'), s0.locator('.live-go').click()]); s = live; await live.setViewportSize({ width: 1366, height: 768 }); await live.locator('.q-row').first().waitFor({ timeout: 20000 }); report.push({ name: 'Join to question', ms: Date.now() - at }); await shot('question')
  await b(t, 'Timer').click(); await shot('timer-menu', 350); await b(t, '1:30').click(); await b(t, 'Record an answer', false).click(); await shot('said-aloud-menu', 350); await t.keyboard.press('Escape')
  const box = await t.locator('.q-stim').boundingBox(), run = async (x1, x2, y) => { await t.mouse.move(box.x + x1, box.y + y); await t.mouse.down(); await t.mouse.move(box.x + x2, box.y + y + 2, { steps: 8 }); await t.mouse.up() }
  await b(t, 'Pen').click(); await run(90, 260, 24); await b(t, 'Arrow').click(); await run(200, 560, 56); await b(t, 'Write on the page').click(); await t.mouse.click(box.x + 120, box.y + 300); await t.keyboard.type('what changed?'); await t.keyboard.press('Enter'); await shot('marks')
  await b(t, 'Light up a sentence or choice').click(); await t.mouse.click(box.x + 80, box.y + 12); await shot('lit'); await b(t, 'Light up a sentence or choice').click()
  await s.getByRole('button', { name: 'Cross out choice C' }).click(); await s.locator('.q-letter').nth(1).click(); await shot('picked'); await b(s, 'Submit').click(); await shot('submitted')
  await b(t, 'Show answer').click(); await shot('answer'); if (await b(t, 'Show explanations').isVisible().catch(() => false)) { await b(t, 'Show explanations').click(); await shot('explanations') }
  await b(t, 'Put a card on', false).click(); await shot('cards-menu', 350); await find('only if'); await change('send a card', () => line().click(), () => s.locator('.live-side').waitFor()); await s.locator('.live-reply textarea').fill('Gate opens, so correct code'); await b(t, 'Show answer: Diagram').click(); await t.locator('button.live-bit').first().click(); await shot('card'); await b(t, 'Close card').click()
  await change('open the whiteboard', () => b(t, 'Whiteboard').click(), () => s.locator('.excalidraw').waitFor({ timeout: 20000 })); await shot('whiteboard', 1200); await change('close the whiteboard', () => b(t, 'Whiteboard').click(), () => s.locator('.live-side').waitFor({ state: 'detached' }))
  await change('next question', () => b(t, 'Next question').click(), item('PrepTest 102')); await shot('next-question')
  await b(t, 'Put a question on', false).click(); await shot('questions-menu', 350); await b(t, 'Reading Comprehension').click(); await t.waitForTimeout(1500); await find('PT101 S1 P1'); await shot('passage-menu', 200); await change('send a passage', () => line().click(), () => s.locator('.rc-passage-text').waitFor({ timeout: 20000 })); await shot('passage')
  await change('next passage question', () => b(t, 'Next question').click(), item('Question 2')); await shot('passage-next')
  await b(t, 'Stop the clock').click(); await shot('clock-stopped'); await b(t, 'Start the clock').click()
  await b(t, 'End session').click(); await shot('end-dialog', 400); await t.getByRole('alertdialog').getByRole('button', { name: 'End session' }).click(); await t.locator('.live-record table').waitFor(); await shot('ended')
  await open(s, '/live'); await shot('student-nothing-on', 1500)
} catch (e) { stopped = true; console.log('STOPPED', e.message.split('\n').slice(0, 2).join(' ')); await shot('stopped') }
writeFileSync(OUT + 'changes.json', JSON.stringify(report, null, 1)); for (const x of report) console.log(x.name, x.ms ?? '', '\n  teacher', JSON.stringify(x.teacher), '\n  student', JSON.stringify(x.student)); console.log('shots', n, 'errors', r.faults)
const failed = stopped || r.faults.length > 0
setTimeout(() => process.exit(1), 6000).unref(); await r.stop(); process.exit(failed ? 1 : 0)
