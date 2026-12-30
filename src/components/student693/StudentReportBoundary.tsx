import { useAuth } from '@/contexts/AuthContext'
import { roleReady } from './role'
import type { ReactNode } from 'react'
import { useUserPermissions } from '@/hooks/useUserPermissions'
import { StudentDesign } from './StudentDesign'

// These routes sit outside ClassroomLayout. The exam and reading panes do not
// consume this context. Only completed reports opt into the student styles.
export function StudentReportBoundary({children}:{children: ReactNode}){
  const permissions=useUserPermissions()
  const {user}=useAuth()
  const confirmedAdmin=roleReady(permissions,user?.id) && permissions.is_admin
  // Keep answers hidden during a cold role lookup, even in an isolated preview.
  return <StudentDesign.Provider value={!confirmedAdmin}>{children}</StudentDesign.Provider>
}
