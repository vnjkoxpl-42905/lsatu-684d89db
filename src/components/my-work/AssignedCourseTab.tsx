import type { ReactNode } from 'react';
import { useAssignedTodoFeed } from '@/hooks/useAssignedTodoFeed';

/** Draws the Courses tab once the account has a course. A student with none never sees an empty tab. */
export function AssignedCourseTab({ children }: { children: ReactNode }) {
  const { rows } = useAssignedTodoFeed();
  return rows.some((row) => row.kind === 'bootcamp') ? <>{children}</> : null;
}
