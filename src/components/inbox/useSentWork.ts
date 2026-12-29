import { useCallback, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { format, isToday, isTomorrow } from 'date-fns';
import { useAuth } from '@/contexts/AuthContext';
import type { ClassroomItem } from '@/hooks/useClassroomItems';

/**
 * Where a piece of sent work stands now: done, or when it is due. It only reads
 * the list the classroom shell already loaded, and says nothing when a title
 * matches more than one piece of work.
 */
export function useSentWork() {
  const { user } = useAuth();
  const client = useQueryClient();
  const data = useSyncExternalStore(
    useCallback((changed: () => void) => client.getQueryCache().subscribe(changed), [client]),
    () => client.getQueryData<ClassroomItem[]>(['classroom-items', user?.id]),
  );
  return useCallback((title: string): { done: boolean; text: string } | null => {
    const found = (data ?? []).filter((item) => item.title.trim() === title);
    if (found.length !== 1) return null;
    const [item] = found;
    if (item.status === 'completed') return { done: true, text: 'Done' };
    if (!item.due_at) return null;
    // A date with no time is a calendar day, not midnight in London.
    const due = new Date(/^\d{4}-\d{2}-\d{2}$/.test(item.due_at) ? item.due_at + 'T12:00:00' : item.due_at);
    if (Number.isNaN(due.getTime())) return null;
    return { done: false, text: 'Due ' + (isToday(due) ? 'today' : isTomorrow(due) ? 'tomorrow' : format(due, 'EEE, MMM d')) };
  }, [data]);
}
