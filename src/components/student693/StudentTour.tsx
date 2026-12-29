import './tour.css'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/integrations/supabase/client'
import { useClassroomLayout } from '@/components/classroom/shell/classroomLayoutContext'
import { placeCard, tourStops, type TourStop, type Where } from './tourStops'

type Access = Parameters<typeof tourStops>[0]
type Spot = { light: { left: number; top: number; width: number; height: number }; card: ReturnType<typeof placeCard> }

const shows = (el: Element | null) => !!el && getComputedStyle(el).display !== 'none'
/** The stylesheets decide which links fit the window, so ask the page. A link it dropped is in the Menu. */
const where = (id: string): Where => {
  const link = document.querySelector(`.s-mast nav [data-id="${id}"]`)
  return !link ? undefined : shows(link) ? 'bar' : shows(document.querySelector('.s-mast .s-more')) ? 'menu' : undefined
}
const readStops = (access: Access) => tourStops(access, where, shows(document.querySelector('.s-tools')))
  .filter(stop => shows(document.querySelector(stop.target)))

/** Shows a new student around the first time they reach Home, and again whenever they ask. */
export function StudentTour({ access, ready = true }: { access: Access; ready?: boolean }) {
  const { user } = useAuth()
  // A different account starts over, so one student's tour can never be saved as another's.
  return user && !access.is_admin ? <Tour key={user.id} actorId={user.id} access={access} ready={ready}/> : null
}

function Tour({ actorId, access, ready }: { actorId: string; access: Access; ready: boolean }) {
  const { tourSeen, setTourSeen } = useClassroomLayout()
  const [params, setParams] = useSearchParams()
  const asked = params.has('tour'), visit = useLocation().key
  const [stops, setStops] = useState<TourStop[]>([])
  const [index, setIndex] = useState(0)
  const [spot, setSpot] = useState<Spot>()
  const dialog = useRef<HTMLDialogElement>(null)
  const card = useRef<HTMLElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const closed = useRef(true)
  const tapped = useRef(false)
  /** The visit whose request was already answered, while its address is still being tidied. */
  const answered = useRef('')
  const latest = useRef(access)
  latest.current = access
  const open = stops.length > 0
  const stop = stops[index]
  const last = index === stops.length - 1

  // Only a clean "not seen" starts it. An unread profile leaves the student alone.
  const due = ready && !open && (asked || tourSeen === false)
  useEffect(() => {
    if (!due) return
    const timer = window.setTimeout(() => {
      if (answered.current === visit) return
      // Never interrupt something the student has already opened.
      if (!asked && document.querySelector('dialog[open],[role=dialog][data-state=open],[role=menu],.s-tool-panel')) return
      closed.current = tapped.current = false
      setIndex(0)
      setStops(readStops(latest.current))
    }, asked ? 80 : 700)
    return () => window.clearTimeout(timer)
  }, [due, asked, visit])

  const place = useCallback(() => {
    const target = stop && document.querySelector<HTMLElement>(stop.target)
    if (!target || !card.current) return
    target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    const box = target.getBoundingClientRect(), x = stop.pad, y = stop.tall ? (stop.tall - box.height) / 2 : stop.pad
    const view = { width: window.innerWidth, height: window.innerHeight }
    const left = Math.max(4, box.left - x), top = Math.max(4, box.top - y)
    const light = { left, top, width: Math.min(view.width - 4, box.right + x) - left, height: Math.min(view.height - 4, box.bottom + y) - top }
    // Measure the card at its own width, not the width the last stop left it with.
    card.current.style.width = card.current.style.maxHeight = ''
    const size = { width: card.current.offsetWidth, height: card.current.offsetHeight }
    const at = { light, card: placeCard(light, size, view) }
    card.current.style.width = at.card.width + 'px'
    card.current.style.maxHeight = at.card.room + 'px'
    setSpot(was => JSON.stringify(was) === JSON.stringify(at) ? was : at)
  }, [stop])

  useLayoutEffect(() => {
    if (!open || dialog.current?.open) return
    dialog.current?.showModal()
    next.current?.focus()
  }, [open])
  useLayoutEffect(place, [place])
  useEffect(() => {
    if (!open) return
    // Turning a phone or resizing the window moves links between the bar and the Menu.
    const refit = () => {
      const now = readStops(latest.current)
      const same = now.findIndex(x => x.id === stop.id)
      setIndex(same >= 0 ? same : Math.max(0, now.findIndex(x => x.id === 'menu' || x.pages?.some(page => page.id === stop.id))))
      setStops(now)
    }
    window.addEventListener('resize', refit)
    return () => window.removeEventListener('resize', refit)
  }, [open, stop])

  function finish(skipped: boolean) {
    if (closed.current) return
    closed.current = true
    answered.current = visit
    dialog.current?.close()
    // The account button would open its own tip if it kept the focus, so the keyboard goes back to the page the student
    // is on. After a tap nothing keeps it, because the ring would sit on Home with no reason a student can see.
    if (tapped.current) (document.activeElement as HTMLElement | null)?.blur()
    else document.querySelector<HTMLElement>('.s-mast nav [data-id="home"]')?.focus()
    setStops([]); setSpot(undefined)
    if (asked) setParams(now => { now.delete('tour'); return now }, { replace: true })
    if (skipped) toast('You can take the tour any time from your account menu.')
    if (tourSeen) return
    setTourSeen(true)
    // If this does not save, the worst that happens is the tour offers itself once more at the next sign-in.
    void supabase.from('profiles').update({ has_seen_tour: true }).eq('class_id', actorId)
      .then(({ error }) => { if (error) console.error('[tour] save failed', error) })
  }
  function step(by: 1 | -1) {
    if (by > 0 && last) return finish(false)
    setIndex(Math.max(0, index + by))
    // Back leaves on the first card, and focus must not leave with it.
    if (index + by <= 0) next.current?.focus()
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowRight' && !last) step(1)
    else if (e.key === 'ArrowLeft') step(-1)
    else return
    e.preventDefault()
  }
  // Pressing the lit control is a natural thing to try, so it moves the tour on.
  function press(e: MouseEvent) {
    if (e.target !== dialog.current || !spot) return
    const { left, top, width, height } = spot.light
    if (e.clientX >= left && e.clientX <= left + width && e.clientY >= top && e.clientY <= top + height) step(1)
  }

  if (!open) return null
  return <dialog ref={dialog} className="s-tour" aria-labelledby="s-tour-title" aria-describedby="s-tour-body"
    onCancel={e => { e.preventDefault(); finish(true) }} onClose={() => finish(true)} onClick={press}
    onPointerDown={() => { tapped.current = true }} onKeyDown={e => { tapped.current = false; key(e) }}>
    <i className="s-tour-light" data-round={!stop.tall} style={spot?.light} aria-hidden="true"/>
    <section ref={card} className="s-tour-card" data-side={spot?.card.side} data-placed={!!spot}
      style={spot && { left: spot.card.left, top: spot.card.top, width: spot.card.width, maxHeight: spot.card.room, '--point': spot.card.point + 'px' } as CSSProperties}>
      <div aria-live="polite" key={stop.id}>
        <h2 id="s-tour-title">{stop.title}</h2>
        <p id="s-tour-body">{stop.body}</p>
        {stop.pages && <dl>{stop.pages.map(page => <div key={page.id}><dt>{page.title}</dt><dd>{page.body}</dd></div>)}</dl>}
      </div>
      <footer>
        <span>{index + 1} of {stops.length}</span>
        {!last && <button type="button" className="s-tour-skip" onClick={() => finish(true)}>Skip</button>}
        {index > 0 && <button type="button" onClick={() => step(-1)}>Back</button>}
        <button type="button" ref={next} className="s-tour-next" onClick={() => step(1)}>{last ? 'Done' : 'Next'}</button>
      </footer>
    </section>
  </dialog>
}
