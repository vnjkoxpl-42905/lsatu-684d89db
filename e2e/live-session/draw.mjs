// Drawing on the question from both sides, in windows of different sizes and text sizes.
import { room, checker, APP, PEOPLE, SHOTS } from './kit.mjs'
const { check, until, done } = checker(), scheme = process.argv[2] ?? 'light', wired = !process.env.NO_INK
const r = await room({ scheme }), { backend: b } = r
const t = await r.person('joshua', { width: 1440, height: 900 }), s = await r.person('casey', { width: 1280, height: 660 })
const open = (p, path) => p.goto(APP + path, { waitUntil: 'domcontentloaded', timeout: 20000 })
const btn = (p, name, exact = true) => p.getByRole('button', { name, exact })
const shot = (p, name) => p.screenshot({ path: `${SHOTS}d-${name}-${scheme}.png` })
const saved = () => b.sql`select side, body from live_events where body->>'k' = 'ink' order by rev`
/** Where some words are on this person's screen. */
const words = (p, text, sel = '.q-stim') => p.evaluate(([text, sel]) => {
  const el = document.querySelector(sel), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let n; (n = w.nextNode());) { const i = n.data.indexOf(text); if (i < 0) continue; const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + text.length); const x = g.getClientRects()[0], k = el.closest('.live-sheet').getBoundingClientRect().width / el.closest('.live-sheet').offsetWidth; return { x: x.left, y: x.top, w: x.width, h: x.height, em: parseFloat(getComputedStyle(el).fontSize) * k } }
  return null }, [text, sel])
/** How far a mark sits from those words, in letter heights. The same on both screens means it is on the same words. */
const from = async (p, mark, text, sel) => { const m = await p.locator(mark).last().boundingBox(), w = await words(p, text, sel); return m && w ? [(m.x - w.x) / w.em, (m.y - w.y) / w.em, m.width / w.em] : null }
const agree = (name, mark, text, sel) => until(name, async () => { const [x, y] = [await from(t, mark, text, sel), await from(s, mark, text, sel)]; return x && y && x.every((n, i) => Math.abs(n - y[i]) < 0.15) })
/** The latest mark is right under those words, not just in the same wrong place on both screens. */
const sits = (name, p, mark, text) => until(name, async () => { const [x, y] = await from(p, mark, text); return Math.abs(x) < 0.3 && y > 0.8 && y < 1.7 })
const drag = async (p, pts, hold) => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const x of pts.slice(1)) await p.mouse.move(...x, { steps: 8 }); if (hold) await hold(); await p.mouse.up() }
const under = async (p, text, hold) => { const w = await words(p, text); await drag(p, [[w.x, w.y + w.h], [w.x + w.w / 2, w.y + w.h + 3], [w.x + w.w, w.y + w.h]], hold) }
const his = '.live-mark[data-by=t][data-mark=drawn]', hers = '.live-mark[data-by=s][data-mark=drawn]'
const count = (p, sel) => p.locator(sel).count()
const both = (name, sel, n) => until(name, async () => (await count(t, sel)) === n && (await count(s, sel)) === n)
try {
  await Promise.all([open(s, '/live'), open(t, `/teacher/live/${PEOPLE.casey.id}`)])
  await t.locator('.live-find input').fill('PT101 S2 Q14'); await until('found', async () => (await t.locator('.live-line b').first().innerText()).includes('Question 14'))
  await t.locator('.live-line button').first().click(); await s.locator('.q-row').first().waitFor({ timeout: 20000 })
  await until('both are in', async () => /Reading/.test(await t.locator('.live-here').innerText()))
  const text = (await s.locator('.q-stim').innerText()).replace(/\s+/g, ' '), list = text.split(' ')
  const phrase = (i) => list.slice(i, i + 2).join(' '), one = phrase(6), two = phrase(16), three = phrase(28)
  if (wired) await until('pointing is offered on both', async () => (await btn(t, 'Point').count()) && (await btn(s, 'Point').count()))
  else check('pointing is not offered when it cannot be seen', !(await btn(t, 'Point').count()) && !(await btn(s, 'Point').count()))
  check('the student has no arrow or spotlight', !(await btn(s, 'Arrow').count()) && !(await btn(s, 'Light up a sentence or choice').count()))

  // Pen, seen while it is being drawn.
  await btn(t, 'Pen').click()
  await under(t, one, async () => {
    if (wired) await until('a stroke shows on the other screen before it is finished', async () => (await count(s, his)) === 1)
    check('and nothing is saved yet', !(await saved()).length)
  })
  await both('the finished stroke is on both', his, 1); await agree('on the same words, in a different window', his, one)
  await btn(s, 'Pen').click(); await under(s, two); await both('the student’s stroke is on both', hers, 1); await agree('on the same words too', hers, two)
  await sits('and sit under the words they were drawn under', s, hers, two)
  const colour = (p, sel) => p.locator(sel).first().evaluate((e) => getComputedStyle(e).stroke)
  check('the two inks differ, and each is the same on both', (await colour(t, his)) !== (await colour(t, hers)) && (await colour(t, his)) === (await colour(s, his)))
  // A pen in hand does not stop an answer.
  await s.locator('.q-letter').nth(2).click(); await until('a still click with the pen picks an answer', async () => /C,/.test(await t.locator('.live-known').innerText()))
  check('and draws nothing', (await count(s, hers)) === 1)
  const row = await s.locator('.q-text').nth(3).boundingBox(); await drag(s, [[row.x + 20, row.y + 8], [row.x + 160, row.y + 12]]); await both('a stroke across a choice', hers, 2)
  check('does not pick it', /C,/.test(await t.locator('.live-known').innerText()))
  // Different text sizes.
  await btn(s, 'Text size').click(); await s.locator('.q-menu button').last().click(); await s.waitForTimeout(200)
  await agree('marks stay on their words when the student’s text is larger', his, one); await agree('for both inks', `${hers} >> nth=0`, two)
  await shot(s, 'larger'); await btn(s, 'Text size').click(); await s.getByRole('button', { name: /^(Default|Regular|Normal|Medium)/ }).first().click().catch(async () => { await s.locator('.q-menu button').nth(1).click() })

  // Undo and redo: your own, one at a time.
  await t.keyboard.press('Control+z'); await both('his undo takes back his stroke only', his, 0); check('hers stay', (await count(s, hers)) === 2)
  await t.keyboard.press('Control+y'); await both('and redo returns it', his, 1)
  // Arrow and words.
  await btn(t, 'Arrow').click(); const a = await words(t, one), z = await words(t, three); await drag(t, [[a.x + 10, a.y + a.h + 6], [z.x, z.y]]); await both('an arrow is on both', his, 2)
  await btn(t, 'Write on the page').click(); await t.mouse.click(z.x + 30, z.y + z.h * 2); await t.locator('.live-typing').waitFor(); await t.keyboard.type('the gap', { delay: 20 })
  if (wired) await until('his words show as he types', async () => (await s.locator('.live-words[data-by=t]').allInnerTexts()).includes('the gap'))
  await t.keyboard.press('Enter'); await both('and stay once he presses Enter', '.live-words[data-by=t]', 1); await agree('in the same place', '.live-words[data-by=t]', three)
  check('the writing tool puts itself down', (await btn(t, 'Write on the page').getAttribute('aria-pressed')) === 'false')
  // Underline and highlight.
  await btn(t, 'Underline').click(); const u = await words(t, two); await drag(t, [[u.x + 1, u.y + u.h / 2], [u.x + u.w - 1, u.y + u.h / 2]])
  await both('his underline is on both', '.live-mark[data-by=t][data-mark=range]', 1); await agree('under the same words', '.live-mark[data-by=t][data-mark=range]', two)
  await btn(s, 'Yellow highlighter').click(); const v = await words(s, two); await drag(s, [[v.x + 1, v.y + v.h / 2], [v.x + v.w - 1, v.y + v.h / 2]])
  await until('her highlight over it leaves his there', async () => (await count(t, '[data-highlight-id]')) > 0 && (await count(t, '.live-mark[data-by=t][data-mark=range]')) === 1)
  await shot(t, 'teacher'); await shot(s, 'student')

  // Eraser: only your own.
  await btn(s, 'Eraser').click(); const p1 = await words(s, one); await s.mouse.click(p1.x + p1.w / 2, p1.y + p1.h + 2); await s.waitForTimeout(300); check('the student cannot rub out his stroke', (await count(t, his)) === 2)
  const p2 = await words(s, two); await s.mouse.click(p2.x + p2.w / 2, p2.y + p2.h + 2); await both('but can rub out their own', hers, 1)
  await btn(t, 'Eraser').click(); await t.mouse.click(u.x + u.w / 2, u.y + u.h / 2); await both('he rubs out his underline with a click', '.live-mark[data-by=t][data-mark=range]', 0)

  // Pointing.
  if (wired) {
    const before = (await saved()).length
    for (const [p, o, by] of [[t, s, 't'], [s, t, 's']]) {
      await btn(p, 'Point').click(); const w = await words(p, three); await p.mouse.move(w.x - 20, w.y); await p.mouse.move(w.x + 4, w.y + w.h / 2, { steps: 5 })
      await until(`${by} points and the other sees where`, async () => { const d = await o.locator(`.live-dot[data-by=${by}]`).boundingBox(), x = await words(o, three); return d && Math.abs(d.x + d.width / 2 - x.x) < x.em && Math.abs(d.y + d.height / 2 - x.y - x.h / 2) < x.em })
      if (by === 't') { await p.waitForTimeout(4600); check('a still pointer stays', (await count(o, '.live-dot')) === 1); await shot(o, 'pointing') }
      await btn(p, 'Point').click(); await until('and goes when they stop', async () => !(await count(o, '.live-dot')))
    }
    const since = (await saved()).slice(before); check('pointing is never saved', !since.length, JSON.stringify(since))
  }
  // Spotlight.
  await btn(t, 'Light up a sentence or choice').click(); const l = await words(t, two); await t.mouse.click(l.x + 5, l.y + l.h / 2)
  await both('the rest of the page dims on both', '.live-dim', 1)
  check('the same sentence is lit', JSON.stringify((await saved()).at(-1).body.list[0]).includes('stimulus')); await t.waitForTimeout(200); await shot(s, 'lit')
  await btn(t, 'Pen').click(); await under(t, two); await both('he can mark inside the light', his, 3); check('and it stays lit', (await count(s, '.live-dim')) === 1)
  await btn(t, 'Light up a sentence or choice').click(); await both('the same button turns it off', '.live-dim', 0)
  await btn(t, 'Light up a sentence or choice').click(); await t.locator('.q-text').nth(1).click(); await both('a choice can be lit', '.live-dim', 1); check('without picking it', /C,/.test(await t.locator('.live-known').innerText())); await shot(s, 'lit-choice')
  await btn(t, 'Light up a sentence or choice').click()

  // Connection lost while marking, then a refresh.
  const still = await words(s, three); await s.context().setOffline(true); b.cut(); await btn(s, 'Pen').click(); await until('she is told the connection is lost', async () => (await s.locator('.live-status').innerText()).startsWith('Connection lost')); const now = await words(s, three); check('and the page under her pen does not move', now.x === still.x && now.y === still.y, [still, now]); await under(s, three); await sits('offline, a stroke lands under its words', s, hers, three); await under(s, one); await sits('and so does the next', s, hers, one); await shot(s, 'offline'); check('the student can keep marking offline', (await count(s, hers)) === 3)
  await s.context().setOffline(false); await until('and it all arrives', async () => (await count(t, hers)) === 3, 14000)
  await until('he is back too', async () => (await count(s, his)) === 3, 14000)
  await Promise.all([s.reload({ waitUntil: 'domcontentloaded' }), t.reload({ waitUntil: 'domcontentloaded' })])
  await until('a refresh brings every mark back on both', async () => (await count(t, his)) === 3 && (await count(s, his)) === 3 && (await count(t, hers)) === 3 && (await count(s, hers)) === 3, 25000)
  await agree('on the same words', hers, one)
  await s.setViewportSize({ width: 820, height: 1100 }); await s.waitForTimeout(300); await agree('and in one narrow column', hers, one); await shot(s, 'narrow')
  // A mark off the student's screen.
  await s.setViewportSize({ width: 1280, height: 330 }); await s.waitForTimeout(300); await btn(t, 'Pen').click()
  const e = await t.locator('.q-text').nth(4).boundingBox(); await drag(t, [[e.x + 10, e.y + 12], [e.x + 120, e.y + 14]])
  await until('the student is told he marked below', () => btn(s, 'Joshua marked below').isVisible()); await shot(s, 'below'); check('the bar for more below covers the ink', await s.evaluate(() => [...document.querySelectorAll('.q-more')].every((m) => { const b = m.getBoundingClientRect(); return !b.width || (getComputedStyle(m).position !== 'static' && +getComputedStyle(m).zIndex > +getComputedStyle(document.querySelector('.live-ink')).zIndex) }))); await btn(s, 'Joshua marked below').click()
  await until('and pressing it goes there', async () => { const x = await s.locator(his).last().boundingBox(); return x && x.y > 0 && x.y < 290 })
  await s.setViewportSize({ width: 1280, height: 660 })
  // The page scrolls under the pen halfway through a stroke: it still ends where the pen is.
  await s.setViewportSize({ width: 1280, height: 330 }); await s.waitForTimeout(300); await btn(s, 'Pen').click().catch(() => {}); if ((await btn(s, 'Pen').getAttribute('aria-pressed')) !== 'true') await btn(s, 'Pen').click()
  await s.mouse.move(900, 200); await s.mouse.wheel(0, -3000); await s.waitForTimeout(400)
  const mid = await s.locator('.q-text').nth(0).boundingBox(), ends = [mid.x + 200, mid.y + 40]
  await s.mouse.move(mid.x + 20, mid.y + 10); await s.mouse.down(); await s.mouse.move(mid.x + 90, mid.y + 14, { steps: 4 }); await s.mouse.wheel(0, 60); await s.waitForTimeout(300); await s.mouse.move(...ends, { steps: 6 }); await s.mouse.up()
  const moved = (await s.locator('.q-text').nth(0).boundingBox()).y - mid.y; check('the page did scroll', moved < -20, moved)
  await until('a stroke follows the pen when the page moves', async () => { const x = await s.locator(hers).last().boundingBox(); return Math.abs(x.x + x.width - ends[0]) < 6 && Math.abs(x.y + x.height - ends[1]) < 6 })
  await s.keyboard.press('Control+z'); await both('and is taken back', hers, 3); await s.setViewportSize({ width: 1280, height: 660 })
  // Put away, clear.
  await btn(t, 'More').click(); await btn(t, 'Hide my marks').click(); await both('his marks go from both', his, 0); check('hers stay there', (await count(s, hers)) === 3)
  await btn(t, 'More').click(); await btn(t, 'Show my marks').click(); await both('and come back', his, 4)
  // A very long stroke is saved in parts and undone as one.
  const n = (await saved()).length, q = await t.locator('.q-stim').boundingBox(); await btn(t, 'Pen').click().catch(() => {})
  if ((await btn(t, 'Pen').getAttribute('aria-pressed')) !== 'true') await btn(t, 'Pen').click()
  await drag(t, Array.from({ length: 60 }, (_, i) => [q.x + (i % 2 ? q.width - 20 : 20), q.y + 10 + i * 3]))
  await until('a very long stroke is saved', async () => (await saved()).length > n + 1); await t.waitForTimeout(300); check('in parts the database accepts', (await count(s, his)) === (await count(t, his)) && (await count(s, his)) > 5)
  await t.keyboard.press('Control+z'); await both('and undone as one', his, 4)
  // The record.
  await btn(t, 'End session').click()
  await t.getByRole('alertdialog').getByRole('button', { name: 'End session' }).click()
  if (!wired) {
    // Without 0063 the private save check cannot round-trip. Keep the warning.
    const dialog = t.getByRole('alertdialog')
    await dialog.getByText(/could not confirm/).waitFor({ timeout: 12000 })
    check('without the private channel the session stays open until confirmed', (await b.sql`select status from live_sessions`)[0].status === 'live')
    await dialog.getByRole('button', { name: 'End anyway' }).click()
  }
  await t.locator('.live-record table').waitFor()
  await btn(t, 'Marked page', false).first().click(); await until('the saved page has every mark', async () => (await count(t, `.live-shot ${his}`)) === 4 && (await count(t, `.live-shot ${hers}`)) === 3 && (await count(t, '.live-shot .live-words')) === 1); await shot(t, 'record')
  check('attempts untouched', (await b.sql`select count(*)::int n from attempts`)[0].n === 1)
} catch (e) { check('ran to the end: ' + e.message.split('\n').slice(0, 4).join(' '), false); await shot(t, 'err-t'); await shot(s, 'err-s') }
const faults = r.faults.filter((f) => wired || !/ink:|Unauthorized/.test(f)); check('no page errors', !faults.length, faults.slice(0, 5))
await r.stop(); process.exit(done() ? 1 : 0)
