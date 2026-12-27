import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Tip, TipGroup } from './Tip'

type Work = { key: string; title: string; meta: string }

/** Turns the main card on Home to the next or previous assignment, like a page. It never opens or changes the work itself. */
export function WorkPager({ items, value, onTurn }: { items: Work[]; value: string; onTurn: (key: string, way: -1 | 1) => void }) {
  const at = Math.max(0, items.findIndex(item => item.key === value))
  const turn = (way: -1 | 1) => {
    const to = items[(at + way + items.length) % items.length], name = way > 0 ? 'Next assignment' : 'Previous assignment'
    // Two assignments can share a name. Only then does it take the rest of the line to tell them apart.
    const title = items.some(item => item.key !== to.key && item.title === to.title) ? `${to.title}, ${to.meta}` : to.title
    return <Tip label={name} detail={title} side="top">
      <button type="button" aria-label={`${name}: ${title}`} onClick={() => onTurn(to.key, way)}>{way > 0 ? <ChevronRight size={19}/> : <ChevronLeft size={19}/>}</button>
    </Tip>
  }
  return <TipGroup><div className="s-pager" role="group" aria-label="Assignments">
    {turn(-1)}<span aria-live="polite"><span className="sr-only">{items[at].title}, </span>{at + 1} of {items.length}</span>{turn(1)}
  </div></TipGroup>
}
