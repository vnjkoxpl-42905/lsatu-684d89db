import * as React from 'react'
import { createRoot } from 'react-dom/client'
import '@/components/drill/question/question.css'
import '@/features/live/live.css'
import { LiveQuestion } from '@/features/live/LiveQuestion'
import { DrawTools } from '@/features/live/DrawTools'
import { isDraw, type Tool } from '@/features/live/Ink'
import { START, step, type Action, type Side } from '@/features/live/model'
import type { LRQuestion } from '@/lib/questionLoader'
import questions from './questions.json'
import expected from './expected.json'
/** Lays out real questions the way a live session does and compares every line break with the laptop this file was made on. */
const list = questions as unknown as LRQuestion[], want = expected as Record<string, number[][]>
const asked = (q: LRQuestion) => ({ title: `PrepTest ${q.pt} · Section ${q.section} · Question ${q.qnum}`, type: q.qtype, answer: q.correctAnswer, stem: q.questionStem, lr: q })
const item = (qid: string) => step(START, { k: 'open', qid }, 0, 't').items[qid]
/** For each block of text: the number of the word that starts each line. */
function read(root: Element) {
  return [...root.querySelectorAll('.q-stim,.q-stem,.q-text')].map((el) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), starts: number[] = []
    let word = 0, last = -1e9
    for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const m of n.textContent!.matchAll(/\S+/g)) {
      const r = document.createRange(); r.setStart(n, m.index!); r.setEnd(n, m.index! + 1)
      const box = r.getBoundingClientRect(); if (box.top > last + box.height * 0.5) { starts.push(word); last = box.top } word++
    }
    return starts
  })
}
function Page() {
  const [out, setOut] = React.useState<Record<string, number[][]> | null>(null)
  React.useEffect(() => { void document.fonts.ready.then(async () => {
    await Promise.all(['470 18px News693', '450 18px Inter693', '600 18px Inter693'].map((f) => document.fonts.load(f)))
    requestAnimationFrame(() => requestAnimationFrame(() => setOut(Object.fromEntries([...document.querySelectorAll('[data-q]')].map((el) => [el.getAttribute('data-q')!, read(el)])))))
  }) }, [])
  React.useEffect(() => { (window as never as { result: unknown }).result = out }, [out])
  const lines = out ? Object.values(out).flat().reduce((n, b) => n + b.length, 0) : 0
  const bad = out ? Object.keys(want).filter((q) => JSON.stringify(out[q]) !== JSON.stringify(want[q])) : []
  const narrow = innerWidth < 1000
  return <>
    <p id="verdict" style={{ font: '600 22px/1.4 system-ui', margin: 0, padding: '20px 28px', borderBottom: '1px solid #ccc' }}>
      {!out ? 'Checking…' : narrow ? 'Make this window at least 1000 pixels wide, then refresh.' : bad.length ? `${bad.length} of ${list.length} questions break lines differently here: ${bad.join(', ')}` : `Same on this laptop. ${list.length} questions, ${lines} lines, every line breaks in the same place.`}
      <br /><small style={{ font: '400 13px system-ui' }}>{navigator.userAgent}</small></p>
    {list.map((q, i) => <div key={q.qid} data-q={q.qid} className="q-screen" style={{ height: 760, borderBottom: '6px solid #ddd' }}><div className="q-stage">
      <LiveQuestion asked={asked(q)} item={item(q.qid)} side="s" name="" send={() => {}} tool="none" size={1} search="" locked={false} notes={null} /></div></div>)}
  </>
}
/** #draw: one question to draw on. The browser driver does the drawing and asks where things landed. */
function Draw() {
  const q = list[0], n = React.useRef(1)
  const off = (text: string) => q.stimulus.indexOf(text)
  const [s, act] = React.useReducer((was: typeof START, [e, by]: [Action, Side]) => step(was, e, n.current++, by), step(START, { k: 'open', qid: q.qid }, 0, 't'))
  const [side, setSide] = React.useState<Side>('s'), [tool, setTool] = React.useState<Tool>('none')
  const send = (e: Action) => act([e, side]), it = s.items[q.qid]
  React.useEffect(() => { (window as never as { api: unknown }).api = {
    set: (to: Side, t: Tool) => { setSide(to); setTool(t) }, state: () => ({ pick: it.pick, mine: it.drawn.filter((d) => d.by === 's').length, lit: it.lit, tool, drawing: isDraw(tool) }),
    /** The same marks everywhere, as if they came from the other laptop. */
    fixed: () => {
      const a = (text: string) => ({ sec: 'stimulus' as const, off: off(text) }), t = (d: object) => act([{ k: 'ink', op: 'draw', d } as Action, 't'])
      t({ id: 'f-pen', kind: 'pen', a: a('comprehensive'), pts: [0, 1.3, 3, 1.45, 6, 1.3] }); t({ id: 'f-arrow', kind: 'arrow', a: a('comprehensive'), p: [1, 1.5], b: a('normal amounts'), q: [0, 0] })
      t({ id: 'f-text', kind: 'text', a: a('can relax'), p: [0, 2], text: 'the gap' }); act([{ k: 'ink', op: 'add', h: { id: 'f-line', section: 'stimulus', start: off('normal amounts'), end: off('normal amounts') + 14, text: 'normal amounts', color: 'underline' } }, 't'])
    },
    words: (text: string) => { const el = document.querySelector('.q-stim')!, w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let x = w.nextNode(); x; x = w.nextNode()) { const i = x.textContent!.indexOf(text); if (i < 0) continue; const g = document.createRange(); g.setStart(x, i); g.setEnd(x, i + text.length); const b = g.getClientRects()[0], sheet = document.querySelector<HTMLElement>('.live-sheet')!; return { x: b.left, y: b.top, w: b.width, h: b.height, em: parseFloat(getComputedStyle(el).fontSize) * sheet.getBoundingClientRect().width / sheet.offsetWidth } } return null },
    box: (sel: string) => { const all = document.querySelectorAll(sel), b = all[all.length - 1]?.getBoundingClientRect(); return b ? { x: b.left, y: b.top, w: b.width, h: b.height, n: all.length } : { n: 0 } },
  } })
  return <div data-q={q.qid} className="q-screen" style={{ height: 760 }}><div style={{ height: 40 }}><DrawTools side={side} tool={tool} setTool={setTool} lit={it.lit} send={send} points disabled={false} /></div>
    <div className="q-stage"><LiveQuestion asked={asked(q)} item={it} side={side} name="" send={send} tool={tool} setTool={setTool} size={1} search="" locked={false} notes={null} /></div></div>
}
// #control: slightly wider letters, which the line check must catch or it proves nothing.
if (location.hash === '#control') document.head.append(Object.assign(document.createElement('style'), { textContent: '.q-stim{letter-spacing:.12px!important}' }))
createRoot(document.getElementById('root')!).render(location.hash === '#draw' ? <Draw /> : <Page />)
