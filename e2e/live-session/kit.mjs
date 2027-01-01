// Two signed-in people in two separate browsers, on the real app and the local backend.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { PEOPLE, signIn, startBackend } from './backend.mjs'
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? 'C:/Users/Joshu/dev/agent-browser/package.json')('playwright')
/** SLOT=1, 2, 3 gives a run its own ports, so several can go at once. */
const SLOT = Number(process.env.SLOT ?? 0), PORT = (process.env.SMALL ? 5198 : 5199) + 10 * SLOT, API = 54431
export const APP = `http://127.0.0.1:${PORT}`
export const SHOTS = process.env.SHOTS ?? new URL('./dist/shots/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')
export { PEOPLE }
export async function room({ sizes = {}, scheme = 'light' } = {}) {
  mkdirSync(SHOTS, { recursive: true })
  // Started fresh each time: a running preview does not see a rebuilt copy.
  const [backend, site] = await Promise.all([startBackend({ port: API + SLOT, pg: 55471 + 10 * SLOT }), preview({ preview: { port: PORT }, configFile: fileURLToPath(new URL('./app.vite.config.ts', import.meta.url)), logLevel: 'error' })])
  const browser = await chromium.launch({ headless: true, args: SLOT ? [`--host-resolver-rules=MAP 127.0.0.1:${API} 127.0.0.1:${API + SLOT}`] : [], executablePath: process.env.CHROME ?? 'C:/Users/Joshu/dev/agent-browser/chromium/chrome.exe' })
  const faults = [], outside = new Set(), made = []
  const person = async (key, size = { width: 1440, height: 900 }) => {
    const context = await browser.newContext({ viewport: sizes[key] ?? size, colorScheme: scheme })
    made.push(context); context.setDefaultTimeout(6000)
    // Nothing may reach the live project or anywhere else.
    await context.route((u) => u.hostname !== '127.0.0.1' && u.protocol.startsWith('http'), (r) => { outside.add(new URL(r.request().url()).hostname); return r.abort() })
    if (key) await context.addInitScript(([s, t]) => { localStorage.setItem('sb-127-auth-token', s); localStorage.setItem('lsatu-theme', t) }, [JSON.stringify(signIn(PEOPLE[key])), scheme])
    const page = await context.newPage()
    page.on('pageerror', (e) => faults.push(`${key}: ${e.message}`))
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) faults.push(`${key}: ${m.text().slice(0, 300)}`) })
    return page
  }
  return { backend, browser, person, faults, outside, stop: async () => { for (const c of made) await c.close().catch(() => {}); await browser.close(); site.httpServer.closeAllConnections(); site.httpServer.close(); await backend.stop() } }
}
export function checker() {
  let pass = 0; const bad = []
  const check = (name, ok, saw) => { if (ok) pass++; else { bad.push(name); console.log('FAIL', name, saw === undefined ? '' : JSON.stringify(saw)?.slice(0, 400)) } }
  /** Waits for it to become true, so a check never depends on a fixed pause. */
  const until = async (name, fn, ms = 6000) => { const end = Date.now() + ms; let saw; for (;;) { try { saw = await fn(); if (saw) return check(name, true) } catch (e) { saw = e.message.split('\n')[0] } if (Date.now() > end) return check(name, false, saw); await new Promise((r) => setTimeout(r, 60)) } }
  return { check, until, done: () => { console.log(bad.length ? `${bad.length} FAILED, ${pass} passed` : `PASS ${pass} checks`); return bad.length } }
}
