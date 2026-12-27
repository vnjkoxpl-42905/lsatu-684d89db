export type StudentTool = 'notes' | 'messages' | 'schedule'
export const openToolEvent = 'lsatu:open-tool'

/** Opens a toolbar panel over the current page. False means no toolbar is there to answer, so use the page. */
export function openStudentTool(tool: StudentTool) {
  return !window.dispatchEvent(new CustomEvent<StudentTool>(openToolEvent, { cancelable: true, detail: tool }))
}
