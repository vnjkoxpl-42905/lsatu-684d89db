import * as React from 'react'
import { createRoot } from 'react-dom/client'
import '@/components/drill/question/question.css'
import '@/features/live/live.css'
import { LiveQuestion } from '@/features/live/LiveQuestion'
import { START, step } from '@/features/live/model'
import type { LRQuestion } from '@/lib/questionLoader'
import questions from './questions.json'
import expected from './expected.json'
/** Lays out real questions the way a live session does and compares every line break with the laptop this file was made on. */
const list = questions as unknown as LRQuestion[], want = expected as Record<string, number[][]>
const item = (qid: string) => step(START, { k: 'open', qid }, 0).items[qid]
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
      <LiveQuestion question={q} number={i + 1} item={item(q.qid)} side="s" name="" send={() => {}} mode="none" size={1} search="" locked={false} notes={null} /></div></div>)}
  </>
}
createRoot(document.getElementById('root')!).render(<Page />)
