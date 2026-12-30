import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openStudentTool } from './openTool'
import { TeacherTools } from './TeacherTools'

const data = vi.hoisted(() => ({
  roster: { data: undefined as unknown, isError: false, refetch: () => {} },
  inbox: { conversations: [] as unknown[], loaded: true },
  agenda: { data: undefined as unknown, isPending: false, refetch: () => {} },
}))
vi.mock('@/components/classroom/home/teacher/useTeacherHome', () => ({ useTeacherRosterQuery: () => data.roster }))
vi.mock('@/components/classroom/home/teacher/useTeachingDesk', () => ({ useTeacherAgenda: () => data.agenda }))
vi.mock('@/hooks/useInbox', () => ({ useInbox: () => data.inbox }))
vi.mock('@/components/teacher/AssignmentBuilder', () => ({ default: ({ studentId }: { studentId: string }) => <p>Work for {studentId}</p> }))

const go = vi.fn()
const students = [
  { class_id: 's1', display_name: 'Lydia Park', role: 'student', last_seen_at: new Date().toISOString() },
  { class_id: 's2', display_name: 'Celia Moreno', role: 'student', last_seen_at: null },
  { class_id: 't', display_name: 'Joshua', role: 'admin', last_seen_at: null },
]
function toolbar({ path = '/classroom', unread = 0 } = {}) {
  data.roster = { data: students, isError: false, refetch: vi.fn() }
  window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as never
  render(<MemoryRouter initialEntries={[path]}><TeacherTools actorId="t" go={go} unread={unread}/></MemoryRouter>)
}
const press = (name: string) => fireEvent.click(within(screen.getByRole('group', { name: 'Quick actions' })).getByRole('button', { name }))

afterEach(() => { cleanup(); go.mockReset(); localStorage.clear() })

describe('Teacher toolbar', () => {
  it('finds a student with the keyboard and opens their page', async () => {
    toolbar()
    press('Students')
    const search = await screen.findByRole('searchbox', { name: 'Search students' })
    expect(search).toHaveFocus()
    const recent = within(screen.getByRole('list', { name: 'Recently active students' }))
    expect(recent.getAllByRole('button').map(row => row.querySelector('strong')!.textContent)).toEqual(['Lydia Park', 'Celia Moreno'])
    fireEvent.change(search, { target: { value: 'lyd' } })
    const match = within(screen.getByRole('list', { name: 'Matching students' })).getByRole('button', { name: /Lydia Park/ })
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    expect(match).toHaveFocus()
    fireEvent.keyDown(match, { key: 'ArrowUp' })
    expect(search).toHaveFocus()
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(go).toHaveBeenCalledWith('/teacher/students/s1')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says when no student matches, and when the list did not load', async () => {
    toolbar()
    press('Students')
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'zzz' } })
    expect(screen.getByRole('status')).toHaveTextContent('No student matches “zzz”.')
    cleanup()
    toolbar()
    data.roster = { data: undefined, isError: true, refetch: vi.fn() }
    press('Students')
    expect(await screen.findByRole('alert')).toHaveTextContent('Your students did not load.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(data.roster.refetch).toHaveBeenCalledOnce()
  })

  it('counts unread messages, and gives focus back on Escape', async () => {
    data.inbox = { loaded: true, conversations: [] }
    toolbar({ unread: 3 })
    press('Messages, 3 unread')
    expect(await screen.findByText('No unread conversations.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Full inbox' }))
    expect(go).toHaveBeenCalledWith('/inbox')
    press('Messages, 3 unread')
    const panel = await screen.findByRole('dialog', { name: 'Messages' })
    fireEvent.keyDown(panel, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Messages, 3 unread' })).toHaveFocus()
  })

  it.each(['/inbox', '/inbox/t1', '/teacher/inbox'])('leaves Messages out on %s, which already lists them', path => {
    toolbar({ path })
    expect(screen.queryByRole('button', { name: 'Messages' })).toBeNull()
    expect(openStudentTool('messages')).toBe(false)
  })

  it('shows what is next on the calendar and never calls a failed read empty', async () => {
    const start = new Date(Date.now() + 3_600_000).toISOString(), end = new Date(Date.now() + 7_200_000).toISOString()
    data.agenda = { data: { events: [{ id: 'e', title: 'Lydia Park', student_id: 's1', starts_at: start, ends_at: end, all_day: false, status: 'confirmed' }] }, isPending: false, refetch: vi.fn() }
    toolbar()
    press('Calendar')
    fireEvent.click(await screen.findByRole('button', { name: /Lydia/ }))
    expect(go).toHaveBeenCalledWith('/teacher/students/s1')
    cleanup()
    data.agenda = { data: undefined, isPending: false, refetch: vi.fn() }
    toolbar()
    press('Calendar')
    expect(await screen.findByRole('alert')).toHaveTextContent('Your calendar did not load.')
    expect(screen.queryByText('No events in the next seven days.')).toBeNull()
  })

  it('assigns work from any page: a student first, then the form', async () => {
    toolbar({ path: '/practice/drills' })
    press('Assign work')
    const sheet = within(await screen.findByRole('dialog', { name: 'Assign work' }))
    expect(sheet.queryByText(/Work for/)).toBeNull()
    fireEvent.change(sheet.getByRole('combobox'), { target: { value: 's2' } })
    expect(await sheet.findByText('Work for s2')).toBeInTheDocument()
    fireEvent.click(sheet.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
