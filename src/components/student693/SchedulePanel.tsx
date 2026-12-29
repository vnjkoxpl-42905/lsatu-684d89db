import './material.css'
import './schedule-panel.css'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { addDays, addMonths, differenceInCalendarDays, eachDayOfInterval, endOfWeek, format, isSameDay, isSameMonth, isToday, isTomorrow, startOfDay, startOfMonth, startOfWeek } from 'date-fns'
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { ScheduleNotice } from '@/components/schedule/ScheduleNotice'
import { useOpenTimes, useStudentBooking } from '@/hooks/useStudentBooking'
import { useStudentSchedule } from '@/hooks/useStudentSchedule'
import { entriesForDate, groupScheduleEntries, scheduleDateKey, type ScheduleEntry } from '@/lib/scheduleEntries'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const SHOWN_TIMES = 9
const isDone = (entry: ScheduleEntry) => entry.status === 'completed' || entry.status === 'archived'
const dayOf = (entry: ScheduleEntry) => new Date(entry.dateKey + 'T12:00:00')
const clock = (iso: string) => format(new Date(iso), 'h:mm a')
const dayName = (date: Date) => isToday(date) ? 'Today' : isTomorrow(date) ? 'Tomorrow' : format(date, 'EEE, MMM d')
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const bookAt = (at: string) => '/booking?at=' + encodeURIComponent(at)

function Session({ entry, label, go }: { entry: ScheduleEntry; label: string; go: (path: string) => void }) {
  const over = new Date(entry.endAt ?? entry.startsAt) < new Date()
  const wait = differenceInCalendarDays(dayOf(entry), new Date())
  return <div className="s-session">
    <span>{over ? 'Past session' : label}{wait > 1 && <em>In {wait} days</em>}</span>
    <strong>{dayName(dayOf(entry))}, {clock(entry.startsAt)}</strong>
    <p>With Joshua{entry.endAt ? ', until ' + clock(entry.endAt) : ''}</p>
    {!over && <div>
      {entry.meetUrl && <a href={entry.meetUrl} target="_blank" rel="noreferrer">Join Meet<ArrowUpRight size={15} aria-hidden="true"/></a>}
      <button type="button" onClick={() => go('/booking')}>Manage booking</button>
    </div>}
  </div>
}

/** One thing to do. The leaf on the left carries its date, unless the day is already named above it. */
function Row({ entry, leaf, go }: { entry: ScheduleEntry; leaf?: boolean; go: (path: string) => void }) {
  const date = dayOf(entry)
  const route = entry.kind === 'session' ? '/booking' : entry.route
  const soon = leaf && (isToday(date) || isTomorrow(date)) ? ' ' + dayName(date).toLowerCase() : ''
  const what = entry.kind === 'session' ? `Session${soon} at ${clock(entry.startsAt)}`
    : isDone(entry) ? 'Done'
    : entry.kind === 'task' && entry.allDay ? 'Your task' + (soon && ' for' + soon)
    : 'Due' + soon + (entry.allDay ? '' : ' at ' + clock(entry.startsAt))
  const body = <>
    {leaf && <time dateTime={entry.dateKey}><span>{format(date, 'EEE')}</span><b>{format(date, 'd')}</b><span className="sr-only">{format(date, 'MMMM')}</span></time>}
    <span><strong>{entry.title}</strong><small>{what}</small></span>
  </>
  return <li data-done={isDone(entry) || undefined}>
    {route ? <button type="button" onClick={() => go(route)}>{body}<ArrowRight size={16} aria-hidden="true"/></button> : <div>{body}</div>}
  </li>
}

/** A month to look at, the day picked from it, and the next step to book. The full calendar stays on its own page. */
export function SchedulePanel({ go }: { go: (path: string) => void }) {
  const { entries, failed, loading, loadingSessions } = useStudentSchedule()
  const pass = useStudentBooking().data?.pass
  const canBook = pass?.status === 'active' && pass.credits_remaining > 0
  const { data: offered } = useOpenTimes(canBook)
  const today = startOfDay(new Date())
  const todayKey = scheduleDateKey(today)
  const [month, setMonth] = useState(() => startOfMonth(today))
  const [turned, setTurned] = useState<'next' | 'back'>()
  const [picked, setPicked] = useState<Date | null>(null)
  // The one day that Tab reaches. Arrow keys move it.
  const [cursor, setCursor] = useState(today)
  const grid = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const moveFocus = useRef(false)

  const byDay = useMemo(() => groupScheduleEntries(entries.filter(entry => entry.status !== 'archived')), [entries])
  const times = useMemo(() => {
    const days = new Map<string, string[]>()
    if (!canBook) return days
    const starts = (offered?.slots ?? []).map(slot => slot.start_at).filter(at => Date.parse(at) > Date.now())
    for (const at of starts.sort((a, b) => Date.parse(a) - Date.parse(b))) {
      const key = scheduleDateKey(new Date(at))
      days.set(key, [...(days.get(key) ?? []), at])
    }
    return days
  }, [canBook, offered])
  const [firstOpen] = times.values().next().value ?? []

  const ahead = entries.filter((entry, i) => !isDone(entry) && entry.dateKey >= todayKey
    // A multi-day assignment appears once per day on the calendar and once here.
    && entries.findIndex(other => other.kind === entry.kind && other.id === entry.id && other.dateKey >= todayKey) === i)
  const session = ahead.find(entry => entry.kind === 'session')
  const next = ahead.filter(entry => entry !== session).slice(0, 5)
  const sessionsFailed = failed.some(source => source.name === 'sessions')

  const show = (date: Date) => {
    if (!isSameMonth(date, month)) setTurned(date > month ? 'next' : 'back')
    setMonth(startOfMonth(date))
    setCursor(date)
  }
  const turn = (by: number) => { const to = addMonths(month, by); show(isSameMonth(to, today) ? today : to) }
  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]
    const to = step ? addDays(cursor, step)
      : event.key === 'PageUp' ? addMonths(cursor, -1)
      : event.key === 'PageDown' ? addMonths(cursor, 1)
      : event.key === 'Home' ? startOfWeek(cursor)
      : event.key === 'End' ? startOfDay(endOfWeek(cursor)) : null
    if (!to) return
    event.preventDefault()
    moveFocus.current = true
    show(to)
  }
  useEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
  }, [cursor])

  const pickedItems = picked ? entriesForDate(byDay, picked) : []
  const pickedSessions = pickedItems.filter(entry => entry.kind === 'session')
  const pickedWork = pickedItems.filter(entry => entry.kind !== 'session')
  const pickedTimes = picked ? times.get(scheduleDateKey(picked)) ?? [] : []
  const shownTimes = pickedTimes.length > SHOWN_TIMES ? SHOWN_TIMES - 1 : SHOWN_TIMES

  // Bring the picked day's details up from below, but never so far that the day itself leaves.
  useEffect(() => {
    const view = scroller.current
    const day = grid.current?.querySelector('[aria-pressed="true"]')?.getBoundingClientRect()
    const details = view?.querySelector('.s-day')?.getBoundingClientRect()
    if (!picked || !view || !day || !details) return
    const box = view.getBoundingClientRect()
    const by = Math.min(details.bottom - box.bottom + 18, day.top - box.top - 12)
    if (by > 0) view.scrollBy?.({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [picked])

  return <div className="s-schedule-panel s-material">
    <div className="s-month-bar">
      <h3 aria-live="polite">{format(month, 'MMMM')} <span>{format(month, 'yyyy')}</span></h3>
      {!isSameMonth(month, today) && <button type="button" onClick={() => { show(today); setPicked(null) }}>Today</button>}
      <button type="button" aria-label="Previous month" onClick={() => turn(-1)}><ChevronLeft size={19} aria-hidden="true"/></button>
      <button type="button" aria-label="Next month" onClick={() => turn(1)}><ChevronRight size={19} aria-hidden="true"/></button>
    </div>

    <div ref={scroller} className="s-schedule-scroll">
      <ScheduleNotice failed={failed}/>
      <div className="s-month">
        <div className="s-weekdays" aria-hidden="true">{DAYS.map(day => <span key={day}>{day}</span>)}</div>
        {/* Always six weeks, so the panel keeps its height and the end of a month still shows the days ahead. */}
        <div key={format(month, 'yyyy-MM')} ref={grid} className="s-days" data-turned={turned} role="group" aria-label={format(month, 'MMMM yyyy')} aria-busy={loading} onKeyDown={onKey}>
          {eachDayOfInterval({ start: startOfWeek(month), end: addDays(startOfWeek(month), 41) }).map(date => {
            const items = entriesForDate(byDay, date)
            const sessions = items.filter(entry => entry.kind === 'session').length
            const due = items.filter(entry => entry.kind !== 'session' && !isDone(entry)).length
            const open = times.has(scheduleDateKey(date))
            const on = !!picked && isSameDay(date, picked)
            const said = [sessions && plural(sessions, 'session'), due && due + ' due', open && 'open to book'].filter(Boolean).join(', ')
            return <button key={date.toISOString()} type="button" tabIndex={isSameDay(date, cursor) ? 0 : -1}
              aria-pressed={on} aria-current={isToday(date) ? 'date' : undefined}
              aria-label={format(date, 'EEEE, MMMM d') + (said ? ', ' + said : loading ? '' : ', nothing scheduled')}
              data-session={sessions > 0 || undefined} data-open={open || undefined}
              data-past={date < today || undefined} data-outside={!isSameMonth(date, month) || undefined}
              onClick={() => { show(date); setPicked(on ? null : date) }}>
              {format(date, 'd')}
              {due > 0 && <i aria-hidden="true">{Array.from({ length: Math.min(due, 3) }, (_, i) => <b key={i}/>)}</i>}
            </button>
          })}
        </div>
        <p className="s-month-key"><span data-is="session">Session</span><span data-is="due">Due</span>{times.size > 0 && <span data-is="open">Open to book</span>}</p>
      </div>

      {picked ? <section className="s-day" aria-live="polite">
        <header><h4>{isToday(picked) ? 'Today' : format(picked, 'EEEE, MMMM d')}</h4><button type="button" onClick={() => setPicked(null)}>What’s next</button></header>
        {pickedSessions.map(entry => <Session key={entry.key} entry={entry} label="Session" go={go}/>)}
        {pickedWork.length > 0 && <ul>{pickedWork.map(entry => <Row key={entry.key} entry={entry} go={go}/>)}</ul>}
        {!pickedItems.length && !failed.length && !loading && <p>{picked < today ? 'Nothing was scheduled.' : 'Nothing is due and no session is booked.'}</p>}
        {pickedTimes.length > 0 && <div className="s-times">
          <h5>Book a time with Joshua</h5>
          <div>
            {pickedTimes.slice(0, shownTimes).map(at => <button key={at} type="button" onClick={() => go(bookAt(at))}>{clock(at)}</button>)}
            {pickedTimes.length > shownTimes && <button type="button" onClick={() => go(bookAt(scheduleDateKey(picked)))}>{pickedTimes.length - shownTimes} more</button>}
          </div>
        </div>}
      </section> : <section className="s-day">
        {session ? <Session entry={session} label="Next session" go={go}/>
          : loadingSessions ? <p role="status">Loading your sessions…</p>
          : !sessionsFailed && <div className="s-session">
            <span>Next session</span>
            <strong>Not booked yet</strong>
            {firstOpen ? <>
              <p>The first open time is {dayName(new Date(firstOpen)).replace(/^To/, 'to')} at {clock(firstOpen)}.</p>
              <div><button type="button" data-main onClick={() => go(bookAt(firstOpen))}>Book that time</button></div>
            </> : <p>Pick a time and it will show on this calendar.</p>}
          </div>}
        <h4>Coming up</h4>
        {next.length ? <ul>{next.map(entry => <Row key={entry.key} entry={entry} leaf go={go}/>)}</ul>
          : <p role={loading ? 'status' : undefined}>{loading ? 'Loading your schedule…' : failed.length ? '' : 'Nothing else is due.'}</p>}
      </section>}
    </div>

    <div className="s-book-bar">
      <span>{pass && canBook ? <><b>{pass.credits_remaining}</b> of {plural(pass.total_credits, 'session')} left</> : 'One on one with Joshua'}</span>
      <button type="button" onClick={() => go(picked && pickedTimes.length ? bookAt(scheduleDateKey(picked)) : '/booking')}>Book a session</button>
    </div>
  </div>
}
