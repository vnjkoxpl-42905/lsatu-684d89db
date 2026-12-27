import { format, isToday, isTomorrow } from 'date-fns'
import { ArrowUpRight } from 'lucide-react'
import { ScheduleNotice } from '@/components/schedule/ScheduleNotice'
import { useStudentSchedule } from '@/hooks/useStudentSchedule'
import type { ScheduleEntry } from '@/lib/scheduleEntries'

const done = ['completed', 'archived']
const dayOf = (entry: ScheduleEntry) => new Date(entry.dateKey + 'T12:00:00')
const dayName = (date: Date) => isToday(date) ? 'Today' : isTomorrow(date) ? 'Tomorrow' : format(date, 'EEE, MMM d')

/** The next session first, then what is due. The full calendar stays on its own page. */
export function SchedulePanel({ go }: { go: (path: string) => void }) {
  const { entries, failed, loading, loadingSessions } = useStudentSchedule()
  const today = format(new Date(), 'yyyy-MM-dd')
  const ahead = entries.filter((entry, i) => !done.includes(entry.status ?? '') && entry.dateKey >= today
    // A multi-day assignment appears once per day on the calendar and once here.
    && entries.findIndex(other => other.kind === entry.kind && other.id === entry.id && other.dateKey >= today) === i)
  const session = ahead.find(entry => entry.kind === 'session')
  const next = ahead.filter(entry => entry !== session).slice(0, 5)
  const sessionsFailed = failed.some(source => source.name === 'sessions')

  return <div className="s-schedule-panel">
    <ScheduleNotice failed={failed}/>
    {session ? <div className="s-next-session">
      <span>Next session</span>
      <strong>{dayName(dayOf(session))}</strong>
      <p>{format(new Date(session.startsAt), 'h:mm a')}{session.endAt ? ' to ' + format(new Date(session.endAt), 'h:mm a') : ''} with Joshua</p>
      <div>
        {session.meetUrl && <a className="s-save" href={session.meetUrl} target="_blank" rel="noreferrer">Join Meet<ArrowUpRight size={15} aria-hidden="true"/></a>}
        <button type="button" className="s-text" onClick={() => go('/booking')}>Manage booking</button>
      </div>
    </div> : loadingSessions ? <p role="status">Loading your sessions…</p> : !sessionsFailed && <div className="s-next-session">
      <span>Next session</span>
      <strong>Nothing booked</strong>
      <div><button type="button" className="s-save" onClick={() => go('/booking')}>Book a session</button></div>
    </div>}
    <h3>Coming up</h3>
    {next.length ? <ul>{next.map(entry => {
      const body = <><time dateTime={entry.dateKey}>{dayName(dayOf(entry))}</time><strong>{entry.title}</strong>
        <small>{entry.kind === 'session' ? format(new Date(entry.startsAt), 'h:mm a') : entry.allDay ? '' : 'Due ' + format(new Date(entry.startsAt), 'h:mm a')}</small></>
      const route = entry.kind === 'session' ? '/booking' : entry.route
      return <li key={entry.key}>{route ? <button type="button" onClick={() => go(route)}>{body}</button> : <div>{body}</div>}</li>
    })}</ul> : <p role={loading ? 'status' : undefined}>{loading ? 'Loading your schedule…' : failed.length ? '' : 'Nothing else is due.'}</p>}
  </div>
}
