import { DESTINATIONS, EXAM_TABS, practiceExamLandingPath, tabAccess, type Destination, type DestinationTab } from '@/lib/destinationAccess'
import { launchDrill } from '@/lib/drillLaunch'
import type { DeskIconName } from './DeskIcon'

export type PeekLink = { label: string; path: string; count?: number }
export type Peek = { icon: DeskIconName; about: string; links: PeekLink[] }
type Access = Parameters<typeof tabAccess>[1]

const returnTo = '/classroom'
const lrSmartDrill = `/drill?${launchDrill({ kind: 'smart-drill', options: { returnTo } })}`
export const rcSmartDrill = `/practice/drills?section=rc&count=1&start=1&smart=1&reveal=per_question&returnTo=${encodeURIComponent(returnTo)}`

/** What each link in the top bar opens onto: the pages inside it that this account can use, and nothing locked. */
export function navPeeks(access: Access, openWork: number): Record<string, Peek> {
  if (access.loading) return {}
  const open = (tabs: DestinationTab[]): PeekLink[] => tabs.filter(tab => tabAccess(tab, access) === 'open').map(({ label, path }) => ({ label, path }))
  const inside = (id: Destination) => open(DESTINATIONS[id].tabs)
  const review: Peek = { icon: 'results', about: DESTINATIONS.review.introduction, links: inside('review') }
  const drills = tabAccess(DESTINATIONS.practice.tabs[0], access) === 'open'
  const peeks: Record<string, Peek> = {
    'my-work': { icon: 'tests', about: DESTINATIONS['my-work'].introduction, links: inside('my-work').map(link => link.path === '/my-work/to-do' ? { ...link, count: openWork } : link) },
    practice: { icon: 'drill', about: DESTINATIONS.practice.introduction, links: [
      ...(drills ? [{ label: 'LR Smart Drill', path: lrSmartDrill }, { label: 'RC Smart Drill', path: rcSmartDrill }, { label: 'Build a drill', path: '/practice/drills' }] : []),
      ...(tabAccess(EXAM_TABS[0], access) === 'open' ? [{ label: 'Testing Centre', path: practiceExamLandingPath(access) }] : []),
      { label: 'Past attempts', path: '/practice/exams/attempts' },
    ] },
    review, analytics: review,
    library: { icon: 'library', about: DESTINATIONS.library.introduction, links: inside('library') },
    schedule: { icon: 'schedule', about: 'Your sessions and due dates.', links: [{ label: 'Full schedule', path: '/schedule' }, { label: 'Book a session', path: '/booking' }] },
  }
  // A list of one says nothing the link itself does not.
  return Object.fromEntries(Object.entries(peeks).filter(([, peek]) => peek.links.length > 1))
}
