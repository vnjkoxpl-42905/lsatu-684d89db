// Makes dist/lines/index.html: a check to open on the other laptop. node lines/make.mjs
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url)), app = path.resolve(here, '../../..'), data = path.join(app, 'public/data')
const files = readdirSync(data).filter((f) => /^PT\d+-S\d-LR\.json$/.test(f)), pick = []
for (let i = 0; i < 40; i++) {
  const f = files[Math.floor((i * files.length) / 40)], raw = JSON.parse(readFileSync(path.join(data, f), 'utf8')), all = raw.questions ?? raw, q = all[(i * 7) % all.length]
  pick.push({ qid: `${f.slice(0, -8)}-${i}`, stimulus: q.stimulus, questionStem: q.questionStem ?? q.stem, answerChoices: q.answerChoices ?? q.choices })
}
if (pick.some((q) => !q.questionStem || !q.answerChoices)) throw new Error('unexpected question shape: ' + Object.keys(pick[0]))
writeFileSync(path.join(here, 'questions.json'), JSON.stringify(pick))
const build = () => execFileSync(process.execPath, [path.join(app, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'error', '--config', path.join(here, '../vite.config.ts')], { cwd: app, env: { ...process.env, LINES: '1' }, stdio: 'inherit' })
const { chromium } = createRequire('C:/Users/Joshu/dev/agent-browser/package.json')('playwright')
const measure = async (opts, args = [], css = '') => {
  const b = await chromium.launch({ headless: true, executablePath: 'C:/Users/Joshu/dev/agent-browser/chromium/chrome.exe', args }), p = await b.newPage(opts)
  if (css) await p.addInitScript((c) => addEventListener('DOMContentLoaded', () => { document.head.append(Object.assign(document.createElement('style'), { textContent: c })) }), css)
  await p.goto(pathToFileURL(path.join(here, '../dist/lines/index.html')).href); await p.waitForFunction('window.result', null, { timeout: 15000 })
  const got = await p.evaluate('window.result'), says = await p.locator('#verdict').innerText(); await b.close(); return { got, says }
}
if (!process.argv.includes('--measure')) {
  writeFileSync(path.join(here, 'expected.json'), '{}'); build()
  writeFileSync(path.join(here, 'expected.json'), JSON.stringify((await measure({ viewport: { width: 1440, height: 900 } })).got)); build()
}
const tries = [['same size', { width: 1440, height: 900 }, 1], ['MacBook Air 13', { width: 1470, height: 836 }, 2], ['MacBook Pro 14', { width: 1512, height: 860 }, 2], ['MacBook Pro 16', { width: 1728, height: 1000 }, 2], ['small window', { width: 1024, height: 640 }, 2], ['125% Windows', { width: 1536, height: 730 }, 1.25]]
const jobs = tries.flatMap(([name, viewport, deviceScaleFactor]) => [[], ['--font-render-hinting=none', '--enable-font-subpixel-positioning', '--disable-lcd-text']].map((args) => async () =>
  `${name.padEnd(16)} ${args.length ? 'mac-like text' : 'normal text  '} ${(await measure({ viewport, deviceScaleFactor }, args)).says.split('\n')[0]}`))
// Slightly wider letters must be caught, or the check proves nothing.
jobs.push(async () => `control, must differ: ${(await measure({ viewport: tries[0][1] }, [], '.q-stim{letter-spacing:.12px!important}')).says.split('\n')[0].slice(0, 60)}`)
while (jobs.length) console.log((await Promise.all(jobs.splice(0, 4).map((j) => j()))).join('\n'))
