import { DESTINATIONS, tabAccess } from '@/lib/destinationAccess'

type Access = Parameters<typeof tabAccess>[1]
/** Opens Home with the tour running, from anywhere. */
export const tourPath = '/classroom?tour=1'

export type TourPage = { id: string; title: string; body: string }
export type TourStop = TourPage & {
  /** What the light falls on. */
  target: string
  /** How far the light reaches past it. */
  pad: number
  /** A link fills the whole bar, so its light keeps to this height around the word. */
  tall?: number
  /** The pages behind the Menu button, when the bar has no room for them. */
  pages?: TourPage[]
}

/** The pages worth pointing at: only those this account can use, in the order the bar shows them. */
export function tourPages(access: Access): TourPage[] {
  const can = (path: string) => Object.values(DESTINATIONS).flatMap(place => place.tabs)
    .some(tab => tab.path === path && tabAccess(tab, access) === 'open')
  const drills = can('/practice/drills'), exams = access.is_admin || !!access.has_practice_access
  return [
    { id: 'my-work', title: 'My Work', body: 'What Joshua assigns you, your session notes, and the work you have finished.' },
    ...(access.readingCenterAssigned ? [{ id: 'reading', title: 'Reading Center', body: 'Articles to read, with reading modes and goals.' }] : []),
    { id: 'practice', title: 'Practice', body: drills && exams ? 'Create a drill, take one full section, or take a whole practice test.'
      : drills ? 'Create a drill. Practice tests Joshua assigns you open here too.'
      : exams ? 'Take one full section or a whole practice test.'
      : 'Practice tests Joshua assigns you open here.' },
    ...(exams ? [{ id: 'testing', title: 'Testing Centre', body: 'Take one full section or a whole practice test.' }] : []),
    ...(can('/review/analytics') ? [{ id: 'analytics', title: 'Analytics', body: 'Your practice rating, what you miss most, and the questions to go over again.' }] : []),
    { id: 'review', title: 'Review', body: 'The questions you missed or flagged, ready to go over again.' },
    { id: 'library', title: 'Library', body: can('/library/lessons') ? 'Lessons to read, and the activities and bootcamps assigned to you.' : 'The activities and bootcamps assigned to you.' },
    ...(access.is_admin || access.has_schedule_access ? [{ id: 'schedule', title: 'Schedule', body: 'Your sessions and due dates. Book your next session here.' }] : []),
  ]
}

export type Where = 'bar' | 'menu' | undefined

/** One stop for each page in the bar, one for the pages in the Menu, then the quick actions and the account. */
export function tourStops(access: Access, where: (id: string) => Where, tools: boolean): TourStop[] {
  const pages = tourPages(access), tucked = pages.filter(page => where(page.id) === 'menu')
  const inBar = (page: TourPage): TourStop => ({ ...page, target: `.s-mast nav [data-id="${page.id}"]`, pad: 9, tall: 40 })
  const chat = access.is_admin || !!access.has_chat_access
  return [
    inBar({ id: 'home', title: 'Welcome to LSAT U', body: 'This is Home. Start here each time: it shows what to work on next. Here is where everything else is.' }),
    ...pages.filter(page => where(page.id) === 'bar').map(inBar),
    ...(tucked.length ? [{ id: 'menu', title: 'Menu', body: tucked.length > 1 ? 'The rest of your pages are in here.' : 'One more page is in here.', pages: tucked, target: '.s-mast .s-more', pad: 9, tall: 40 }] : []),
    ...(tools ? [{ id: 'tools', title: chat ? 'Message Joshua or write a note' : 'Write a note', body: 'These buttons open on top of any page, so you keep your place.', target: '.s-tools', pad: 5 }] : []),
    { id: 'account', title: 'Your account', body: 'Change your details, switch between light and dark, or take this tour again.', target: '.s-mast .s-account', pad: 5 },
  ]
}

type Box = { left: number; top: number; width: number; height: number }
export type Side = 'top' | 'bottom' | 'left' | 'right'
const gap = 14, edge = 12
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))

/** Beside a tall target, otherwise above or below it, and always inside the window. `point` is where the tip of the card goes. */
export function placeCard(target: Box, card: { width: number; height: number }, view: { width: number; height: number }) {
  const midX = target.left + target.width / 2, midY = target.top + target.height / 2
  if (target.height > target.width * 1.5) {
    const side: Side = midX > view.width / 2 ? 'left' : 'right'
    const room = (side === 'left' ? target.left : view.width - target.left - target.width) - gap - edge
    const width = Math.min(card.width, room)
    const top = clamp(midY - card.height / 2, edge, Math.max(edge, view.height - card.height - edge))
    return { side, width, top, room: view.height - 2 * edge, left: side === 'left' ? target.left - gap - width : target.left + target.width + gap, point: clamp(midY - top, 22, card.height - 22) }
  }
  const side: Side = midY < view.height / 2 ? 'bottom' : 'top'
  const left = clamp(midX - card.width / 2, edge, Math.max(edge, view.width - card.width - edge))
  const under = target.top + target.height + gap
  // `room` is the height left on that side. A longer card scrolls inside it, which only a phone on its side ever needs.
  const room = side === 'bottom' ? view.height - under - edge : target.top - gap - edge
  return { side, width: card.width, left, room, top: side === 'bottom' ? under : Math.max(edge, target.top - gap - card.height), point: clamp(midX - left, 22, card.width - 22) }
}
