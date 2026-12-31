import type { DrillSession } from '@/types/drill';

/**
 * Apply a change that was built from an older copy of the session without
 * losing the buzzer.
 *
 * The buzzer records who was answered when time ran out. A move that was still
 * saving, or a pick made in the same instant, carries a session from before
 * that moment. Written back whole, it erased the mark: the time's up dialog
 * then said "0 of 25" to a student who had answered all 25, and the report
 * lost which answers came after time.
 */
export function keepRegulationMark(current: DrillSession | null, next: DrillSession): DrillSession {
  if (!current?.regulationMark || next.regulationMark) return next;
  return { ...next, regulationMark: current.regulationMark };
}

/** Questions with an answer on them right now, whatever the clock says. */
export function answeredCount(session: Pick<DrillSession, 'questionQueue' | 'attempts'>): number {
  return session.questionQueue.filter((qid) => !!session.attempts.get(qid)?.selectedAnswer).length;
}
