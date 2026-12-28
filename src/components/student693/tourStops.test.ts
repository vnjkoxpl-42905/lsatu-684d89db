import { describe, expect, it } from 'vitest'
import { placeCard, tourPages, tourStops, type Where } from './tourStops'

const full = { loading: false, is_admin: false, has_classroom_access: true, has_drill_access: true, has_practice_access: true,
  has_analytics_access: true, has_schedule_access: true, has_chat_access: true, readingCenterAssigned: true }
const only = { loading: false, is_admin: false, has_classroom_access: true }
const ids = (list: { id: string }[]) => list.map(x => x.id)
/** A bar with these links showing and these ones moved to the Menu. */
const bar = (showing: string[], menu: string[] = []) => (id: string): Where => showing.includes(id) ? 'bar' : menu.includes(id) ? 'menu' : undefined

describe('tour stops', () => {
  it('walks the bar in order, then the quick actions and the account', () => {
    expect(ids(tourStops(full, bar(['my-work', 'reading', 'practice', 'analytics', 'library', 'schedule']), true)))
      .toEqual(['home', 'my-work', 'reading', 'practice', 'analytics', 'library', 'schedule', 'tools', 'account'])
  })
  it('gathers what a phone moves into the Menu under one stop, and names each page', () => {
    const stops = tourStops(full, bar(['my-work', 'practice'], ['analytics', 'library', 'schedule']), true)
    expect(ids(stops)).toEqual(['home', 'my-work', 'practice', 'menu', 'tools', 'account'])
    expect(ids(stops[3].pages!)).toEqual(['analytics', 'library', 'schedule'])
  })
  it('never points at a page this student cannot use', () => {
    expect(ids(tourPages(only))).toEqual(['my-work', 'practice', 'review', 'library'])
    expect(ids(tourStops(only, bar(['my-work', 'practice', 'library', 'schedule', 'analytics']), false)))
      .toEqual(['home', 'my-work', 'practice', 'library', 'account'])
  })
  it('skips a page the student took off their bar', () => {
    expect(ids(tourStops(full, bar(['my-work', 'practice']), true))).toEqual(['home', 'my-work', 'practice', 'tools', 'account'])
  })
  it('promises only the practice this account has', () => {
    const says = (access: object) => tourPages({ ...only, ...access }).find(x => x.id === 'practice')!.body
    expect(says({ has_drill_access: true, has_practice_access: true })).toMatch(/drill.*section.*practice test/)
    expect(says({ has_drill_access: true })).toBe('Create a drill. Practice tests Joshua assigns you open here too.')
    expect(says({ has_practice_access: true })).not.toMatch(/drill/)
    expect(says({})).toBe('Practice tests Joshua assigns you open here.')
  })
  it('offers a message to Joshua only with messages on', () => {
    const title = (access: object) => tourStops({ ...only, ...access }, bar([]), true).find(x => x.id === 'tools')!.title
    expect(title({ has_chat_access: true })).toBe('Message Joshua or write a note')
    expect(title({})).toBe('Write a note')
  })
  it('keeps to the house copy rules', () => {
    const words = [full, only].flatMap(access => tourStops(access, () => 'bar', true)).map(x => x.title + ' ' + x.body).join(' ')
    expect(words).not.toMatch(/[—–]|\bdoor|manual|seamless|unlock|Fisseha/i)
  })
})

describe('where the card goes', () => {
  const card = { width: 332, height: 180 }, wide = { width: 1440, height: 900 }, phone = { width: 375, height: 812 }
  const inside = (at: ReturnType<typeof placeCard>, view: typeof wide) => {
    expect(at.left).toBeGreaterThanOrEqual(12); expect(at.left + at.width).toBeLessThanOrEqual(view.width - 12)
    expect(at.top).toBeGreaterThanOrEqual(12); expect(at.top + card.height).toBeLessThanOrEqual(view.height - 12)
  }
  it.each([
    ['under a link', { left: 300, top: 8, width: 80, height: 44 }, wide, 'bottom'],
    ['under the account button in the corner', { left: 1380, top: 8, width: 50, height: 50 }, wide, 'bottom'],
    ['left of a toolbar on the right edge', { left: 1372, top: 340, width: 62, height: 220 }, wide, 'left'],
    ['right of a toolbar on the left edge', { left: 6, top: 340, width: 62, height: 220 }, wide, 'right'],
    ['above a toolbar at the bottom of a phone', { left: 60, top: 735, width: 255, height: 62 }, phone, 'top'],
    ['beside a toolbar on the edge of a phone', { left: 308, top: 300, width: 62, height: 220 }, phone, 'left'],
  ])('sits %s and stays on screen', (_name, target, view, side) => {
    const at = placeCard(target, card, view)
    expect(at.side).toBe(side); inside(at, view); expect(at.room).toBeGreaterThanOrEqual(card.height)
  })
  it('gives a long card only the height a phone on its side has left', () => {
    const at = placeCard({ left: 660, top: 52, width: 72, height: 40 }, { width: 332, height: 320 }, { width: 740, height: 360 })
    expect(at.side).toBe('bottom'); expect(at.top + at.room).toBe(348)
  })
})
