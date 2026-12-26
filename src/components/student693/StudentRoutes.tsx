import type { ReactNode } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import ClassroomLayout from '@/components/classroom/shell/ClassroomLayout'
import { StudentReportBoundary } from './StudentReportBoundary'
import { studentDesignEnabled } from './rollout'

// Scope profile state, open work, previews and unsaved forms to this identity.
// A token refresh for the same account should not unmount a running session.
export function StudentClassroomRoute() {
  const { user } = useAuth()
  return <ClassroomLayout key={user?.id} studentRedesign={studentDesignEnabled(user)} />
}

export function StudentReportRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  return <StudentReportBoundary key={user?.id} enabled={studentDesignEnabled(user)}>{children}</StudentReportBoundary>
}
