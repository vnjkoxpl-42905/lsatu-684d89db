import { useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { along, gapTo, landing, type Dock, type ToolbarPosition } from './toolbarPosition'

type Point = { x: number; y: number }
type Held = { id: number; from: Point; at: Point; grab: Point; slack: Point; dock: Dock; button: Element | null; trail: (Point & { t: number })[]; moved: boolean }

/** A share of the page's width, as CSS. */
export const acrossPage = (x: number) => `calc(var(--page) * ${x})`
/** The spring that pulls the toolbar home. It is just short of critical, so it arrives quickly and does not wobble. */
const pull = 300, drag = 30
/** How close to an edge, in pixels, the magnet takes hold while the toolbar is still in the hand. */
const reach = 96
/** How far past its resting place a hard flick may push it. */
const give = 4
const ease = 'cubic-bezier(.2,.85,.25,1)'
/** The width students can see, without the scrollbar. */
const pageWidth = () => document.documentElement.clientWidth || window.innerWidth
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const middle = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }
const buttons = (el: Element) => [...el.children].filter((node): node is HTMLElement => node instanceof HTMLButtonElement)

/**
 * Lets the toolbar be dragged or flicked by any part of it, and snaps it to the left, right or bottom edge.
 *
 * CSS always holds the resting place. While the toolbar moves, `--off-x` and `--off-y` say how far it is from there, so
 * a change of edge, size or window never makes it jump: the offset takes up the difference and springs back to zero.
 */
export function useMagnet(root: RefObject<HTMLDivElement>, spot: ToolbarPosition, on: { aim: (dock: Dock) => void; land: (next: ToolbarPosition) => void }) {
  const live = useRef({ spot, on })
  live.current = { spot, on }
  const off = useRef<Point>({ x: 0, y: 0 })
  const speed = useRef<Point>({ x: 0, y: 0 })
  const held = useRef<Held | null>(null)
  const frame = useRef(0)
  const ticking = useRef(false)
  const letGo = useRef<() => void>()
  useEffect(() => () => { cancelAnimationFrame(frame.current); letGo.current?.() }, [])

  useLayoutEffect(() => {
    const fit = () => root.current?.style.setProperty('--page', pageWidth() + 'px')
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(document.documentElement)
    return () => watch.disconnect()
  }, [root])

  function put(x: number, y: number) {
    off.current = { x, y }
    root.current?.style.setProperty('--off-x', x + 'px')
    root.current?.style.setProperty('--off-y', y + 'px')
  }
  function aim({ x, y }: ToolbarPosition) {
    root.current?.style.setProperty('--at-x', acrossPage(x))
    root.current?.style.setProperty('--at-y', y * 100 + 'dvh')
  }

  /** Runs a state change and animates from the old shape to the new one. Returns where each button ends up, from the middle. */
  function change(update: () => void) {
    const el = root.current
    const ends = new Map<Element, Point>()
    if (!el) { flushSync(update); return ends }
    const still = calm() || !el.animate
    const was = middle(el), before = el.getBoundingClientRect()
    const starts = new Map<Element, Point>(buttons(el).map(node => { const m = middle(node); return [node, { x: m.x - was.x, y: m.y - was.y }] }))
    if (!still) for (const node of [el, ...buttons(el)]) node.getAnimations().forEach(animation => animation.cancel())
    flushSync(update)
    // Measured before anything below moves or animates, so these are the true resting places.
    const now = middle(el), after = el.getBoundingClientRect()
    for (const node of buttons(el)) { const m = middle(node); ends.set(node, { x: m.x - now.x, y: m.y - now.y }) }
    if (still) return ends
    put(off.current.x + was.x - now.x, off.current.y + was.y - now.y)
    if (Math.abs(before.width - after.width) > 1 || Math.abs(before.height - after.height) > 1)
      el.animate([{ width: before.width + 'px', height: before.height + 'px' }, { width: after.width + 'px', height: after.height + 'px' }], { duration: 300, easing: ease })
    for (const [node, end] of ends) {
      const start = starts.get(node)
      if (!start) node.animate([{ opacity: 0, scale: '.6' }, { opacity: 1, scale: '1' }], { duration: 220, delay: 50, easing: ease, fill: 'backwards' })
      else if (Math.hypot(start.x - end.x, start.y - end.y) > 1)
        node.animate([{ translate: `${start.x - end.x}px ${start.y - end.y}px` }, { translate: '0 0' }], { duration: 300, easing: ease })
    }
    run()
    return ends
  }

  function follow(h: Held) {
    const width = pageWidth(), height = window.innerHeight
    const within = (n: number, max: number) => Math.max(0, Math.min(max, n))
    const wish = { x: within(h.at.x + h.grab.x + h.slack.x, width), y: within(h.at.y + h.grab.y + h.slack.y, height) }
    let next = landing(wish, { x: 0, y: 0 }, width, height)
    // Between two edges it keeps the one it has until the other is clearly nearer.
    if (next.dock !== h.dock && gapTo(h.dock, wish, width, height) - gapTo(next.dock, wish, width, height) < 28) next = along(h.dock, wish, width, height)
    aim(next)
    if (next.dock !== h.dock) {
      h.dock = next.dock
      const end = change(() => live.current.on.aim(next.dock)).get(h.button!)
      // The bar turned, so bring the part being held back under the pointer.
      if (end) { h.slack = calm() ? { x: 0, y: 0 } : { x: h.slack.x + h.grab.x + end.x, y: h.slack.y + h.grab.y + end.y }; h.grab = { x: -end.x, y: -end.y } }
    }
    const el = root.current!, at = middle(el), rest = { x: at.x - off.current.x, y: at.y - off.current.y }
    const side = h.dock !== 'bottom', away = Math.abs(side ? wish.x - rest.x : wish.y - rest.y)
    const hold = away < reach ? .85 * (1 - away / reach) ** 2 : 0
    put((wish.x - rest.x) * (side ? 1 - hold : 1), (wish.y - rest.y) * (side ? 1 : 1 - hold))
    el.style.setProperty('--slot', String(Math.min(1, away / 70)))
  }

  /** One loop at a time. `change` calls this from inside a frame, and a second loop would run the spring twice as fast. */
  function run() {
    if (frame.current || ticking.current) return
    let last = performance.now()
    const tick = (now: number) => {
      frame.current = 0
      if (!root.current) return
      ticking.current = true
      const more = step(now)
      ticking.current = false
      if (more) frame.current = requestAnimationFrame(tick)
    }
    const step = (now: number) => {
      const dt = Math.min(.032, Math.max(.001, (now - last) / 1000)), h = held.current
      last = now
      if (h?.moved) {
        const fade = Math.exp(-dt * 13)
        h.slack = { x: h.slack.x * fade, y: h.slack.y * fade }
        follow(h)
      } else {
        const o = { ...off.current }, v = speed.current, { dock } = live.current.spot
        for (let i = 0; i < 4; i++) for (const axis of ['x', 'y'] as const) { v[axis] += (-pull * o[axis] - drag * v[axis]) * dt / 4; o[axis] += v[axis] * dt / 4 }
        // The edge is a wall, not elastic.
        if (dock === 'left' && o.x < -give) { o.x = -give; v.x = Math.max(0, v.x) }
        if (dock === 'right' && o.x > give) { o.x = give; v.x = Math.min(0, v.x) }
        if (dock === 'bottom' && o.y > give) { o.y = give; v.y = Math.min(0, v.y) }
        if (Math.hypot(o.x, o.y) < .3 && Math.hypot(v.x, v.y) < 10) { speed.current = { x: 0, y: 0 }; put(0, 0); return false }
        put(o.x, o.y)
      }
      return true
    }
    frame.current = requestAnimationFrame(tick)
  }

  /** Moves to a spot by itself, for the arrow keys and the drawing. */
  function send(next: ToolbarPosition) {
    change(() => { aim(next); live.current.on.land(next) })
  }

  function grab(e: ReactPointerEvent) {
    const el = root.current
    if (!el || held.current || !e.isPrimary || e.button !== 0 || (e.target as Element).closest('.s-tool-panel,.s-placement')) return
    const from = { x: e.clientX, y: e.clientY }
    const h: Held = { id: e.pointerId, from, at: from, grab: from, slack: { x: 0, y: 0 }, dock: live.current.spot.dock, button: (e.target as Element).closest('button'), trail: [], moved: false }
    held.current = h
    const move = (event: PointerEvent) => {
      if (event.pointerId !== h.id) return
      h.at = { x: event.clientX, y: event.clientY }
      h.trail = [...h.trail.filter(p => event.timeStamp - p.t < 100), { ...h.at, t: event.timeStamp }]
      if (!h.moved) {
        if (Math.hypot(h.at.x - from.x, h.at.y - from.y) < 6) return
        const c = middle(el)
        h.moved = true
        // Held where it was pressed. The few pixels moved so far are caught up, not jumped.
        h.grab = { x: c.x - from.x, y: c.y - from.y }
        h.slack = { x: from.x - h.at.x, y: from.y - h.at.y }
        try { el.setPointerCapture(h.id) } catch { /* The pointer has already gone. */ }
        live.current.on.aim(h.dock)
      }
      run()
    }
    const stop = (event?: PointerEvent) => {
      if (event && event.pointerId !== h.id) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      letGo.current = undefined
      held.current = null
      if (!h.moved || !event) return
      const dropped = event.type === 'pointerup'
      if (dropped) {
        // The press that moved the toolbar must not also press the button it began on.
        const swallow = (click: Event) => { click.preventDefault(); click.stopPropagation() }
        window.addEventListener('click', swallow, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', swallow, true), 60)
      }
      const first = h.trail[0], end = h.trail[h.trail.length - 1], time = end && end.t - first.t
      const top = 4500, cap = (n: number) => Math.max(-top, Math.min(top, n))
      const v = dropped && time > 8 && event.timeStamp - end.t < 90 ? { x: cap((end.x - first.x) / time * 1000), y: cap((end.y - first.y) / time * 1000) } : { x: 0, y: 0 }
      const next = dropped ? landing(middle(el), v, pageWidth(), window.innerHeight) : live.current.spot
      speed.current = v
      send(next)
      if (calm()) put(0, 0)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    letGo.current = () => stop()
  }

  return { grab, change, send }
}
