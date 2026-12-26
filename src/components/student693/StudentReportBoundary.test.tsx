import { render, screen } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { StudentReportBoundary } from './StudentReportBoundary'
import { useStudentDesign } from './StudentDesign'

const role = vi.hoisted(() => ({ loading: true, is_admin: false, resolvedFor:'student', resolved:true }))
vi.mock('@/hooks/useUserPermissions', () => ({ useUserPermissions: () => role }))

vi.mock('@/contexts/AuthContext', () => ({useAuth:()=>({user:{id:'student'}})}))

function ReportProbe() {
  const student = useStudentDesign()
  return <span>{student ? 'Answers hidden' : 'Staff report'}</span>
}

it('defaults to the answer-hidden report until an admin role is known', () => {
  const report = () => <StudentReportBoundary><ReportProbe /></StudentReportBoundary>
  const { rerender } = render(report())
  expect(screen.getByText('Answers hidden')).toBeInTheDocument()
  role.loading = false
  rerender(report())
  expect(screen.getByText('Answers hidden')).toBeInTheDocument()
  role.is_admin = true
  rerender(report())
  expect(screen.getByText('Staff report')).toBeInTheDocument()
  role.resolvedFor = 'previous-user'
  rerender(report())
  expect(screen.getByText('Answers hidden')).toBeInTheDocument()
  role.resolvedFor = 'student'
  role.resolved = false
  rerender(report())
  expect(screen.getByText('Answers hidden')).toBeInTheDocument()
})
