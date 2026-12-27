import { useSyncExternalStore } from 'react'

export type ToolbarPosition = { dock: 'float' | 'left' | 'right'; x: number; y: number }

export const toolbarSpots: { id: string; label: string; at: ToolbarPosition }[] = [
  { id: 'left', label: 'Left side', at: { dock: 'left', x: .5, y: .5 } },
  { id: 'bottom-left', label: 'Bottom left', at: { dock: 'float', x: 0, y: 1 } },
  { id: 'bottom', label: 'Bottom middle', at: { dock: 'float', x: .5, y: 1 } },
  { id: 'bottom-right', label: 'Bottom right', at: { dock: 'float', x: 1, y: 1 } },
  { id: 'right', label: 'Right side', at: { dock: 'right', x: .5, y: .5 } },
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

/** Which spot the toolbar is in now. Somewhere it was dragged by hand has no spot. */
export function currentSpot({ dock, x, y }: ToolbarPosition) {
  if (dock !== 'float') return dock
  if (y < .85) return
  return x <= .2 ? 'bottom-left' : x >= .8 ? 'bottom-right' : Math.abs(x - .5) < .1 ? 'bottom' : undefined
}
