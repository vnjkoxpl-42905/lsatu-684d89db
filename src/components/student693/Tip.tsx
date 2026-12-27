import './tip.css'
import { cloneElement, createContext, useContext, type ReactElement, type ReactNode } from 'react'
import * as Tooltip from '@radix-ui/react-tooltip'

const Grouped = createContext(false)

/** Tips inside one group share a delay: the first waits, and the next ones answer at once. */
export function TipGroup({ children }: { children: ReactNode }) {
  return <Grouped.Provider value={true}><Tooltip.Provider delayDuration={320} skipDelayDuration={260} disableHoverableContent>{children}</Tooltip.Provider></Grouped.Provider>
}

type Props = {
  /** What the control is, or what it does. */
  label: string
  /** One more line, only when it tells the student something the page does not. */
  detail?: string
  keys?: string
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'center' | 'end'
  gap?: number
  /** Keeps the tip away while something else is open in the same place. */
  off?: boolean
  children: ReactElement
}

/** A short explanation on hover or keyboard focus. Touch never opens it, so nothing may be said only here. */
export function Tip({ label, detail, keys, side = 'bottom', align = 'center', gap = 8, off, children }: Props) {
  const grouped = useContext(Grouped)
  // A tip that only repeats the control's own name would be read out twice.
  const trigger = detail ? children : cloneElement(children, { 'aria-describedby': undefined })
  const tip = <Tooltip.Root open={off ? false : undefined}>
    <Tooltip.Trigger asChild>{trigger}</Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content className="s-hint" side={side} align={align} sideOffset={gap} collisionPadding={10}>
        <strong>{label}{keys && <kbd>{keys}</kbd>}</strong>
        {detail && <span>{detail}</span>}
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
  return grouped ? tip : <TipGroup>{tip}</TipGroup>
}
