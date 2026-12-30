import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NavPeek } from './NavPeek'
import { navPeeks } from './navPeeks'

const none = { loading: false, is_admin: false }
const full = { ...none, has_classroom_access: true, has_drill_access: true, has_practice_access: true, has_analytics_access: true, has_schedule_access: true }
const go = vi.fn(), openWork = vi.fn(), toPage = vi.fn()

function Bar() {
  const nav = useRef<HTMLElement>(null)
  return <NavPeek peeks={navPeeks(full, 2)} names={{ practice: 'Practice', 'my-work': 'My Work', home: 'Home' }} nav={nav} go={go}
    work={[{ id: 'work:1', label: 'Recall the main point', detail: 'Due Dec 28', onClick: openWork }]}>
    <header><nav ref={nav}>{['home', 'my-work', 'practice'].map(id => <button type="button" key={id} data-id={id} onClick={() => toPage(id)}>{id}</button>)}</nav></header>
  </NavPeek>
}
const link = (id: string) => screen.getByRole('button', { name: id })
const over = (id: string, pointerType = 'mouse') => fireEvent(link(id), Object.assign(new MouseEvent('pointerover', { bubbles: true }), { pointerType }))
const enter = (target: Element) => fireEvent(target, Object.assign(new MouseEvent('pointerover', { bubbles: true }), { pointerType: 'mouse' }))
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const panel = (name: string) => screen.queryByRole('group', { name: `Inside ${name}` })

describe('Pages under the top bar', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); render(<MemoryRouter><Bar/></MemoryRouter>) })
  afterEach(() => { vi.useRealTimers() })

  it('opens once the pointer rests on a link, not while it passes over', () => {
    over('practice'); wait(60); over('home'); wait(400)
    expect(panel('Practice')).toBeNull()
    over('practice'); wait(200)
    expect(within(panel('Practice')!).getAllByRole('button').map(row => row.querySelector('span')!.firstChild!.textContent)).toEqual(['Create a drill', 'Take a section', 'Take a practice test', 'Past attempts'])
  })
  it('moves to the next link and closes over one with nothing inside', () => {
    over('practice'); wait(200); over('my-work'); wait(200)
    const work = within(panel('My Work')!)
    expect(work.getByRole('button', { name: /Assigned work/ })).toHaveTextContent('Assigned workEverything still to do2')
    fireEvent.click(work.getByRole('button', { name: /Recall the main point/ }))
    expect(openWork).toHaveBeenCalledOnce()
    expect(panel('My Work')).toBeNull()
    over('practice'); wait(200); over('home'); wait(300)
    expect(panel('Practice')).toBeNull()
  })
  it('stays open while the pointer is inside it, and closes once the pointer has left', () => {
    over('practice'); wait(200)
    // Down from the link, across the empty strip of the bar, and onto a row.
    enter(document.querySelector('header')!); wait(60)
    const row = within(panel('Practice')!).getByRole('button', { name: /Take a section/ })
    enter(row); wait(5000)
    expect(panel('Practice')).not.toBeNull()
    enter(within(panel('Practice')!).getByRole('button', { name: /Past attempts/ })); wait(5000)
    expect(panel('Practice')).not.toBeNull()
    fireEvent.click(row)
    expect(go).toHaveBeenCalledWith('/practice/exams?view=section')
    expect(panel('Practice')).toBeNull()
    over('practice'); wait(200)
    enter(row); wait(500)
    enter(document.querySelector('header')!); wait(500)
    expect(panel('Practice')).toBeNull()
  })
  it('stays open when the pointer goes straight from the link into the panel', () => {
    over('my-work'); wait(200)
    enter(panel('My Work')!); wait(5000)
    expect(panel('My Work')).not.toBeNull()
  })
  it('leaves the link itself alone and closes when it is clicked', () => {
    over('practice'); wait(200)
    fireEvent.click(link('practice'))
    expect(toPage).toHaveBeenCalledWith('practice')
    expect(panel('Practice')).toBeNull()
  })
  it('never opens from touch', () => {
    over('practice', 'touch'); wait(600)
    expect(panel('Practice')).toBeNull()
  })
  it('opens with Arrow Down, walks the list and gives the link back on Escape', () => {
    link('practice').focus()
    fireEvent.keyDown(link('practice'), { key: 'ArrowDown' }); wait(50)
    const rows = within(panel('Practice')!).getAllByRole('button')
    expect(rows[0]).toHaveFocus()
    fireEvent.keyDown(rows[0], { key: 'ArrowDown' })
    expect(rows[1]).toHaveFocus()
    fireEvent.keyDown(rows[1], { key: 'Escape' })
    expect(link('practice')).toHaveFocus()
    expect(panel('Practice')).toBeNull()
  })
})

describe('What each panel lists', () => {
  it('leaves out pages the account cannot open, and panels with one page', () => {
    const peeks = navPeeks({ ...none, has_schedule_access: true }, 0)
    expect(peeks['my-work']).toBeUndefined()
    expect(peeks.review).toBeUndefined()
    expect(peeks.practice).toBeUndefined()
    expect(peeks.schedule.links.map(link => link.path)).toEqual(['/schedule', '/booking'])
  })
  it('opens each kind of practice on its own setup', () => {
    const { links } = navPeeks(full, 0).practice
    expect(links.map(link => link.path)).toEqual(['/practice/drills', '/practice/exams?view=section', '/practice/exams?view=test', '/practice/exams/attempts'])
    expect(links.map(link => link.label).join()).not.toMatch(/smart drill/i)
  })
  it('offers assigned PrepTests, and no section of their choice, without practice access', () => {
    const { links } = navPeeks({ ...none, has_classroom_access: true }, 0).practice
    expect(links.map(link => link.label)).toEqual(['Take a practice test', 'Past attempts'])
    expect(links[0].detail).toBe('The PrepTests assigned to you')
  })
  it('says what every row is for, and names no panel after itself', () => {
    const peeks = navPeeks({ ...full, has_activity_access: true }, 0)
    for (const { links } of Object.values(peeks)) for (const link of links) expect(link.detail).toBeTruthy()
    expect(peeks.analytics.links.map(link => link.label)).toEqual(['Overview', 'Strengths & weaknesses', 'To review', 'History'])
  })
  it('lists Courses inside My Work only once a course is assigned', () => {
    const labels = (courses?: number) => navPeeks(full, 0, courses)['my-work'].links.map(link => link.label)
    expect(labels(2)).toEqual(['Notes', 'Assigned work', 'Courses', 'Completed'])
    expect(labels()).toEqual(['Notes', 'Assigned work', 'Completed'])
  })
  it('has no Library panel, and waits until access is known', () => {
    expect(navPeeks({ ...full, has_activity_access: true, has_bootcamp_access: true }, 0)).not.toHaveProperty('library')
    expect(navPeeks({ ...full, loading: true }, 0)).toEqual({})
  })
})
