import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ user: { id: 'alex' }, update: vi.fn(), eq: vi.fn(), toast: vi.fn(), layout: {} as { tourSeen?: boolean; setTourSeen: ReturnType<typeof vi.fn> } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }))
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (table: string) => ({ update: (row: object) => { h.update(table, row); return { eq: h.eq } } }) } }))
vi.mock('@/components/classroom/shell/classroomLayoutContext', () => ({ useClassroomLayout: () => h.layout }))
vi.mock('sonner', () => ({ toast: h.toast }))
import { StudentTour } from './StudentTour'
import { tourPath } from './tourStops'

const access = { loading: false, is_admin: false, has_classroom_access: true, has_drill_access: true, has_practice_access: true, has_analytics_access: true, has_schedule_access: true, has_chat_access: true }
let sheet: HTMLStyleElement
const narrow = (...ids: string[]) => { sheet.textContent = '.s-mast .s-more{display:' + (ids.length ? 'flex' : 'none') + '}' + ids.map(id => `.s-mast [data-id="${id}"]{display:none}`).join('') }

function Page(props: Partial<Parameters<typeof StudentTour>[0]>) {
  const { search } = useLocation(), navigate = useNavigate()
  return <>
    <header className="s-mast"><nav>{['home', 'my-work', 'practice', 'analytics', 'library', 'schedule'].map(id => <button key={id} data-id={id}>{id}</button>)}<button className="s-more">Menu</button></nav>
      <button className="s-account" onClick={() => navigate(tourPath)}>Account menu</button></header>
    <div className="s-tools"/><output data-testid="search">{search}</output>
    <StudentTour access={access} {...props}/>
  </>
}
const app = (props = {}, path = '/classroom') => <MemoryRouter initialEntries={[path]}><Page {...props}/></MemoryRouter>
const wait = (ms = 800) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const title = () => screen.queryByRole('dialog')?.querySelector('h2')?.textContent
const walk = () => { const seen = [title()]; while (screen.queryByRole('button', { name: 'Next' })) { press('Next'); seen.push(title()) } return seen }

beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks()
  h.user = { id: 'alex' }; h.layout = { tourSeen: false, setTourSeen: vi.fn(seen => { h.layout.tourSeen = seen }) }
  h.eq.mockResolvedValue({ error: null })
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  sheet = document.head.appendChild(document.createElement('style')); narrow()
})
afterEach(() => { sheet.remove(); vi.useRealTimers() })

describe('first sign-in tour', () => {
  it('starts by itself for a new student, visits every page, and is saved to their own profile once', async () => {
    render(app()); expect(title()).toBeUndefined()
    await wait()
    expect(screen.getByText('1 of 8')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus()
    expect(walk()).toEqual(['Welcome to LSAT U', 'My Work', 'Practice', 'Analytics', 'Library', 'Schedule', 'Message Joshua or write a note', 'Your account'])
    expect(h.update).not.toHaveBeenCalled()
    press('Done')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'home' })).toHaveFocus()
    expect(h.update.mock.calls).toEqual([['profiles', { has_seen_tour: true }]])
    expect(h.eq.mock.calls).toEqual([['class_id', 'alex']])
    expect(h.toast).not.toHaveBeenCalled()
    await wait(5000); expect(screen.queryByRole('dialog')).toBeNull()
  })
  it.each([
    ['the Skip button', () => press('Skip')],
    ['Escape', () => fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))],
  ])('ends for good with %s and says where to find it again', async (_how, leave) => {
    render(app()); await wait(); press('Next'); leave()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(h.update).toHaveBeenCalledOnce()
    expect(h.toast.mock.calls).toEqual([['You can take the tour any time from your account menu.']])
  })
  it.each([
    ['a student who has had it', { tourSeen: true }, {}],
    ['a profile that could not be read', { tourSeen: undefined }, {}],
    ['a teacher', {}, { access: { ...access, is_admin: true } }],
    ['a page still finding out what is assigned', {}, { ready: false }],
  ])('leaves %s alone', async (_who, layout, props) => {
    Object.assign(h.layout, layout); render(app(props)); await wait(5000)
    expect(screen.queryByRole('dialog')).toBeNull(); expect(h.update).not.toHaveBeenCalled()
  })
  it('does not interrupt a dialog the student already opened', async () => {
    const other = document.body.appendChild(document.createElement('dialog')); other.setAttribute('open', '')
    render(app()); await wait(5000)
    expect(screen.queryByText('Welcome to LSAT U')).toBeNull(); other.remove()
  })
  it('runs again from the account menu, tidies the address, and saves nothing new', async () => {
    h.layout.tourSeen = true; render(app())
    for (let time = 0; time < 2; time += 1) {
      press('Account menu'); await wait()
      expect(title()).toBe('Welcome to LSAT U'); walk(); press('Done')
      expect(screen.getByTestId('search')).toHaveTextContent('')
      await wait(5000); expect(screen.queryByRole('dialog')).toBeNull()
    }
    expect(h.update).not.toHaveBeenCalled()
  })
  it('can be replayed right after the first run', async () => {
    render(app()); await wait(); press('Skip'); press('Account menu'); await wait()
    expect(title()).toBe('Welcome to LSAT U')
  })
  it('leaves no focus ring behind after a tap', async () => {
    render(app()); await wait(); walk()
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Done' })); press('Done')
    expect(screen.queryByRole('dialog')).toBeNull(); expect(document.body).toHaveFocus()
  })
  it('goes back, by button and by arrow key, without losing focus', async () => {
    render(app()); await wait()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' }); expect(title()).toBe('My Work')
    press('Back'); expect(title()).toBe('Welcome to LSAT U')
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull(); expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' }); expect(title()).toBe('Welcome to LSAT U')
  })
  it('follows a page into the Menu when the window narrows, and back out', async () => {
    render(app()); await wait(); for (let n = 0; n < 4; n += 1) press('Next')
    expect(title()).toBe('Library')
    narrow('library', 'schedule'); act(() => { window.dispatchEvent(new Event('resize')) })
    expect(title()).toBe('Menu'); expect(screen.getByText('5 of 7')).toBeInTheDocument()
    expect(screen.getByText('Library').tagName).toBe('DT')
    narrow(); act(() => { window.dispatchEvent(new Event('resize')) })
    expect(screen.queryByRole('dialog')).toBeInTheDocument()
  })
  it('starts over for the next account and never saves one student as another', async () => {
    const view = render(app()); await wait(); press('Next')
    h.user = { id: 'morgan' }; h.layout.tourSeen = undefined; view.rerender(app())
    expect(screen.queryByRole('dialog')).toBeNull(); expect(h.update).not.toHaveBeenCalled()
    h.layout.tourSeen = false; view.rerender(app()); await wait(); press('Skip')
    expect(h.eq.mock.calls).toEqual([['class_id', 'morgan']])
  })
  it('still closes when the save fails', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    h.eq.mockResolvedValue({ error: new Error('offline') }); render(app()); await wait(); press('Skip'); await wait()
    expect(screen.queryByRole('dialog')).toBeNull(); expect(quiet).toHaveBeenCalledOnce(); quiet.mockRestore()
  })
})
