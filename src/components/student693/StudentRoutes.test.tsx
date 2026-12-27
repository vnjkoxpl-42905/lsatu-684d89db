import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { StudentClassroomRoute } from './StudentRoutes'

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth.value }))
vi.mock('@/components/classroom/shell/ClassroomLayout', () => ({ default: () => <p>Classroom</p> }))
vi.mock('./StudentReportBoundary', () => ({ StudentReportBoundary: () => null }))

function Auth() {
  const { pathname, search } = useLocation()
  return <output>{pathname + search}</output>
}
const app = (path: string) => <MemoryRouter initialEntries={[path]}><Routes>
  <Route path="/auth" element={<Auth/>}/><Route path="*" element={<StudentClassroomRoute/>}/>
</Routes></MemoryRouter>

afterEach(cleanup)

it('remembers the page a signed-out visitor asked for', () => {
  auth.value = { user: null, authReady: true }
  render(app('/my-work/to-do?from=email#top'))
  const [path, query] = screen.getByRole('status').textContent!.split('?')
  expect(path).toBe('/auth')
  expect([...new URLSearchParams(query).values()]).toEqual(['/my-work/to-do?from=email#top'])
})

it('does not hand the last page to whoever signs in after someone signs out', () => {
  auth.value = { user: { id: 'a' }, authReady: true }
  const view = render(app('/my-work/to-do'))
  expect(screen.getByText('Classroom')).toBeInTheDocument()
  auth.value = { user: null, authReady: true }
  view.rerender(app('/my-work/to-do'))
  expect(screen.getByRole('status')).toHaveTextContent(/^\/auth$/)
})
