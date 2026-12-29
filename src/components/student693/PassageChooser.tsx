import { useRef, useState, type MouseEventHandler, type Ref } from 'react'
import { X } from 'lucide-react'
import { RcPassageFinder } from '@/features/rc/components/RcPassageFinder'
import { EMPTY_RC_FINDER_ADDRESS } from '@/features/rc/lib/rcPassageFinder'
import type { RcIndexPassageWithPt } from '@/features/rc/lib/rcAdaptive'

/** The student's own passages: one search field, and the set lining up under it in reading order. */
export function PassageChooser({ passages, status, onRetry, chosen, blocked, change, onBrowse, browseRef }: {
  passages: readonly RcIndexPassageWithPt[]; status: 'loading' | 'ready' | 'failed'; onRetry: () => void
  chosen: readonly number[]; blocked: readonly number[]; change: (ids: number[]) => void
  onBrowse: MouseEventHandler<HTMLButtonElement>; browseRef?: Ref<HTMLButtonElement>
}) {
  const [address, setAddress] = useState(EMPTY_RC_FINDER_ADDRESS)
  const root = useRef<HTMLDivElement>(null)
  const choose = (id: number) => change(chosen.includes(id) ? chosen.filter(other => other !== id) : [...chosen, id])
  const remove = (id: number, at: number) => {
    change(chosen.filter(other => other !== id))
    requestAnimationFrame(() => {
      const left = root.current?.querySelectorAll<HTMLElement>('.drill-passages button')
      ;(left?.[Math.min(at, left.length - 1)] ?? root.current?.querySelector<HTMLElement>('.rc-finder-input, .rc-finder-trigger'))?.focus()
    })
  }
  return <div ref={root}>
    <div className="drill-find">
      <RcPassageFinder passages={passages} status={status} onRetry={onRetry} address={address} onAddressChange={setAddress} chosenIds={chosen} onChoose={choose}/>
      <button type="button" ref={browseRef} onClick={onBrowse}>Browse all</button>
    </div>
    {chosen.length > 0
      ? <ol className="drill-passages" aria-label="Your passages">{chosen.map((id, at) => {
        const passage = passages.find(item => item.passageId === id), title = passage?.title || `Passage ${passage?.setNumber ?? id}`
        return <li key={id}>
          <i aria-hidden="true">{at + 1}</i>
          <span><strong>{title}</strong><small>{blocked.includes(id) ? 'Already seen' : passage ? `PT ${passage.preptest} · S${passage.section} · P${passage.setNumber}` : 'Details unavailable'}</small></span>
          <button type="button" aria-label={`Remove ${title}`} onClick={() => remove(id, at)}><X size={16}/></button>
        </li>
      })}</ol>
      : <p className="drill-empty"><i aria-hidden="true"/><i aria-hidden="true"/><i aria-hidden="true"/><span>Each passage you add lines up here, in the order you’ll read them.</span></p>}
  </div>
}
