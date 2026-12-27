import { lazy, Suspense, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Toolbar, type Tool } from './Toolbar'

const load = () => import('@/components/classroom/home/teacher/TeacherPanels')
const StudentsPanel = lazy(() => load().then(m => ({ default: m.StudentsPanel })))
const UnreadPanel = lazy(() => load().then(m => ({ default: m.UnreadPanel })))
const CalendarPanel = lazy(() => load().then(m => ({ default: m.CalendarPanel })))
const AssignSheet = lazy(() => load().then(m => ({ default: m.AssignSheet })))

/** The teacher's quick actions, on the same bar students have. */
export function TeacherTools({ actorId, go, unread = 0 }: { actorId: string; go: (path: string) => void; unread?: number }) {
  const { pathname } = useLocation()
  const [assigning, setAssigning] = useState(false)
  const typing = window.matchMedia('(pointer: fine)').matches
  const tools: Tool[] = [
    { id: 'assign', icon: 'sheet', title: 'Assign work', tip: 'Pick a student, then the work', onPress: () => setAssigning(true) },
    { id: 'students', icon: 'students', title: 'Students', tip: 'Find one and open their page', page: { label: 'All students', path: '/teacher/students' },
      focuses: typing, panel: leave => <StudentsPanel actorId={actorId} go={leave} typing={typing}/> },
  ]
  // The inbox pages already list these conversations.
  const messages = !/^\/(teacher\/)?inbox/.test(pathname)
  if (messages) tools.push({ id: 'messages', icon: 'messages', title: 'Messages', tip: 'Conversations waiting for you', page: { label: 'Full inbox', path: '/inbox' },
    label: unread ? 'Messages, ' + unread + ' unread' : undefined, count: unread, panel: leave => <UnreadPanel actorId={actorId} go={leave}/> })
  tools.push({ id: 'calendar', icon: 'schedule', title: 'Calendar', tip: 'The next seven days', panel: leave => <CalendarPanel actorId={actorId} go={leave}/> })
  const lead = messages && unread ? { id: 'messages', word: (unread > 9 ? '9+' : unread) + (unread === 1 ? ' new message' : ' new messages') } : { id: 'assign', word: 'Assign work' }
  return <>
    <Toolbar actorId={actorId} tools={tools} lead={lead} go={go}/>
    {assigning && <Suspense fallback={null}><AssignSheet actorId={actorId} onClose={() => setAssigning(false)}/></Suspense>}
  </>
}
