import { useMemo } from 'react';
import { useBookingScheduleItems } from '@/hooks/useBookingScheduleItems';
import { useClassroomItems } from '@/hooks/useClassroomItems';
import { useStudentTodo } from '@/hooks/useStudentTodo';
import { buildScheduleEntries } from '@/lib/scheduleEntries';

/** Sessions, assigned work and tasks in one stream, and which of the three failed to load. */
export function useStudentSchedule() {
  const classroom = useClassroomItems();
  const bookings = useBookingScheduleItems();
  const todo = useStudentTodo();
  const entries = useMemo(
    () => buildScheduleEntries(classroom.data ?? [], bookings.data ?? [], todo.items),
    [classroom.data, bookings.data, todo.items],
  );
  const failed = [
    { name: 'sessions', on: bookings.isError, retry: () => void bookings.refetch() },
    { name: 'assigned work', on: classroom.isError, retry: () => void classroom.refetch() },
    { name: 'tasks', on: Boolean(todo.error), retry: () => void todo.refresh() },
  ].filter((source) => source.on);
  return { entries, todo, failed, loadingSessions: bookings.isLoading, loading: classroom.isLoading || bookings.isLoading || todo.loading };
}

export type ScheduleFailure = ReturnType<typeof useStudentSchedule>['failed'];
