// Reading Comprehension: a whole passage taught, marks on it in two different windows, and two passages side by side.
import { room, checker, APP, PEOPLE, SHOTS } from './kit.mjs'
const { check, until, done } = checker(), scheme = process.argv[2] ?? 'light', part = process.env.PART ?? 'teach'
const r = await room({ scheme }), { backend: b } = r
const t = await r.person('joshua', { width: 1440, height: 900 }), s = await r.person('casey', { width: 1280, height: 660 })
const open = (p, path) => p.goto(APP + path, { waitUntil: 'domcontentloaded', timeout: 20000 })
const btn = (p, name, exact = true) => p.getByRole('button', { name, exact }), shot = (p, name) => p.screenshot({ path: `${SHOTS}rc-${name}-${scheme}.png` })
const count = (p, sel) => p.locator(sel).count(), both = (name, sel, n) => until(name, async () => (await count(t, sel)) === n && (await count(s, sel)) === n)
const on = async (p) => p.locator('.q-top').innerText(), known = () => t.locator('.live-known').innerText()
const his = '.live-mark[data-by=t][data-mark=drawn]', hers = '.live-mark[data-by=s][data-mark=drawn]', P = '.rc-passage-text'
const words = (p, text, sel = P) => p.evaluate(([text, sel]) => {
  const el = document.querySelector(sel), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let n; (n = w.nextNode());) { const i = n.data.indexOf(text); if (i < 0) continue; const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + text.length); const x = g.getClientRects()[0], sh = el.closest('.live-sheet'); return { x: x.left, y: x.top, w: x.width, h: x.height, em: parseFloat(getComputedStyle(el).fontSize) * sh.getBoundingClientRect().width / sh.offsetWidth } }
  return null }, [text, sel])
const from = async (p, mark, text, sel) => { const m = await p.locator(mark).last().boundingBox(), w = await words(p, text, sel); return m && w ? [(m.x - w.x) / w.em, (m.y - w.y) / w.em, m.width / w.em] : null }
const agree = (name, mark, text, sel, near = 1) => until(name, async () => { const x = await from(t, mark, text, sel), y = await from(s, mark, text, sel); return x && y && x.every((n, i) => Math.abs(n - y[i]) < 0.15) && Math.abs(x[0]) < near ? true : (() => { throw new Error(JSON.stringify([x, y])) })() })
const drag = async (p, pts) => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const x of pts.slice(1)) await p.mouse.move(...x, { steps: 8 }); await p.mouse.up() }
const under = async (p, text, sel) => { const w = await words(p, text, sel); await drag(p, [[w.x, w.y + w.h], [w.x + w.w / 2, w.y + w.h + 3], [w.x + w.w, w.y + w.h]]) }
const across = async (p, text, sel) => { const w = await words(p, text, sel); await drag(p, [[w.x + 1, w.y + w.h / 2], [w.x + w.w - 1, w.y + w.h / 2]]) }
const pick = async (p, name) => { if ((await btn(p, name).getAttribute('aria-pressed')) !== 'true') await btn(p, name).click() }
const lines = (p) => p.evaluate(() => [...document.querySelectorAll('.rc-passage-text p,.q-stem p,.q-row .q-text p')].map((el) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), out = []; let y = -1e9; for (let n; (n = w.nextNode());) for (let i = 0; i < n.length; i++) { const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + 1); const x = g.getClientRects()[0]; if (!x?.width) continue; if (x.top > y + x.height / 2) { out.push(''); y = x.top } out[out.length - 1] += n.data[i] } return out.join('|') }))
const same = (name) => until(name, async () => { const [x, y] = await Promise.all([lines(t), lines(s)]); return x.length > 5 && JSON.stringify(x) === JSON.stringify(y) })
const start = async (find, n) => {
  await Promise.all([open(s, '/live'), open(t, `/teacher/live/${PEOPLE.casey.id}`)])
  await btn(t, 'Reading Comprehension').click(); await t.locator('.live-find input').fill(find); await until('the passage is found', async () => (await t.locator('.live-line b').first().innerText()).includes(n), 15000); await shot(t, `${part}-find`)
  await t.locator('.live-line button').first().click(); await s.locator('.q-row').first().waitFor({ timeout: 20000 })
  await until('both are in', async () => /Reading/.test(await t.locator('.live-here').innerText()))
}
try {
  if (part === 'teach') {
    await start('PT101 S1 P1', 'PrepTest 101 · Section 1 · Passage 1')
    const key = ['B'], body = JSON.parse(await (await t.request.get(`${APP}/data/rc/RC-PT101.json`)).text()).passages[0], all = body.questions; key[0] = all[0].correctAnswer
    check('it opens on its first question, on the Reading Comprehension page', (await on(s)).includes('PrepTest 101 · Section 1 · Question 1') && (await s.locator('.q-screen').getAttribute('data-subject')) === 'rc' && (await s.locator(P).innerText()).length > 1500)
    await same('every line breaks in the same place on both'); await shot(s, 'open-s'); await shot(t, 'open-t')
    check('he sees the answer and the student does not', (await known()).includes(`Answer is ${all[0].correctAnswer}`) && !(await s.locator('.live-foot').innerText()).includes('Answer is'))
    // One clock for the passage.
    await btn(t, 'Timer').click(); await shot(t, 'timer'); await btn(t, '8:45 for the whole passage').click(); await until('the student sees the passage clock', async () => /8:4\d/.test(await on(s)))
    // Marks on the passage and on the question, from both.
    const text = (await s.locator(P).innerText()).replace(/\s+/g, ' ').split(' '), one = text.slice(8, 10).join(' '), two = text.slice(22, 24).join(' ')
    await pick(s, 'Yellow highlighter'); await across(s, two); await until('her highlight on the passage reaches him', async () => (await count(t, 'mark[data-rc-highlight]')) > 0)
    await across(s, all[0].prompt.split(' ').slice(0, 2).join(' '), '.q-stem'); await until('and one on the question', async () => (await count(t, '.q-stem mark[data-rc-highlight]')) > 0)
    await pick(t, 'Pen'); await under(t, one); await both('his stroke on the passage', his, 1); await agree('on the same words in a different window', his, one)
    await t.locator('.q-letter').first().scrollIntoViewIfNeeded(); const c = await t.locator('.q-text').nth(1).boundingBox(); await drag(t, [[c.x + 5, c.y + 20], [c.x + 90, c.y + 22]]); await both('and one on a choice', his, 2)
    // Answer.
    const wrong = 'ABCDE'.split('').find((l) => l !== all[0].correctAnswer); await pick(s, 'Yellow highlighter')
    await btn(s, `Cross out choice ${all[0].correctAnswer}`).click(); await s.locator('.q-text').nth('ABCDE'.indexOf(wrong)).click()
    await until('he sees the pick and that it is wrong, as it is made', async () => (await known()).includes(`${wrong}, incorrect`)); await btn(s, 'Submit').click(); await until('submitted', async () => /Submitted/.test(await t.locator('.live-here').innerText()))
    check('the student is not told it is wrong', !(await count(s, '.q-row[data-state=wrong],.q-row[data-state=right]')))
    await btn(t, 'Show answer').click(); await until('Show answer shows only the answer', async () => (await count(s, '.q-row[data-state=right]')) === 1 && (await count(s, '.q-row[data-state=wrong]')) === 1 && !(await count(s, '.q-result,.rc-disclosure-body,.q-missing'))); await shot(s, 'answer'); await same('and moves no line')
    await btn(t, 'Show explanations').click(); await until('then the explanations open', async () => (await count(s, '.rc-disclosure-body')) >= 1 && (await count(s, '.q-result')) === 1); await shot(s, 'why'); check('with no way to leave for the inbox', !(await btn(s, 'Ask Joshua about this question').count()))
    // The next question on the same passage.
    await s.locator('.q-left').evaluate((e) => { e.scrollTop = 60 }); const place = await s.locator('.q-left').evaluate((e) => e.scrollTop)
    await btn(t, 'Next question').click(); await until('Next question is the passage’s second', async () => (await on(s)).includes('Question 2') && (await on(t)).includes('Question 2'))
    await both('his stroke on the passage is still there', his, 1); await agree('on the same words', his, one); check('her highlight too, and the question’s marks are gone', (await count(s, `${P} mark[data-rc-highlight]`)) > 0 && (await count(t, `${P} mark[data-rc-highlight]`)) > 0 && !(await count(s, '.q-stem mark[data-rc-highlight]')))
    check('the passage has not moved', (await s.locator('.q-left').evaluate((e) => e.scrollTop)) === place, place); check('the passage clock carries on', /8:[34]\d/.test(await on(s)), await on(s)); check('the tool in hand stays', (await btn(s, 'Yellow highlighter').getAttribute('aria-pressed')) === 'true')
    await btn(t, 'Pen').getAttribute('aria-pressed').then((x) => check('his too', x === 'true')); await under(t, two); await both('another stroke', his, 2)
    await shot(t, 'second')
    // Back to the first from the list.
    await btn(t, 'Put a question on', false).click(); await until('the list starts on this passage', async () => /This passage/.test(await t.locator('.live-pick').innerText()) && (await t.locator('.live-pick .live-line').first().innerText()).includes(`Picked ${wrong}`)); await shot(t, 'list')
    check('its questions are not listed twice', !(await t.locator('.live-pick').innerText()).includes('Lined up')); await t.locator('.live-pick .live-line button').first().click()
    await until('the first question is as it was left', async () => (await on(s)).includes('Question 1') && (await count(s, '.q-row[data-state=wrong]')) === 1 && (await count(s, '.q-stem mark[data-rc-highlight]')) > 0); await both('with every mark on the passage', his, 3)
    await btn(t, 'Try again').click(); await until('and can be tried again', async () => !(await count(s, '.q-row[data-state=right]')) && !(await s.locator('.q-letter').nth('ABCDE'.indexOf(all[0].correctAnswer)).isDisabled().catch(() => true) && !(await btn(s, `Restore choice ${all[0].correctAnswer}`).count())))
    await btn(s, `Restore choice ${all[0].correctAnswer}`).click().catch(() => {}); await btn(s, `Choice ${all[0].correctAnswer}`).click(); await btn(s, 'Submit').click(); await until('first and second answers are kept', async () => (await known()).includes(`First ${wrong}, now ${all[0].correctAnswer}`))
    // The rest of the passage.
    for (const q of all.slice(1)) {
      if (q.position === 2) { await btn(t, 'Put a question on', false).click(); await t.locator('.live-pick .live-line button').nth(2).click() } else await btn(t, 'Next question').click()
      await until(`question ${q.position}`, async () => (await on(s)).includes(`Question ${q.position}`))
      await btn(s, `Choice ${q.correctAnswer}`).click(); await btn(s, 'Submit').click(); await until('answered', async () => (await known()).includes(`${q.correctAnswer}, correct`))
      if (q.position < all.length && !(await btn(t, 'Next question').count())) check('the next one is lined up', false)
    }
    check('nothing is left in the line-up', !(await btn(t, 'Next question').count())); check('the student’s side was never sent an answer or the line-up', !b.log.some((l) => l.who === PEOPLE.casey.id && /"queue"|correctAnswer/.test(l.text)))
    await btn(t, 'End session').click(); await t.getByRole('alertdialog').getByRole('button', { name: 'End session' }).click(); await t.locator('.live-record table').waitFor()
    await until('the record has every question by name', async () => { const x = await t.locator('.live-record').innerText(); return all.every((q) => x.includes(`Question ${q.position}`)) && x.includes(all[0].questionType) }); check('with first and last answers', (await t.locator('.live-record tbody tr').first().innerText()).replace(/\s+/g, ' ').includes(wrong))
    await btn(t, 'Marked page', false).first().click(); await until('and the marked page', async () => (await count(t, `.live-shot ${his}`)) === 3 && (await count(t, '.live-shot mark[data-rc-highlight]')) >= 2); await shot(t, 'record')
    await open(t, `/teacher/students/${PEOPLE.casey.id}/work`); await t.locator('section[aria-label="Live sessions"] button').first().waitFor(); await shot(t, 'work'); await t.locator('section[aria-label="Live sessions"] button').first().click(); await until('it is on his Work page too', async () => (await t.locator('.live-record').innerText()).includes('PrepTest 101 · Section 1 · Question 6') && (await count(t, '.live-verdict')) >= 7, 15000)
    check('attempts untouched', (await b.sql`select count(*)::int n from attempts`)[0].n === 1)
  }
  if (part === 'marks') {
    await start('PT101 S1 P1', 'Passage 1')
    const ps = await s.locator(`${P} p`).allInnerTexts(), first = ps[0].split(' ').slice(5, 7).join(' '), mid = ps[1].split(' ').slice(3, 5).join(' '), whole = ps.join(' '), last = ps.at(-1).split(' '), tail = last.map((_, i) => last.slice(i, i + 2).join(' ')).filter((x, i) => i > last.length - 30 && i < last.length - 3 && whole.split(x).length === 2)[0]
    // Scrolled to different places.
    await pick(t, 'Underline'); await across(t, mid); await both('his underline', '.live-mark[data-by=t][data-mark=range]', 1); await agree('is under the same words', '.live-mark[data-by=t][data-mark=range]', mid)
    await s.locator('.q-left').evaluate((e) => { e.scrollTop = 1e5 }); await pick(s, 'Pen'); await under(s, tail); await both('her stroke at the end of the passage', hers, 1); await agree('is on the same words while his page is at the top', hers, tail)
    await s.locator('.q-left').evaluate((e) => { e.scrollTop = 1e5 }); await pick(t, 'Pen'); await t.locator('.q-left').evaluate((e) => { e.scrollTop = 0 }); await under(t, first); await until('she is told he marked above', () => btn(s, 'Joshua marked above').isVisible()); await shot(s, 'above')
    const a = await btn(s, 'Joshua marked above').boundingBox(), l = await s.locator('.q-left').boundingBox(); check('over the passage', Math.abs(a.x + a.width / 2 - l.x - l.width / 2) < 4, [a, l]); await btn(s, 'Joshua marked above').click(); await until('and pressing it goes there', async () => { const x = await s.locator(his).first().boundingBox(); return x && x.y > 50 && x.y < 600 })
    // Arrow from the passage to a choice, and words on the page.
    await pick(t, 'Arrow'); const w = await words(t, first), c = await t.locator('.q-text').nth(2).boundingBox(); await drag(t, [[w.x + 10, w.y + w.h], [c.x + 4, c.y + 10]]); await both('an arrow from the passage to a choice', his, 2)
    await btn(t, 'Write on the page').click(); await t.mouse.click(w.x + 30, w.y + w.h * 3); await t.locator('.live-typing').waitFor(); await t.keyboard.type('main point'); await t.keyboard.press('Enter'); await both('his words', '.live-words[data-by=t]', 1); await agree('in the same place', '.live-words[data-by=t]', first, P, 3)
    // Highlighter: undone in one, erased by a click or a drag, only your own.
    await pick(s, 'Pink highlighter'); const s1 = await s.locator('.q-text').nth(0).boundingBox(), s2 = await s.locator('.q-text').nth(1).boundingBox(); await drag(s, [[s1.x + 40, s1.y + 10], [s2.x + 80, s2.y + 10]])
    await until('one drag marks two choices', async () => (await count(t, '.q-row:nth-child(1) mark')) > 0 && (await count(t, '.q-row:nth-child(2) mark')) > 0); await s.keyboard.press('Control+z'); await until('and one undo takes back both', async () => !(await count(t, '.q-row mark')) && !(await count(s, '.q-row mark')))
    await across(s, first); await until('a highlight', async () => (await count(t, `${P} mark`)) > 0); await pick(s, 'Eraser'); const f = await words(s, first); await s.mouse.click(f.x + f.w / 2, f.y + f.h / 2); await until('a click rubs it out', async () => !(await count(t, `${P} mark`)) && !(await count(s, `${P} mark`)))
    await pick(s, 'Underline'); await across(s, first); await until('an underline of hers', async () => (await count(t, `${P} mark`)) > 0); await pick(t, 'Eraser'); await across(t, first); await t.waitForTimeout(300); check('he cannot rub out hers', (await count(s, `${P} mark`)) > 0 && (await count(t, `${P} mark`)) > 0)
    // Light up a sentence, and point.
    await pick(t, 'Light up a sentence or choice'); const g = await words(t, mid); await t.mouse.click(g.x + 4, g.y + g.h / 2); await both('the rest dims', '.live-dim', 1); const lit = (await b.sql`select body from live_events where body->>'op' = 'light' order by rev desc limit 1`)[0].body.list[0], printed = await s.locator(P).evaluate((e) => e.textContent)
    check('a whole sentence is lit', lit.sec === 'stimulus' && /^[A-Z“]/.test(printed.slice(lit.start)) && /[.?!]”?$/.test(printed.slice(lit.start, lit.end)) && !printed.slice(lit.start, lit.end).includes('\n'), printed.slice(lit.start, lit.end)); await t.waitForTimeout(200); await shot(s, 'lit'); await btn(t, 'Light up a sentence or choice').click(); await both('and off', '.live-dim', 0)
    await pick(t, 'Point'); const o = await words(t, mid); await t.mouse.move(o.x - 9, o.y); await t.mouse.move(o.x + 4, o.y + o.h / 2, { steps: 5 }); await until('he points at words in the passage', async () => { const d = await s.locator('.live-dot').boundingBox(), x = await words(s, mid); return d && Math.abs(d.x + d.width / 2 - x.x) < x.em && Math.abs(d.y + d.height / 2 - x.y - x.h / 2) < x.em }); await btn(t, 'Point').click()
    // Find, larger text, a narrow window.
    await s.getByRole('textbox', { name: /find/i }).first().fill('risk').catch(async () => { await btn(s, 'Find', false).first().click(); await s.keyboard.type('risk') }); await until('Find marks the passage on her side only', async () => (await count(s, 'mark[data-rc-find]')) > 3 && !(await count(t, 'mark[data-rc-find]'))); await agree('and moves no mark', hers, tail); await s.keyboard.press('Control+a'); await s.keyboard.press('Backspace'); await s.locator('.q-num').click()
    await btn(s, 'Text size').click(); await s.locator('.q-menu button').last().click(); await s.keyboard.press('Escape'); await agree('marks stay on their words when her text is larger', hers, tail); await shot(s, 'larger')
    await s.setViewportSize({ width: 820, height: 1100 }); await s.waitForTimeout(300); await agree('and in one narrow column', hers, tail); await shot(s, 'narrow'); const col = await s.evaluate(() => [document.querySelector('.q-left').getBoundingClientRect().width, document.documentElement.scrollWidth]); check('the passage has the width, and nothing runs sideways', col[0] > 800 && col[1] <= 820, col)
    await s.setViewportSize({ width: 1280, height: 660 })
    // Connection lost, then a refresh.
    const n = [await count(t, his), await count(t, hers)]; await s.context().setOffline(true); b.cut(); await s.locator('.q-left').evaluate((e) => { e.scrollTop = 200 }); await pick(s, 'Pen'); await under(s, mid); check('she can keep marking offline', (await count(s, hers)) === n[1] + 1); await s.context().setOffline(false); await until('and it arrives', async () => (await count(t, hers)) === n[1] + 1, 14000)
    await Promise.all([s.reload({ waitUntil: 'domcontentloaded' }), t.reload({ waitUntil: 'domcontentloaded' })]); await until('a refresh brings the passage and every mark back', async () => (await count(t, his)) === n[0] && (await count(s, his)) === n[0] && (await count(t, hers)) === n[1] + 1 && (await count(s, hers)) === n[1] + 1, 25000); await agree('on the same words', hers, mid)
  }
  if (part === 'pair') {
    const [pt, sec, set] = (process.env.PAIR ?? '123 4 2').split(' '); await start(`PT${pt} S${sec} P${set}`, `PrepTest ${pt} · Section ${sec} · Passage ${set}`)
    check('both passages are on the page with no way to hide one', /Passage A/.test(await s.locator(P).innerText()) && /Passage B/.test(await s.locator(P).innerText()) && !(await count(s, '.q-segments')) && !(await count(t, '.q-segments'))); await same('every line breaks in the same place on both'); await shot(s, 'pair')
    // A card and the whiteboard leave the passage in view.
    await btn(t, 'Put a card on', false).click(); await t.locator('.live-pick .live-line button').nth(2).click(); for (const p of [s, t]) { await p.locator('.live-side').waitFor(); const c = await p.locator('.live-side').boundingBox(), l = await p.locator('.q-left').boundingBox(); check('the card covers the question and not the passage', Math.abs(c.x - l.x - l.width) < 3, [c.x, l.x + l.width]) } await shot(t, 'card'); await btn(t, 'Close card').click()
    await btn(t, 'Whiteboard').click(); await s.locator('.live-canvas canvas').first().waitFor({ timeout: 30000 }); await shot(s, 'board'); check('the whiteboard too', Math.abs((await s.locator('.live-board').boundingBox()).x - (await s.locator('.q-left').boundingBox()).width) < 3); await btn(t, 'Whiteboard').click(); await until('closed', async () => !(await count(s, '.live-side')))
    // Hidden choices.
    await btn(t, 'More').click(); await btn(t, 'Hide answer choices').click(); await until('choices can be hidden', async () => !(await s.locator('.q-row').first().isVisible()) && (await s.getByText('Say what the answer should be').isVisible())); await shot(s, 'hidden'); await btn(t, 'More').click(); await btn(t, 'Show answer choices').click(); await until('and shown', () => s.locator('.q-row').first().isVisible())
    await btn(t, 'Said aloud', false).count(); await t.getByRole('button', { name: /said aloud/ }).click(); await btn(t, 'Casey said C').click(); await until('an answer said aloud counts', async () => /Submitted/.test(await t.locator('.live-here').innerText())); await btn(s, 'Flag question').click(); await until('and it can be flagged after', () => t.getByLabel('Flagged').isVisible())
    // Logical Reasoning in the same session, and back.
    await btn(t, 'Put a question on', false).click(); await btn(t, 'Logical Reasoning').click(); await t.locator('.live-pick .live-find input').fill('pt101 s2 q14'); await until('found', async () => (await t.locator('.live-pick .live-line b').first().innerText()).includes('Section 2 · Question 14')); await t.locator('.live-pick .live-line button').first().click()
    await until('a Logical Reasoning question follows on its own page', async () => (await count(s, '.q-stim')) === 1 && !(await count(s, P)) && (await s.locator('.q-screen').getAttribute('data-subject')) === 'lr'); await btn(t, 'Next question').click(); await until('and the passage comes back at its next question', async () => (await count(s, P)) === 1 && (await count(t, P)) === 1)
    // One question alone, by type.
    await btn(t, 'Put a question on', false).click(); await t.locator('.live-pick .live-find input').fill('pt101 s1 q3'); await until('one question can be found by number', async () => (await count(t, '.live-pick .live-line')) === 1 && (await t.locator('.live-pick .live-line b').innerText()) === 'PrepTest 101 · Section 1 · Question 3'); await t.locator('.live-pick .live-find input').fill('main point law'); await until('or by type and topic', async () => (await count(t, '.live-pick .live-line')) > 5); await shot(t, 'search'); await t.locator('.live-pick .live-find input').fill('zzzz'); await until('or not at all', () => t.getByText('No passage or question matches that.').isVisible())
    // The download fails on the student's side.
    // Only the answer-free question file goes to a student. Hold its first
    // request until the loading state is visible, then let the retry through.
    let failFirst
    const held = new Promise((resolve) => { failFirst = resolve })
    let requested = false
    await s.context().route('**/__live-data/fronts/PT103.json', async (route) => {
      requested = true
      await held
      await route.abort()
    }, { times: 1 })
    await t.locator('.live-pick .live-find input').fill('pt103 s')
    await t.locator('.live-pick .live-line button').first().click()
    await until('a slow passage says so', () => requested && s.getByText('Loading the question…').isVisible())
    failFirst()
    await until('and opens once it can', async () => (await count(s, P)) === 1 && (await on(s)).includes('PrepTest 103'), 20000)
  }
} catch (e) { check('ran to the end: ' + e.message.split('\n').slice(0, 4).join(' '), false); await shot(t, `${part}-err-t`); await shot(s, `${part}-err-s`) }
check('no page errors', !r.faults.length, r.faults.slice(0, 5))
const bad = done(); setTimeout(() => process.exit(bad ? 1 : 0), 8000).unref(); await r.stop(); process.exit(bad ? 1 : 0)
