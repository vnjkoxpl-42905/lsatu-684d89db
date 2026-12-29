import { formatPracticeTestClock, PRACTICE_TEST_BREAK_SECONDS } from '@/lib/practiceTest'
import type { SheetSpec } from './sheetScene'

/** What the student has chosen in the setup form, as the glass shows it. */
export type PickedExam =
  | { kind: 'section'; pt: number; section: number; groups: number[] }
  | { kind: 'test'; pt: number; sections: number[][] }
  | null

/** Before a choice: an ordinary modern test. Two Logical Reasoning sections, then Reading Comprehension with its four passages. */
const ORDINARY = [[25], [26], [7, 7, 6, 7]]

/** The section sheet, then the three sheets of a test. Minutes is null when the student works untimed. */
export function examSheets(minutes: number | null | undefined, picked: PickedExam): SheetSpec[] {
  const clock = minutes === undefined ? '' : minutes === null ? 'Untimed' : formatPracticeTestClock(minutes * 60) ?? ''
  const single: SheetSpec = picked?.kind === 'section'
    ? { groups: picked.groups, title: String(picked.pt), note: `PrepTest\nSection ${picked.section}` }
    : { groups: ORDINARY[0], title: clock }
  const sections = picked?.kind === 'test' ? picked.sections : ORDINARY
  return [single, ...sections.map((groups, i) => ({ groups, title: String(i + 1), ...(picked?.kind === 'test' ? { note: `PrepTest ${picked.pt}` } : {}) }))]
}

const whole = Number.isInteger

/** What one section asks of the student, on their own clock. Undefined while that clock is still loading. */
export function sectionLine(minutes: number | null | undefined) {
  const what = 'Logical Reasoning or Reading Comprehension'
  if (minutes === undefined) return what
  return `${what}, ${minutes === null ? 'untimed' : whole(minutes) ? `${minutes} minutes` : formatPracticeTestClock(minutes * 60)}`
}

/** The same for a full test: three sections and the break, added up. */
export function testLine(minutes: number | null | undefined) {
  const what = 'Three sections and a break'
  if (minutes === undefined) return what
  if (minutes === null) return `${what}, untimed`
  const total = minutes * 3 + PRACTICE_TEST_BREAK_SECONDS / 60, rounded = Math.round(total)
  return `${what}, ${whole(total) ? '' : 'about '}${Math.floor(rounded / 60)} h ${rounded % 60} min`
}
