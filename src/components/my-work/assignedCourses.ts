import type { AssignedTodoRow } from '@/hooks/useAssignedTodoFeed';
import { findBootcampByRoute } from '@/lib/bootcamps';
import { workDisplayState } from './assignedWorkOrganization';

export interface AssignedCourse {
  id: string;
  /** The assignment the card opens. Its status is the one the card shows. */
  row: AssignedTodoRow;
}

const ORDER = { continue: 0, to_start: 1, unverified: 2, completed: 3 } as const;

/**
 * One entry per course, however many times it was assigned. It reads the same
 * rows as Assigned work and Completed, so the three pages can never disagree
 * about what a student has started or finished. An open assignment wins over a
 * finished one, and the newest wins between equals.
 */
export function groupAssignedCourses(rows: AssignedTodoRow[]): AssignedCourse[] {
  const rank = (row: AssignedTodoRow) => ORDER[workDisplayState(row)];
  const sorted = rows.filter((row) => row.kind === 'bootcamp')
    .sort((a, b) => rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt));
  const courses = new Map<string, AssignedCourse>();
  for (const row of sorted) {
    const id = findBootcampByRoute(row.route)?.id ?? row.key;
    if (!courses.has(id)) courses.set(id, { id, row });
  }
  return [...courses.values()];
}
