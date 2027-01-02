// Other accounts, a second teacher tab, explanations, hidden choices, keyboard, dark theme and small windows.
import { room, checker, APP, PEOPLE, SHOTS } from './kit.mjs'
const { check, until, done } = checker(), scheme = process.argv[2] ?? 'light'
const r = await room({ scheme }), { backend: b } = r
const open = (p, path) => p.goto(APP + path, { waitUntil: 'domcontentloaded', timeout: 20000 })
const btn = (p, name, exact = true) => p.getByRole('button', { name, exact })
const said = (who) => b.log.filter((l) => l.who === PEOPLE[who].id)
try {
  await b.sql.unsafe(`create table lr_questions(id text, preptest int, section int, question_number int, question_type text, correct_choice text); create table lr_answer_choices(question_id text, letter text, choice_text text, tag text, student_percent int, is_correct boolean);
    create table lr_explanations(id text, question_id text, style text); create table lr_explanation_steps(explanation_id text, position int, label text, body text); create table lr_explanation_choice_notes(explanation_id text, letter text, body text);
    insert into lr_questions values ('q',101,2,14,'Agree/Disagree','A'); insert into lr_explanations values ('e','q','standard');
    insert into lr_answer_choices select 'q', l, 'x', 'Out of Scope', 20, l = 'A' from unnest(array['A','B','C','D','E']) l; insert into lr_explanation_choice_notes select 'e', l, 'Sample note for choice ' || l || E'\\n\\nIt is **far** too *strong*.' from unnest(array['A','B','C','D','E']) l;
    grant select on lr_questions, lr_answer_choices, lr_explanations, lr_explanation_steps, lr_explanation_choice_notes to authenticated`)
  const t = await r.person('joshua', { width: 1280, height: 720 }), s = await r.person('casey', { width: 1366, height: 768 }), d = await r.person('drew'), o = await r.person('other')
  const deniedRequests = []; let watchDenied = false; d.on('request', (request) => { if (watchDenied && /\/rpc\/live_|_bank\.generated|\/data\/rc\/RC-PT/i.test(request.url())) deniedRequests.push(request.url()) })
  await Promise.all([open(d, '/classroom'), open(s, '/live'), open(t, `/teacher/live/${PEOPLE.casey.id}`), open(o, `/teacher/live/${PEOPLE.drew.id}`)])
  await until('/live waits when nothing is open', () => s.getByText('No live session right now').isVisible(), 20000)
  await until('a student not on the list cannot be started with', () => o.getByText('not open for this student yet').isVisible())
  await t.locator('.live-find input').fill('PT101 S2 Q14'); await until('found', async () => (await t.locator('.live-line b').first().innerText()).includes('Question 14'))
  await t.locator('.live-line button').first().click()
  await until('/live opens the session by itself', () => s.locator('.q-row').first().isVisible(), 12000)
  await d.waitForTimeout(500)
  check('a student not on the list makes no live calls at all', said('drew').length === 0, said('drew').slice(0, 2))
  check('and sees no Join bar', !(await d.locator('.live-join').count()))
  watchDenied = true; await open(d, '/live'); await until('a non-tester is stopped at the Live gate', () => d.getByText('Live Session is not available for this account').isVisible(), 15000); watchDenied = false
  check('a non-tester makes no live RPC or bank request', deniedRequests.length === 0, deniedRequests)
  const id = (await b.sql`select id from live_sessions`)[0].id
  check('another student cannot read it by its id', await b.as(PEOPLE.drew.id, (x) => x`select live_state(${id}, 0)`).then(() => false, () => true))

  // Choices hidden until he shows them.
  await btn(t, 'More').click(); await btn(t, 'Hide answer choices').click()
  await until('student sees no choices', async () => !(await s.locator('.q-row').count()) && (await s.getByText('Say what the answer should be').isVisible()))
  await btn(t, 'More').click(); await btn(t, 'Show answer choices').click()
  await until('choices come back', () => s.locator('.q-row').first().isVisible())
  // Keyboard only.
  await s.locator('.q-letter').nth(1).focus(); await s.keyboard.press('Enter')
  await until('Enter on a letter picks it', async () => (await t.locator('.live-known').innerText()).includes('B'))
  check('the chosen letter has no cross-out control', !(await btn(s, 'Cross out choice B').count()))
  // Each person rubs out only their own.
  const drag = async (p, a, z) => { const x = await p.locator('.q-stim').boundingBox(); await p.mouse.move(x.x + a, x.y + 12); await p.mouse.down(); await p.mouse.move(x.x + z, x.y + 12, { steps: 6 }); await p.mouse.up() }
  await btn(t, 'Yellow highlighter').click(); await drag(t, 70, 200); await until('his mark reaches the student', async () => (await s.locator('.live-mark[data-by=t]').count()) === 1)
  await btn(s, 'Eraser').click(); await drag(s, 20, 260); await s.waitForTimeout(500); check('the student cannot erase it', (await t.locator('.live-mark[data-by=t]').count()) === 1 && (await s.locator('.live-mark[data-by=t]').count()) === 1)
  await btn(t, 'Eraser').click(); await drag(t, 20, 260); await until('he can, and it goes on both', async () => !(await t.locator('.live-mark').count()) && !(await s.locator('.live-mark').count()))
  await btn(s, 'Flag question').click(); await until('flag shows for him', () => t.getByLabel('Flagged').isVisible())
  // A second tab of his, with a line-up made in the first.
  await btn(t, 'Put a question on', false).click(); await t.locator('.live-pick .live-find input').fill('pt102 s2 q3'); await t.waitForTimeout(250); await t.getByRole('button', { name: /^Line up/ }).first().click(); await t.keyboard.press('Escape')
  const t2 = await t.context().newPage(); await open(t2, `/teacher/live/${PEOPLE.casey.id}`)
  await until('a second tab opens the same session with his line-up', () => btn(t2, 'Next question').isVisible(), 15000)
  await btn(t2, 'Put a question on', false).click(); await t2.locator('.live-pick .live-find input').fill('pt102 s2 q5'); await t2.waitForTimeout(250); await t2.getByRole('button', { name: /^Line up/ }).first().click()
  await btn(t, 'Put a question on', false).click()
  await until('and the first tab gets the change', async () => (await t.locator('.live-pick').innerText()).includes('Question 5'), 4000)
  await t.keyboard.press('Escape'); await t2.close()
  check('the student is never told about the line-up', !said('casey').some((l) => /"queue"/.test(l.text)))
  // Explanations.
  // A click already heading toward Said aloud must never reveal a new submission.
  const spokenTargets = []
  for (const width of [690, 1024, 1280]) {
    await t.setViewportSize({ width, height: 720 })
    const box = await btn(t, 'Record an answer', false).boundingBox()
    spokenTargets.push({ width, x: box.x + box.width / 2, y: box.y + box.height / 2 })
  }
  await btn(s, 'Submit').click()
  await btn(t, 'Show answer').waitFor()
  for (const { width, x, y } of spokenTargets) {
    await t.setViewportSize({ width, height: 720 })
    const hit = await t.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.q-moves button')?.textContent, [x, y])
    check('the spoken-answer target is safe at ' + width, !hit, hit)
    if (!hit) await t.mouse.click(x, y)
  }
  check('the student still has no verdict', await btn(t, 'Show answer').isVisible() && !(await s.locator('.q-verdict').count()))
  check('the submitted timer stays legible', await btn(t, 'Timer').evaluate(el => getComputedStyle(el).opacity === '1'))
  await btn(t, 'Show answer').click(); await btn(t, 'Show explanations').click()
  await until('explanations open on the student side', () => s.getByText('Sample note for choice C').isVisible())
  check('marked words are drawn, not typed', (await s.locator('.note-prose__para strong').first().innerText()) === 'far' && !(await s.locator('.live-app').innerText()).includes('*'))
  check('no Help button over the question', !(await btn(s, 'Get help from Joshua').count()))
  await s.screenshot({ path: SHOTS + `e1-explained-${scheme}.png` })
  await btn(t, 'Hide answer').click(); await until('and close again', async () => !(await s.getByText('Sample note for choice C').isVisible().catch(() => false)))
  await btn(t, 'Next question').click(); await until('next', async () => (await s.locator('.q-top').innerText()).includes('PrepTest 102'))
  // Small windows: nothing cut off, nothing sideways.
  const fits = (p) => p.evaluate(() => { const w = innerWidth, h = innerHeight; return [...document.querySelectorAll('.q-foot button,.q-top button,.live-here')].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== 'hidden').filter((e) => { const x = e.getBoundingClientRect(); return x.left < -1 || x.right > w + 1 || x.bottom > h + 1 }).map((e) => (e.getAttribute('aria-label') ?? e.textContent) + ' ' + Math.round(e.getBoundingClientRect().right)).concat(document.documentElement.scrollWidth > w ? ['sideways scroll'] : []) })
  await btn(t, 'Put a card on', false).click(); await t.locator('.live-pick .live-line button').nth(2).click(); await until('card up', () => s.locator('.live-side').isVisible())
  for (const [w, h] of [[1024, 700], [820, 1100], [390, 800]]) {
    await s.setViewportSize({ width: w, height: h }); await s.waitForTimeout(250); const cut = await fits(s); check(`student ${w}: everything fits`, !cut.length, cut)
    const box = await s.locator('.live-side').boundingBox(); check(`student ${w}: card is usable`, box.width >= 330 && (await s.locator('.live-reply textarea').isVisible()), box)
    await s.screenshot({ path: SHOTS + `e2-student-card-${w}-${scheme}.png` })
  }
  for (const [w, h] of [[1440, 900], [1280, 720], [1024, 700]]) { await t.setViewportSize({ width: w, height: h }); await t.waitForTimeout(250); const cut = await fits(t); check(`teacher ${w}: everything fits`, !cut.length, cut); await t.screenshot({ path: SHOTS + `e3-teacher-card-${w}-${scheme}.png` }) }
  await btn(t, 'Close card').click(); await until('card gone', async () => !(await s.locator('.live-side').count()))
  for (const w of [1024, 820, 390]) { await s.setViewportSize({ width: w, height: 800 }); await s.waitForTimeout(250); const cut = await fits(s); check(`student question ${w}: fits`, !cut.length, cut); await s.screenshot({ path: SHOTS + `e4-student-${w}-${scheme}.png` }) }
  // He opens another live page for the same student: same session, not a second one.
  check('one session only', (await b.sql`select count(*)::int n from live_sessions`)[0].n === 1)
} catch (e) { check('ran to the end: ' + e.message.split('\n').slice(0, 3).join(' '), false); let i = 0; for (const c of r.browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: SHOTS + `err-e${i++}.png` }).catch(() => {}) }
console.log('page errors', r.faults.slice(0, 8))
await r.stop(); process.exit(done() ? 1 : 0)
