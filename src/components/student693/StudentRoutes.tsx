import { useRef, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { authUrlWithReturnTo } from '@/lib/authRedirect'
import ClassroomLayout from '@/components/classroom/shell/ClassroomLayout'
import { StudentReportBoundary } from './StudentReportBoundary'

// Scope profile state, open work, previews and unsaved forms to this identity.
// A token refresh for the same account should not unmount a running session.
export function StudentClassroomRoute() {
  const { user, authReady } = useAuth()
  const { pathname, search, hash } = useLocation()
  // Someone who followed a link while signed out goes back to that page after
  // signing in. Someone who just signed out does not: the next person to use
  // this browser should not land where they were.
  const wasSignedIn = useRef(false)
  if (user) wasSignedIn.current = true
  if (authReady && !user) {
    return <Navigate to={wasSignedIn.current ? '/auth' : authUrlWithReturnTo(pathname + search + hash)} replace />
  }
  return <ClassroomLayout key={user?.id} />
}

export function StudentReportRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  return <StudentReportBoundary key={user?.id}>{children}</StudentReportBoundary>
}
