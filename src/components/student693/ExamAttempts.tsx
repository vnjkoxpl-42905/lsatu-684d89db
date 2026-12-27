import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { notifyClassroomListIntent } from '@/hooks/useClassroomMotion'
import { PeekArt } from './PeekArt'
import './attempts.css'

export type ExamAttempt = {
  id: string; at: string; pt: number
  /** What was sat: "Full exam" or the section by name. */
  name: string
  training?: boolean; completed: boolean
  /** Right answers, once the attempt is finished and its score is ready. */
  score: { correct: number; total: number } | null
  /** How far it got, in words, for an attempt with no score to show. */
  detail: string
  /** The same, from 0 to 1. */
  progress: number
  href: string
  /** False when the account no longer has the access it takes to carry on. */
  canOpen: boolean
}
export type AttemptFilter = 'all' | 'unfinished' | 'completed'

const FILTERS: [AttemptFilter, string][] = [['all', 'All'], ['unfinished', 'Unfinished'], ['completed', 'Completed']]
const month = (at: string) => new Date(at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
/** The year is only news when it is not this one. A month heading above already says it. */
const day = (at: string, underMonth = false) => {
  const date = new Date(at)
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(underMonth || date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
}
const Title = ({ attempt }: { attempt: ExamAttempt }) => <strong>PrepTest {attempt.pt}{attempt.training && <> <em>Training</em></>}</strong>

function Unfinished({ attempts }: { attempts: ExamAttempt[] }) {
  // The latest one the student can open leads. One without access stays in the list, where it says why.
  const lead = attempts.find(attempt => attempt.canOpen)
  return <section className="s-attempts-open" aria-labelledby="attempts-unfinished">
    <h2 id="attempts-unfinished">Unfinished <span>{attempts.length}</span></h2>
    <div>
      {lead && <Link className="s-attempt-lead" to={lead.href} data-motion-item data-motion-id={`attempt:${lead.id}`}>
        <Title attempt={lead}/>
        <span>{lead.name}</span>
        <span className="s-attempt-progress"><i style={{ width: `${Math.round(lead.progress * 100)}%` }}/></span>
        <span>{lead.detail} · Started {day(lead.at)}</span>
        <b>Resume <ArrowRight size={16} aria-hidden="true"/></b>
        <PeekArt name="practice"/>
      </Link>}
      {attempts.length > (lead ? 1 : 0) && <ul className="s-attempts-panel">
        {attempts.filter(attempt => attempt !== lead).map(attempt => {
          const what = <><span><Title attempt={attempt}/><span>{attempt.name}</span><span>{attempt.detail} · Started {day(attempt.at)}</span></span>
            {attempt.canOpen ? <b>Resume</b> : <span className="s-attempt-locked">Access needed to resume</span>}</>
          return <li key={attempt.id} data-motion-item data-motion-id={`attempt:${attempt.id}`}>
            {attempt.canOpen ? <Link className="s-attempt" to={attempt.href}>{what}</Link> : <div className="s-attempt">{what}</div>}
          </li>
        })}
      </ul>}
    </div>
  </section>
}

function Completed({ attempts }: { attempts: ExamAttempt[] }) {
  const months = new Map<string, ExamAttempt[]>()
  for (const attempt of attempts) months.set(month(attempt.at), [...months.get(month(attempt.at)) ?? [], attempt])
  return <section className="s-attempts-done" aria-labelledby="attempts-completed">
    <h2 id="attempts-completed">Completed <span>{attempts.length}</span></h2>
    {[...months].map(([name, group]) => <div className="s-attempts-month" key={name}>
      <h3>{name}</h3>
      <ul className="s-attempts-panel">{group.map(attempt => <li key={attempt.id} data-motion-item data-motion-id={`attempt:${attempt.id}`}>
        <Link className="s-attempt" to={attempt.href} state={{ viewResults: true }}>
          <span><Title attempt={attempt}/><span>{attempt.name} · Started {day(attempt.at, true)}</span></span>
          <span className="s-attempt-score">{attempt.score
            ? <><span><b>{attempt.score.correct}</b> of {attempt.score.total}</span><small>correct</small></>
            : <small>{attempt.detail}</small>}</span>
          <ArrowRight size={17} aria-hidden="true"/><span className="sr-only">View results</span>
        </Link>
      </li>)}</ul>
    </div>)}
  </section>
}

/** Every exam and timed section the student has sat: what can be carried on, then what is finished, newest first. */
export function ExamAttempts({ attempts, filter, onFilter }: { attempts: ExamAttempt[]; filter: AttemptFilter; onFilter: (filter: AttemptFilter) => void }) {
  const list = useRef<HTMLDivElement>(null)
  const unfinished = attempts.filter(attempt => !attempt.completed), completed = attempts.filter(attempt => attempt.completed)
  const count = { all: attempts.length, unfinished: unfinished.length, completed: completed.length }
  const open = filter !== 'completed' && unfinished.length > 0, done = filter !== 'unfinished' && completed.length > 0
  return <>
    <div className="s-attempts-filter" role="group" aria-label="Filter exam attempts">
      {FILTERS.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value}
        onClick={() => { notifyClassroomListIntent(list.current, 'filter'); onFilter(value) }}>{label} ({count[value]})</button>)}
    </div>
    <div ref={list} className="s-attempts" data-both={open && done} data-motion-list>
      {open && <Unfinished attempts={unfinished}/>}
      {done && <Completed attempts={completed}/>}
      {!open && !done && <p className="s-attempts-none">No {filter} attempts yet.</p>}
    </div>
  </>
}
