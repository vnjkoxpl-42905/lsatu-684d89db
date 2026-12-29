import './peek.css'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { useLocation } from 'react-router-dom'
import { PeekArt } from './PeekArt'
import type { Peek, PeekLink } from './navPeeks'

type Work = { id: string; label: string; detail?: string; onClick: () => void }
type Shown = { id: string; x: number; way: number }

/** How long the pointer must rest on a link, how long it may cross a neighbour on its way down, and how long it may stray. */
const rest = 110, cross = 70, stray = 320
/** Stands for the panel itself wherever a link's id would. */
const inside = ' panel'

/**
 * One panel for the whole top bar. It opens under the link the pointer rests on, slides to the next one, and lists the
 * pages inside. The links themselves still go straight to their page. Touch never opens it; Arrow Down does.
 */
export function NavPeek({ peeks, names, work, nav, go, children }: {
  peeks: Record<string, Peek>; names: Record<string, string>; work: Work[]; nav: RefObject<HTMLElement>; go: (path: string) => void; children: ReactNode
}) {
  const location = useLocation()
  const [shown, setShown] = useState<Shown | null>(null)
  const [open, setOpen] = useState(false)
  const [height, setHeight] = useState<number>()
  const panel = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const timer = useRef<number>()
  const over = useRef<string>()
  const trail = useRef<{ x: number; y: number; at: number }[]>([])
  const hide = useCallback(() => { clearTimeout(timer.current); over.current = undefined; setOpen(false) }, [])
  const link = (id: string) => nav.current?.querySelector<HTMLElement>(`[data-id="${id}"]`)

  function show(id: string) {
    clearTimeout(timer.current)
    const at = link(id)?.getBoundingClientRect(), wide = panel.current?.offsetWidth ?? 0
    if (!at || !panel.current) return
    const x = Math.max(10, Math.min(window.innerWidth - wide - 10, at.left - 22))
    setShown(was => ({ id, x, way: was && open ? Math.sign(x - was.x) : 0 }))
    setOpen(true)
  }
  useLayoutEffect(() => { if (shown) setHeight(body.current?.offsetHeight) }, [shown])
  useEffect(hide, [location.key, hide])
  // The link stays lit while its panel is open, even once the pointer has moved into the panel.
  useEffect(() => {
    const lit = open && shown ? link(shown.id) : null
    lit?.setAttribute('data-peek', 'true')
    return () => lit?.removeAttribute('data-peek')
  })
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!open) return
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (panel.current?.contains(document.activeElement)) link(shown!.id)?.focus()
      hide()
    }
    document.addEventListener('keydown', key)
    window.addEventListener('resize', hide)
    return () => { document.removeEventListener('keydown', key); window.removeEventListener('resize', hide) }
  })

  const move = (e: PointerEvent) => {
    trail.current = [...trail.current.filter(point => e.timeStamp - point.at < 120), { x: e.clientX, y: e.clientY, at: e.timeStamp }]
  }
  /** Whether the pointer is moving and its path, carried on, meets the open panel. The way from a link to a row can cross the next link. */
  const heading = () => {
    const from = trail.current[0], now = trail.current[trail.current.length - 1], to = panel.current?.getBoundingClientRect()
    if (!to || !now || performance.now() - now.at > 120 || now.y <= from.y) return false
    const x = now.x + (now.x - from.x) * Math.max(0, to.top - now.y) / (now.y - from.y)
    return x > to.left && x < to.right
  }
  /** Changes the panel after a wait, but never while the pointer is on its way into it. */
  const after = (wait: number, change: () => void) => {
    timer.current = window.setTimeout(() => heading() ? after(60, change) : change(), wait)
  }
  const hover = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return
    const at = e.target as Element
    const id = panel.current?.contains(at) ? inside : at.closest<HTMLElement>('nav [data-id]')?.dataset.id
    if (id === over.current) return
    over.current = id
    clearTimeout(timer.current)
    // Reaching the panel cancels the close that leaving the link began, so it stays for as long as the pointer does.
    if (id === inside) return
    if (id && peeks[id]) { if (!open || id !== shown?.id) after(open ? cross : rest, () => show(id)) }
    else if (open) after(id ? cross : stray, hide)
  }
  const leave = () => { over.current = undefined; clearTimeout(timer.current); if (open) timer.current = window.setTimeout(hide, stray) }
  const rows = () => [...panel.current!.querySelectorAll<HTMLElement>('button')]
  const keys = (e: KeyboardEvent) => {
    const id = (e.target as Element).closest<HTMLElement>('nav [data-id]')?.dataset.id
    if (id && peeks[id] && e.key === 'ArrowDown') { e.preventDefault(); show(id); requestAnimationFrame(() => rows()[0]?.focus()); return }
    if (!panel.current?.contains(e.target as Node) || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
    e.preventDefault()
    const all = rows(), at = all.indexOf(e.target as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)
    if (at < 0) link(shown!.id)?.focus()
    else all[Math.min(at, all.length - 1)].focus()
  }
  const pressed = (e: MouseEvent) => { if ((e.target as Element).closest('button')) hide() }
  const blurred = (e: FocusEvent) => { if (panel.current?.contains(e.target) && !panel.current.contains(e.relatedTarget)) hide() }

  const peek = shown ? peeks[shown.id] : undefined
  const next = shown?.id === 'my-work' ? work.slice(0, 3) : []
  const pair = peek?.links.filter(item => item.sheets) ?? []
  const row = (item: PeekLink, sheets = 0) => <button type="button" key={item.path} tabIndex={open ? undefined : -1} onClick={() => go(item.path)}>
    {sheets > 0 && <i aria-hidden="true">{Array.from({ length: sheets }, (_, i) => <b key={i}>{i + 1}</b>)}</i>}
    <span>{item.label}<em>{item.detail}</em></span>{!!item.count && <span className="s-count">{item.count}</span>}</button>
  return <div className="s-peeks" data-open={open ? shown?.id : undefined} onPointerOver={hover} onPointerMove={move} onPointerLeave={leave} onKeyDown={keys} onClickCapture={pressed} onBlur={blurred}>
    {children}
    <div ref={panel} className="s-peek" data-open={open} data-fresh={!shown?.way} role="group" aria-label={shown ? `Inside ${names[shown.id]}` : undefined} aria-hidden={!open}
      style={{ transform: `translateX(${shown?.x ?? 0}px)`, height }}>
      {peek && shown && <div ref={body} key={shown.id} className="s-peek-body" data-art={peek.art} style={{ '--way': shown.way } as CSSProperties}>
        <div className="s-peek-links">
          {peek.links.map(item => pair.length < 2 || !item.sheets ? row(item)
            : item === pair[0] ? <div key="pair" className="s-peek-pair">{pair.map(one => row(one, one.sheets))}</div> : null)}
          {next.length > 0 && <div role="group" aria-label="Next up"><small aria-hidden="true">Next up</small>
            {next.map(item => <button type="button" key={item.id} tabIndex={open ? undefined : -1} onClick={item.onClick}><span>{item.label}{item.detail && <em>{item.detail}</em>}</span></button>)}</div>}
        </div>
        <div className="s-peek-art"><PeekArt name={peek.art}/></div>
      </div>}
    </div>
  </div>
}
