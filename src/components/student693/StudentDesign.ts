import { createContext, useContext } from 'react'

// Teacher accounts share the Practice builder without the student-only tools or reports.
export const TeacherDesign = createContext(false)
export const StudentDesign = createContext(false)
export function useStudentDesign() {
  return useContext(StudentDesign)
}
export function useTeacherDesign() {
  return useContext(TeacherDesign)
}
