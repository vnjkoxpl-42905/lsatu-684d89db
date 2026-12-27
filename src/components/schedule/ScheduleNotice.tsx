import '@/components/student693/schedule.css';
import { RotateCw } from 'lucide-react';
import type { ScheduleFailure } from '@/hooks/useStudentSchedule';

const list = (names: string[]) => names.join(', ').replace(/, ([^,]*)$/, ' and $1');

/** Names what did not load and offers one way to fix it. Says nothing when all is well. */
export function ScheduleNotice({ failed }: { failed: ScheduleFailure }) {
  if (!failed.length) return null;
  return (
    <div role="alert" className="s-schedule-notice">
      <p><strong>Your {list(failed.map((source) => source.name))} did not load.</strong>{failed.length < 3 ? ' Everything else here is up to date.' : null}</p>
      <button type="button" onClick={() => failed.forEach((source) => source.retry())}><RotateCw size={15} aria-hidden="true" />Try again</button>
    </div>
  );
}
