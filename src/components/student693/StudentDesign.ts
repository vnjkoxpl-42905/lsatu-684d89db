import { createContext, useContext } from 'react'

// Only enable the new navigation and its companion screens together in the student shell.
// Teacher tools and standalone embeds keep their existing layout and shortcuts.
export const StudentDesign = createContext(false)
export function useStudentDesign() {
  return useContext(StudentDesign)
}
