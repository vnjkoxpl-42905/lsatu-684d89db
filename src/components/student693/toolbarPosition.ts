import { useSyncExternalStore } from 'react'

export type Dock = 'left' | 'right' | 'bottom'
/** An edge, and how far along the window the toolbar sits. Only `y` matters on a side, and only `x` at the bottom. */
export type ToolbarPosition = { dock: Dock; x: number; y: number }
type Point = { x: number; y: number }

export const toolbarSpots: { id: string; label: string; at: ToolbarPosition }[] = [
  { id: 'left', label: 'Left side', at: { dock: 'left', x: 0, y: .5 } },
  { id: 'bottom-left', label: 'Bottom left', at: { dock: 'bottom', x: 0, y: 1 } },
  { id: 'bottom', label: 'Bottom middle', at: { dock: 'bottom', x: .5, y: 1 } },
  { id: 'bottom-right', label: 'Bottom right', at: { dock: 'bottom', x: 1, y: 1 } },
  { id: 'right', label: 'Right side', at: { dock: 'right', x: 1, y: .5 } },
]

const roomBeside = '(min-width: 941px) and (pointer: fine)'
const watch = (changed: () => void) => {
  const query = window.matchMedia(roomBeside)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

/** Where the toolbar sits until the student moves it: beside the page when there is room, so it covers nothing. */
export function useDefaultSpot() {
  const beside = useSyncExternalStore(watch, () => window.matchMedia(roomBeside).matches)
  return toolbarSpots.find(spot => spot.id === (beside ? 'right' : 'bottom'))!.at
}

/** Which spot on the drawing the toolbar is in now. */
export function currentSpot({ dock, x }: ToolbarPosition) {
  if (dock !== 'bottom') return dock
  return x <= .2 ? 'bottom-left' : x >= .8 ? 'bottom-right' : Math.abs(x - .5) < .1 ? 'bottom' : undefined
}

/** The next spot to the left or right of this one, for the arrow keys. */
export function nextSpot(from: ToolbarPosition, step: -1 | 1) {
  const order = ({ dock, x }: ToolbarPosition) => dock === 'left' ? -1 : dock === 'right' ? 2 : x
  const ahead = toolbarSpots.filter(spot => (order(spot.at) - order(from)) * step > .01)
  return (step > 0 ? ahead[0] : ahead[ahead.length - 1])?.at ?? from
}

const clamp = (n: number) => Math.max(0, Math.min(1, n))
/** Below this speed, in pixels per second, letting go is a drop. Above it, it is a flick. */
const flick = 500
/** How far ahead, in seconds, a flick carries the toolbar along its edge. */
const glide = .18

export const gapTo = (dock: Dock, at: Point, width: number, height: number) =>
  dock === 'left' ? at.x : dock === 'right' ? width - at.x : height - at.y

/** The resting place on one edge nearest to a point. The middle of each edge has a little pull of its own. */
export function along(dock: Dock, at: Point, width: number, height: number): ToolbarPosition {
  const x = clamp(at.x / width), y = clamp(at.y / height)
  return dock === 'bottom' ? { dock, x: Math.abs(x - .5) * width < 48 ? .5 : x, y: 1 }
    : { dock, x: dock === 'left' ? 0 : 1, y: Math.abs(y - .5) * height < 36 ? .5 : y }
}

/** Where the toolbar comes to rest. A flick goes to the edge it is heading for, a drop to the nearest one. */
export function landing(at: Point, speed: Point, width: number, height: number): ToolbarPosition {
  const time = (gap: number, towards: number) => towards > 0 ? gap / towards : Infinity
  const nearest: [Dock, number][] = (['bottom', 'left', 'right'] as const).map(dock => [dock, gapTo(dock, at, width, height)])
  const heading: [Dock, number][] = [['bottom', time(height - at.y, speed.y)], ['left', time(at.x, -speed.x)], ['right', time(width - at.x, speed.x)]]
  const thrown = Math.hypot(speed.x, speed.y) > flick && heading.some(([, t]) => t < Infinity)
  const [dock] = (thrown ? heading : nearest).reduce((a, b) => b[1] < a[1] ? b : a)
  return along(dock, thrown ? { x: at.x + speed.x * glide, y: at.y + speed.y * glide } : at, width, height)
}

/** A saved spot. Toolbars could once be left anywhere on the page; those move to the nearest edge. */
export function readSpot(saved: string | null): ToolbarPosition | null {
  try {
    const p = JSON.parse(saved ?? 'null')
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null
    if (p.dock === 'float') return p.y >= .85 ? { dock: 'bottom', x: clamp(p.x), y: 1 } : landing(p, { x: 0, y: 0 }, 1, 1)
    return ['left', 'right', 'bottom'].includes(p.dock) ? { dock: p.dock, x: clamp(p.x), y: clamp(p.y) } : null
  } catch { return null }
}
