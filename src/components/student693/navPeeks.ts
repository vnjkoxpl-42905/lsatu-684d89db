import { DESTINATIONS, EXAM_TABS, tabAccess, type DestinationTab } from '@/lib/destinationAccess'

/** `sheets` is how many sections a sitting takes. Two rows that have it stand side by side, so their sizes can be compared. */
export type PeekLink = { label: string; detail: string; path: string; count?: number; sheets?: number }
export type PeekArt = 'work' | 'practice' | 'analytics' | 'library' | 'schedule'
export type Peek = { art: PeekArt; links: PeekLink[] }
type Access = Parameters<typeof tabAccess>[1]

export const rcSmartDrill = `/practice/drills?section=rc&count=1&start=1&smart=1&reveal=per_question&returnTo=${encodeURIComponent('/classroom')}`

/** The page a row opens decides who sees the row. The words are the panel's own. */
const row = (tabs: DestinationTab[], path: string, label: string, detail: string) => ({ tab: tabs.find(tab => tab.path === path)!, link: { label, detail, path } })
const { 'my-work': work, practice, review, library } = DESTINATIONS
const WORK = [
  row(work.tabs, '/my-work/notes', 'Notes', 'From your sessions, and your own'),
  row(work.tabs, '/my-work/to-do', 'Assigned work', 'Everything still to do'),
  row(work.tabs, '/my-work/completed', 'Completed', 'Finished work and its results'),
]
const REVIEW = [
  row(review.tabs, '/review/analytics', 'Overview', 'Your rating and your scores'),
  row(review.tabs, '/review/strengths', 'Strengths & weaknesses', 'Which question types to work on'),
  row(review.tabs, '/review/to-review', 'To review', 'Questions you missed or flagged'),
  row(review.tabs, '/review/history', 'History', 'Every answer, day by day'),
]
const LIBRARY = [
  row(library.tabs, '/library/lessons', 'Lessons', 'Written lessons with worked examples'),
  row(library.tabs, '/library/activities', 'Activities', 'Short exercises assigned to you'),
  row(library.tabs, '/library/bootcamps', 'Bootcamps', 'Focused programs assigned to you'),
]

/** What each link in the top bar opens onto: the things this account can go and do there, and nothing locked. */
export function navPeeks(access: Access, openWork: number): Record<string, Peek> {
  if (access.loading) return {}
  const can = (tab: DestinationTab) => tabAccess(tab, access) === 'open'
  const open = (rows: typeof WORK): PeekLink[] => rows.filter(({ tab }) => can(tab)).map(({ link }) => link)
  // Without practice access a student can still sit the PrepTests they were assigned, but not a section of their choice.
  const anyExam = access.is_admin || !!access.has_practice_access
  const analytics: Peek = { art: 'analytics', links: open(REVIEW) }
  const peeks: Record<string, Peek> = {
    'my-work': { art: 'work', links: open(WORK).map(link => link.path === '/my-work/to-do' ? { ...link, count: openWork } : link) },
    practice: { art: 'practice', links: [
      ...(can(practice.tabs[0]) ? [{ label: 'Create a drill', detail: 'Choose the question types or passages', path: '/practice/drills' }] : []),
      ...(anyExam ? [{ label: 'Take a section', detail: 'One section, LR or RC', path: '/practice/exams?view=section', sheets: 1 }] : []),
      ...(can(EXAM_TABS[0]) ? [{ label: 'Take a practice test', detail: anyExam ? 'All three sections' : 'The PrepTests assigned to you', path: '/practice/exams?view=test', sheets: 3 }] : []),
      { label: 'Past attempts', detail: 'Resume or review a test or section', path: '/practice/exams/attempts' },
    ] },
    review: analytics, analytics,
    library: { art: 'library', links: open(LIBRARY) },
    schedule: { art: 'schedule', links: [
      { label: 'Full schedule', detail: 'Your sessions and due dates', path: '/schedule' },
      { label: 'Book a session', detail: 'Pick a time with Joshua', path: '/booking' },
    ] },
  }
  // A list of one says nothing the link itself does not.
  return Object.fromEntries(Object.entries(peeks).filter(([, peek]) => peek.links.length > 1))
}
