// The whiteboard from both sides, in windows of different sizes. PART=draw (the default) is drawing and templates;
// PART=keep is a lost connection, a refresh and cards; PART=after is the board he keeps once the session ends.
import { room, checker, APP, PEOPLE, SHOTS } from './kit.mjs'
const PART = process.env.PART ?? 'draw', { check, until, done } = checker(), scheme = process.argv[2] ?? 'light', r = await room({ scheme }), { backend: b } = r
const t = await r.person('joshua', { width: 1440, height: 900 }), s = await r.person('casey', { width: 1280, height: 660 })
const open = (p, path) => p.goto(APP + path, { waitUntil: 'domcontentloaded', timeout: 20000 }), pause = (ms) => t.waitForTimeout(ms)
const btn = (p, name, exact = true) => p.getByRole('button', { name, exact }), shot = (p, name) => p.screenshot({ path: `${SHOTS}b-${name}-${PART}-${scheme}.png` })
const board = (p) => p.locator('.live-board'), events = (k = 'els') => b.sql`select side, body from live_events where body->>'k' = ${k} order by rev`
/** The whiteboard library itself, to read what this person sees. */
const app = (p, fn) => p.evaluate(`(() => { const el = document.querySelector('.excalidraw-container') ?? document.querySelector('.excalidraw'); if (!el) return null; let f = el[Object.keys(el).find((k) => k.startsWith('__reactFiber'))]; while (f && !f.stateNode?.scene) f = f.return; return f ? (${fn})(f.stateNode) : null })()`)
const list = (p) => app(p, `(a) => a.scene.getNonDeletedElements().map((e) => ({ id: e.id, type: e.type, x: Math.round(e.x), y: Math.round(e.y), w: Math.round(e.width), h: Math.round(e.height), text: e.text, color: e.strokeColor, v: e.version }))`)
const view = (p) => app(p, `(a) => { const s = a.state, z = s.zoom.value; return { x: -s.scrollX, y: -s.scrollY, w: s.width / z, h: s.height / z } }`)
const same = (name, n, ms) => until(name, async () => { const [x, y] = [await list(t), await list(s)]; return x?.length === n && JSON.stringify(x) === JSON.stringify(y) }, ms)
const canvas = async (p) => { const c = await p.locator('.live-canvas .excalidraw').first().boundingBox(); return (x, y) => [c.x + c.width * x, c.y + c.height * y] }
const draw = async (p, pts, hold) => { const at = await canvas(p); await p.mouse.move(...at(...pts[0])); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...at(...q), { steps: 8 }); if (hold) await hold(); await p.mouse.up() }
/** The student sees everything the teacher sees. */
const rect = async () => { const [x, y] = [await view(t), await view(s)]; return y.x <= x.x + 1 && y.y <= x.y + 1 && y.x + y.w >= x.x + x.w - 1 && y.y + y.h >= x.y + x.h - 1 }
const key = (p, k) => p.keyboard.press(k), tool = (p, name) => board(p).locator(`[data-testid=toolbar-${name}]`).click({ force: true })
const faults = () => r.faults.filter((x) => !/Failed to load font|useHubStudents/.test(x))
const shown = (x) => x.evaluate((el) => { const c = el.getBoundingClientRect(); return [c.left, c.width] })
try {
  if (PART === 'alone') {
    // No question open: the board has the whole page.
    await Promise.all([open(s, '/live'), open(t, `/teacher/live/${PEOPLE.casey.id}`)]); await btn(t, 'Cards').click(); await t.locator('.live-list button, .live-line button').first().click(); await s.locator('.live-card-body').waitFor({ timeout: 20000 })
    await btn(t, 'Whiteboard').click(); await Promise.all([t, s].map((p) => p.locator('.live-canvas canvas').first().waitFor({ timeout: 15000 })))
    check('it fills the page on both', (await shown(board(t)))[0] < 5 && (await shown(board(s)))[0] < 5); await shot(t, 'teacher'); await shot(s, 'student'); check('with no question to go back to', !(await btn(t, 'Fill the page').count()) && !(await btn(t, 'Show the question beside the board').count()))
    // One stroke of about 25 seconds, far longer than any other action. (At about a minute the library itself gives out.)
    const at = await canvas(s); await s.mouse.move(...at(.5, .5)); await s.mouse.down(); for (let i = 0; i < 18; i++) await s.mouse.move(...at(.5 + .3 * Math.cos(i), .55 + .3 * Math.sin(i * 1.3)), { steps: 90 }); await s.mouse.up()
    await same('a very long scribble arrives', 1, 10000); await until('and is saved whole', async () => (await events())[0]?.body.els[0].points.length > 1200); await pause(300)
    const near = (p) => app(p, '(a) => { const q = a.scene.getNonDeletedElements()[0].points; return q[q.length - 1].map(Math.round) }'); check('ending where she ended it', JSON.stringify(await near(t)) === JSON.stringify(await near(s)))
    await tool(t, 'eraser'); await draw(t, [[.3, .55], [.8, .55]]); await same('he can erase hers', 0); await btn(t, 'Close whiteboard').click(); await until('closing it leaves her waiting', () => s.getByText('Joshua is choosing the first question').isVisible())
    await btn(t, 'Whiteboard').click(); await until('it opens again', () => board(s).isVisible()); await btn(t, 'Put a question on Casey’s screen').click(); await t.locator('.live-pick .live-find input').fill('PT101 S2 Q14'); await until('found', async () => (await t.locator('.live-pick .live-line b').first().innerText()).includes('Question 14')); await t.locator('.live-pick .live-line button').first().click()
    await until('a question takes its place, with the clock running', async () => (await s.locator('.q-row').count()) && !(await board(s).count()) && /Reading/.test(await t.locator('.live-here').innerText())); await btn(t, 'End session').click(); await t.getByRole('alertdialog').getByRole('button', { name: 'End session' }).click(); await until('ended', () => s.getByText('Session ended').isVisible())
    check('a board rubbed clean is not kept', !(await b.sql`select 1 from smartboard_sessions`).length); check('no errors', !faults().length, faults()); process.exitCode = done(); throw null
  }
  await Promise.all([open(s, '/live'), open(t, `/teacher/live/${PEOPLE.casey.id}`)])
  await t.locator('.live-find input').fill('PT101 S2 Q14'); await until('found', async () => (await t.locator('.live-line b').first().innerText()).includes('Question 14'))
  await t.locator('.live-line button').first().click(); await s.locator('.q-row').first().waitFor({ timeout: 20000 })
  await until('both are in', async () => /Reading/.test(await t.locator('.live-here').innerText()))
  check('only the teacher can open it', !(await btn(s, 'Whiteboard').count()))
  await btn(t, 'Whiteboard').click()
  if (process.env.NO_BOARD) {
    await pause(1500); check('without its migration the board does not stay open', !(await board(t).count()) && !(await board(s).count())); await s.locator('.q-row').first().click(); await until('and the session carries on', async () => /Choosing/.test(await t.locator('.live-here').innerText()))
    check('no errors', !r.faults.length, r.faults); process.exitCode = done(); throw null
  }
  await Promise.all([t, s].map((p) => p.locator('.live-canvas canvas').first().waitFor({ timeout: 15000 })))
  await until('the clock waits for it', async () => /stopped/.test(await t.locator('.live-here').innerText()))
  check('the argument stays in view', (await shown(board(s)))[0] > 400); check('no other buttons for the student', !(await board(s).locator('header button').count()))

  if (PART === 'draw') {
  const styles = board(t).locator('.App-menu__left').first()
  await btn(t, 'Show pen options').waitFor()
  check('split view leaves the drawing area free', !(await styles.isVisible()))
  await btn(t, 'Show pen options').press('Enter')
  await until('the teacher can still reach pen styles', () => styles.isVisible())
  await btn(t, 'Hide pen options').press('Enter')
  await until('the style panel closes again', async () => !(await styles.isVisible()))
  // Both draw, and each sees it happen.
  await draw(t, [[.3, .4], [.4, .5], [.5, .4]], async () => { await until('the student sees his line while he draws it', async () => (await list(s)).length === 1); check('and it is not saved yet', !(await events()).length) })
  await same('the finished line is the same on both', 1); await until('and saved', async () => (await events()).length === 1)
  await draw(s, [[.3, .7], [.5, .75]]); await same('he sees hers', 2)
  const now = await list(t); check('his is blue and hers is dark', now[0].color === '#1c6dd0' && now[1].color === '#191c1e', now)
  await Promise.all([draw(t, [[.6, .3], [.7, .4], [.6, .5]]), draw(s, [[.6, .7], [.7, .6], [.8, .7]])]); await same('both at once', 4)
  await until('her pointer shows on his board', async () => { const at = await canvas(s); await s.mouse.move(...at(.4 + Math.random() / 10, .5)); return app(t, `(a) => a.state.collaborators.get('peer')?.username === 'Casey'`) })
  await s.mouse.move(200, 300); await until('and goes when she leaves the board', () => app(t, '(a) => a.state.collaborators.size === 0'))
  await until('every drawing is saved once', async () => { const ids = (await events()).flatMap((e) => e.body.els.map((x) => `${x.id}:${x.version}`)); return new Set(ids).size === ids.length && ids.length >= 4 })
  await shot(t, 'both-teacher'); await shot(s, 'both-student')

  // Writing, and keys that must not reach the page.
  await key(t, 't'); await t.mouse.click(...(await canvas(t))(.3, .2)); await t.keyboard.type('If A, then B'); await until('words arrive as he types', async () => (await list(s)).some((e) => e.text === 'If A, then B'))
  await key(t, 'Escape'); await same('and the same once he is done', 5)
  const ink = (await events('ink')).length; await key(t, 'Control+z'); await same('undo takes back his last thing for both', 4); await key(t, 'Control+Shift+z'); await same('redo brings it back', 5)
  check('and the marks on the question are left alone', (await events('ink')).length === ink)

  // Either can erase anything.
  await key(s, 'e'); await draw(s, [[.38, .3], [.4, .6]]); if (process.env.DEBUG) console.log(JSON.stringify([now[0], await list(t), await list(s), await view(t), await view(s), (await events()).slice(-3).map((e) => [e.side, e.body.els.map((x) => [x.type, x.text, x.version, x.isDeleted])])]))
  await until('she can erase his line', async () => !(await list(t)).some((e) => e.id === now[0].id)); await same('and both boards agree', 4)

  // His view is hers.
  await until('she sees everything he sees', rect); await t.mouse.move(...(await canvas(t))(.5, .5)); await t.mouse.wheel(0, 500); await pause(150); await until('she follows when he moves', async () => (await rect()) && Math.abs((await view(s)).y) > 100)
  const before = await view(s); await s.mouse.move(...(await canvas(s))(.5, .5)); await s.mouse.wheel(0, 300); await pause(2500); check('she can look around by herself', Math.abs((await view(s)).y - before.y) > 50)
  await t.mouse.wheel(0, -500); await until('until he moves again', rect)
  await btn(t, 'Fill the page').click(); await until('it can fill the page for both', async () => (await shown(board(s)))[0] < 5 && (await shown(board(t)))[0] < 5); await pause(300); await until('and she still sees all of it', rect)

  // His templates.
  await btn(t, 'Templates').click(); await t.locator('.live-templates section button[title]').first().waitFor(); const had = (await list(t)).length
  const names = await t.locator('.live-templates section > div > button').allInnerTexts(); check('his templates are there', names.length >= 5, names)
  await t.locator('.live-templates section > div > button').first().click(); await until('a template goes on his board', async () => (await list(t)).length > had); await same('and on hers', (await list(t)).length); await pause(300); await shot(t, 'template-teacher'); await shot(s, 'template-student')
  const box = (await list(t)).find((e) => e.type === 'text' && e.text !== 'If A, then B'); check('with words in it', !!box)
  const sentence = (await list(t)).find((e) => e.text === 'If A, then B'); check('the sentence he wrote is still there', !!sentence)
  }
  if (PART !== 'draw') {
  await draw(t, [[.3, .4], [.5, .4]]); await draw(s, [[.3, .7], [.5, .75]]); await btn(t, 'Templates').click(); await t.locator('.live-templates section > div > button').first().click(); await btn(t, 'Templates').click(); await same('a board with something on it', 2 + 6)
  }
  const n = (await list(t)).length
  if (PART === 'keep') {

  // Connection lost, both keep drawing, and a refresh in the middle.
  await pause(400)
  await s.context().setOffline(true); b.cut(); await tool(s, 'freedraw'); await draw(s, [[.2, .85], [.3, .9]]); await draw(s, [[.4, .85], [.5, .9]]); await tool(t, 'freedraw'); await draw(t, [[.7, .85], [.8, .9]])
  check('she can keep drawing offline', (await list(s)).length === n + 2); await s.context().setOffline(false); await same('it all arrives when she is back', n + 3, 20000)
  await Promise.all([s.reload({ waitUntil: 'domcontentloaded' }), t.reload({ waitUntil: 'domcontentloaded' })]); await same('a refresh brings the board back on both', n + 3, 25000); await until('with his view on hers', rect)
  b.state.mute = true; await draw(t, [[.45, .25], [.55, .3]]); await same('a missed message is caught up', n + 4, 15000); for (let i = 0; i < 26; i++) { await pause(500); if ((await list(s)).length !== n + 4) { check('and never blinks out', false, i); break } } b.state.mute = false
  const quiet = (await events()).length; await pause(2500); check('two open boards are quiet when nobody draws', (await events()).length === quiet)

  // A stroke whose laptop vanished does not stay.
  const hand = await canvas(s); await s.mouse.move(...hand(.5, .2)); await s.mouse.down(); await s.mouse.move(...hand(.6, .25), { steps: 6 }); await until('a stroke in progress shows', async () => (await list(t)).length === n + 5)
  await s.close(); await until('and goes if it was never finished', async () => (await list(t)).length === n + 4, 16000)
  const s2 = await r.person('casey', { width: 1100, height: 700 }); await open(s2, '/live'); await until('she comes back to the same board', async () => (await list(s2))?.length === n + 4, 20000)

  // Cards and the board take turns. Closing it gives the question back.
  await btn(t, 'Put a card on Casey’s screen').click(); await t.locator('.live-list button, .live-line button').first().click(); await until('a card takes its place', async () => (await s2.locator('.live-card-body').count()) && !(await board(s2).count()))
  await btn(t, 'Whiteboard').click(); await until('and the board comes back as it was', async () => (await list(s2))?.length === n + 4 && !(await s2.locator('.live-card-body').count())); await btn(t, 'Close whiteboard').click()
  await until('closing it starts the clock', async () => !(await board(s2).count()) && !/stopped/.test(await t.locator('.live-here').innerText())); await s2.locator('.q-row').first().click(); await until('she can answer again', async () => /Choosing/.test(await t.locator('.live-here').innerText()))

  }
  if (PART === 'after') {
  // The end, and the board he keeps.
  await pause(400); const last = await list(t)
  await btn(t, 'End session').click(); await t.getByRole('alertdialog').getByRole('button', { name: 'End session' }).click(); await until('it ends on hers too', () => s.getByText('Session ended').isVisible())
  const kept = await b.sql`select * from smartboard_sessions`; check('one board is kept', kept.length === 1 && kept[0].student_id === PEOPLE.casey.id); check('with everything on it', JSON.stringify(kept[0].excalidraw_scene_json.elements.map((e) => e.id)) === JSON.stringify(last.map((e) => e.id)))
  await shot(t, 'record')
  await open(t, '/teacher/students/' + PEOPLE.casey.id + '/work')
  await t.getByRole('region', { name: 'Live sessions' }).getByRole('button').first().click({ timeout: 25000 })
  await t.getByRole('link', { name: 'Open the whiteboard' }).click()
  await until('it opens from her Work page', async () => (await list(t))?.length === n, 15000); await pause(6500); await shot(t, 'kept')
  check('and opening it changes nothing', JSON.stringify((await b.sql`select * from smartboard_sessions`)[0].excalidraw_scene_json.elements.map((e) => e.id)) === JSON.stringify(last.map((e) => e.id)))
  // The same page when the saved boards load slowly, and when he changes from one to another.
  const row = async () => JSON.stringify((await b.sql`select id, excalidraw_scene_json from smartboard_sessions where id = ${kept[0].id}`)[0].excalidraw_scene_json.elements.map((e) => e.id)), all = JSON.stringify(last.map((e) => e.id))
  await b.sql`insert into smartboard_sessions(student_id, created_by, title, excalidraw_scene_json) values (${PEOPLE.casey.id}, ${PEOPLE.joshua.id}, 'An empty one', '{"elements":[]}')`
  await t.route(/smartboard_sessions/, async (x) => { if (x.request().method() === 'GET') await pause(2500); await x.continue().catch(() => {}) })
  await t.reload({ waitUntil: 'domcontentloaded' }); await until('a board that loads slowly still opens', async () => (await list(t))?.length === n, 12000); await pause(6000); check('and is not saved over', (await row()) === all)
  await t.unrouteAll({ behavior: 'ignoreErrors' }); await t.getByRole('combobox').nth(1).click(); await t.getByRole('option', { name: /An empty one/ }).click(); await until('changing boards shows the other one', async () => (await list(t))?.length === 0); await pause(6000)
  check('and neither is saved over the other', (await row()) === all && (await b.sql`select excalidraw_scene_json j from smartboard_sessions where title = 'An empty one'`)[0].j.elements.length === 0)
  }
  check('accuracy is untouched', (await b.sql`select * from attempts`).length === 1); check('no errors', !faults().length, faults())
  process.exitCode = done()
} catch (e) { if (e) { console.log('STOPPED', e.message.split('\n').slice(0, 4).join(' | ')); console.log(r.faults.slice(0, 5)); await shot(t, 'stop-t').catch(() => {}); await shot(s, 'stop-s').catch(() => {}); done(); process.exitCode = 1 } } finally { await r.stop() }
