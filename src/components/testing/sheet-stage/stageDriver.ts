import { SHEET, createSheetScene, type GroupPose, type SheetSpec, type StagePose } from './sheetScene'

export type StageFocus = null | 'section' | 'test'
export type StageState = {
  /** The choice being set up, or null while both are on offer. */
  open: StageFocus
  /** The choice under the pointer or keyboard focus. */
  lit: StageFocus
  /** Section sheet first, then the three sheets of a test. */
  sheets: SheetSpec[]
  /** A real PrepTest is etched on the glass, so the rows stay blank: marks would read as an answer key. */
  blank: boolean
}

type Damped = Omit<GroupPose, 'fill' | 'pulse'>
type Stance = Pick<GroupPose, 'angle' | 'spread' | 'pause' | 'depth'>
const REST: Record<'section' | 'test', Stance> = {
  section: { angle: -0.36, spread: 0, pause: 0, depth: 0 },
  test: { angle: -0.36, spread: -0.06, pause: 0.32, depth: -0.24 },
}
/** Beside the form an object stands far left of the camera, so it turns to face it and a test closes up. */
const ASIDE: typeof REST = {
  section: { angle: -0.24, spread: 0, pause: 0, depth: 0 },
  test: { angle: -0.14, spread: -0.24, pause: 0.24, depth: -0.3 },
}
/** Between the two, by how far off the camera's axis the object stands: 0 in the middle, 1 at the far left. */
const stance = (name: 'section' | 'test', aside: number) => Object.fromEntries(
  (Object.keys(REST[name]) as (keyof Stance)[]).map(key => [key, REST[name][key] + (ASIDE[name][key] - REST[name][key]) * aside]),
) as Stance
const NAMES = ['section', 'test'] as const
/** How much floor each object needs, in scene units. */
const SPAN = { section: 0.86, test: 2.42, aside: 1.98 }
const FILL_SECONDS = { section: 1.1, test: 1.7 }

export function startStage(canvas: HTMLCanvasElement, stage: HTMLElement, onLost: () => void) {
  const scene = createSheetScene(canvas)
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const cur: Record<string, number> = {}, vel: Record<string, number> = {}, goal: Record<string, number> = {}
  const fill = [0, 0], pulse = [1, 1]
  const drawn: string[] = []
  let state: StageState | null = null, width = 0, height = 0
  let dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 2 : 1.5)
  let frame = 0, last = 0, slow = 0, seen = true, lateResize = 0, shown = false

  const slot = (name: string) => {
    const element = stage.querySelector<HTMLElement>(`[data-sheet-slot="${name}"]`)
    if (!element) return null
    const a = element.getBoundingClientRect(), b = stage.getBoundingClientRect()
    return a.width && a.height ? { x: a.left - b.left + a.width / 2, bottom: a.bottom - b.top, width: a.width, height: a.height } : null
  }

  function aim() {
    if (!state || !width) return
    const { open, lit } = state
    const at = { section: open === 'section' ? slot('open') : slot('section'), test: open === 'test' ? slot('open') : slot('test') }
    const present = NAMES.filter(name => at[name] && (!open || open === name))
    if (!present.length) return
    const aside = open && width ? Math.min(1, Math.max(0, (0.5 - at[open]!.x / width) / 0.2)) : 0
    const span = (name: 'section' | 'test') => name === 'test' ? SPAN.test + (SPAN.aside - SPAN.test) * aside : SPAN[name]
    goal.unit = Math.max(...present.map(name => Math.max(SHEET.h * 1.04 / at[name]!.height, span(name) / at[name]!.width)))
    goal.ground = at[present[0]]!.bottom
    goal.eye = 0.6; goal.distance = 3.1
    NAMES.forEach((name, i) => {
      const here = present.includes(name), other = lit !== null && lit !== name
      const pose: Damped = {
        ...stance(name, open === name ? aside : 0),
        x: here ? at[name]!.x : cur[`${i}x`] ?? width / 2,
        dim: here ? 1 : 0,
        power: open ? 1 : other ? 0.3 : lit ? 1.12 : 0.92,
        ring: state!.blank && here ? 0.62 : 0.32,
        head: 0.85,
      }
      for (const [key, value] of Object.entries(pose)) goal[i + key] = value
    })
    wake()
  }

  /** Critically damped: leaves gently, arrives without a bounce. Returns true while still moving. */
  function settle(key: string, dt: number, time: number) {
    const target = goal[key]
    if (!(key in cur) || calm.matches) { cur[key] = target; vel[key] = 0; return false }
    const omega = 2 / time, x = omega * dt, decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
    const change = cur[key] - target, temp = (vel[key] + omega * change) * dt
    vel[key] = (vel[key] - omega * temp) * decay
    cur[key] = target + (change + temp) * decay
    const near = Math.max(1e-6, Math.abs(target) * 6e-4)
    if (Math.abs(cur[key] - target) < near && Math.abs(vel[key]) < near * 6) { cur[key] = target; vel[key] = 0; return false }
    return true
  }

  function advance(dt: number) {
    let moving = false
    for (const key of Object.keys(goal)) moving = settle(key, dt, /power|dim|ring|head/.test(key) ? 0.16 : 0.3) || moving
    NAMES.forEach((name, i) => {
      const target = state?.blank && state.open === name ? 0 : 1.1
      if (calm.matches) { fill[i] = target; pulse[i] = 1; return }
      const by = dt / FILL_SECONDS[name] * (target ? 1 : 4)
      fill[i] = target > fill[i] ? Math.min(target, fill[i] + by) : Math.max(target, fill[i] - by)
      if (fill[i] !== target) moving = true
      if (pulse[i] < 1) { pulse[i] = Math.min(1, pulse[i] + dt / FILL_SECONDS[name] * 1.5); moving = true }
    })
    return moving
  }

  function draw() {
    const groups = NAMES.map((_, i) => {
      const pose = { fill: fill[i], pulse: pulse[i] } as Record<string, number>
      for (const key of ['x', 'angle', 'spread', 'pause', 'depth', 'power', 'dim', 'ring', 'head']) pose[key] = cur[i + key]
      return pose as unknown as GroupPose
    }) as StagePose['groups']
    scene.render({ ground: cur.ground, unit: cur.unit, eye: cur.eye, distance: cur.distance, groups })
    if (!shown) { shown = true; canvas.dataset.ready = '' }
  }

  function tick(now: number) {
    frame = 0
    const gap = now - last
    last = now
    // A laptop that cannot keep up gets a softer picture instead of a slower one.
    slow = gap > 42 && gap < 400 ? slow + 1 : Math.max(0, slow - 1)
    if (slow > 8 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); slow = 0; scene.resize(width, height, dpr) }
    const moving = advance(Math.min(0.05, gap / 1000))
    draw()
    if (moving) frame = requestAnimationFrame(tick)
  }
  function wake() {
    if (frame || !seen || document.hidden || !('unit' in goal)) return
    last = performance.now() - 16
    frame = requestAnimationFrame(tick)
  }

  function fit() {
    lateResize = 0
    width = Math.round(stage.clientWidth); height = Math.round(stage.clientHeight)
    if (!width || !height) return
    scene.resize(width, height, dpr)
    canvas.style.width = `${width}px`; canvas.style.height = `${height}px`
    aim()
    if ('unit' in cur) draw() // Resizing clears the canvas, so repaint in the same frame.
  }
  const sizes = new ResizeObserver(() => {
    window.clearTimeout(lateResize)
    if (Math.round(stage.clientWidth) !== width) fit()
    else { aim(); lateResize = window.setTimeout(fit, 90) }
  })
  sizes.observe(stage)
  const views = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; wake() }) : null
  views?.observe(stage)

  const events = new AbortController(), on = { signal: events.signal }
  document.addEventListener('visibilitychange', wake, on)
  calm.addEventListener('change', wake, on)
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); onLost() }, on)

  return {
    update(next: StageState) {
      const before = state
      state = next
      next.sheets.forEach((spec, i) => {
        const key = JSON.stringify(spec)
        if (drawn[i] === key) return
        if (drawn[i] && !calm.matches) cur[`${i ? 1 : 0}head`] = 0 // New engraving fades up.
        drawn[i] = key
        scene.setSheet(i, spec)
      })
      if (next.lit && next.lit !== before?.lit && !next.open) pulse[next.lit === 'test' ? 1 : 0] = 0
      if (!width) fit()
      else aim()
    },
    dispose() {
      cancelAnimationFrame(frame)
      window.clearTimeout(lateResize)
      sizes.disconnect(); views?.disconnect(); events.abort()
      scene.dispose()
    },
  }
}
