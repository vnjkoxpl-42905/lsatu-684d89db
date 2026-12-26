import { createContext, useContext } from 'react'

// Teacher accounts share the Practice builder without enabling student-only tools or reports.
export const TeacherDesign = createContext(false)
export const StudentDesign = createContext(false)
export function useStudentDesign() {
  return useContext(StudentDesign)
}
