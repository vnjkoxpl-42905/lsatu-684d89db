import { UNANSWERED, type SectionQuestionStat } from '@/lib/sectionHistorySave';

/** m:ss, which is how a question's clock is read everywhere on the report. */
export const formatClock = (ms: number) => {
  const totalSec = Math.floor(ms / 1000);
  return `${Math.floor(totalSec / 60)}:${(totalSec % 60).toString().padStart(2, '0')}`;
};

/**
 * One question's time, drawn rather than spelled.
 *
 * The track is the section's own scale, so every row is comparable at a
 * glance. On it: a tick at the pace this student owed the question, and each
 * answer they put down and then changed, struck out where they chose it.
 */
export function AnswerTimeline({
  stat,
  scaleMs,
  targetMs,
}: {
  stat: SectionQuestionStat;
  scaleMs: number;
  targetMs: number | null;
}) {
  const trail = stat.answerTrail ?? [];
  const runMs = Math.max(stat.timeMs, trail.length ? trail[trail.length - 1].atMs : 0);
  const span = Math.max(scaleMs, 1);
  const pct = (ms: number) => Math.min(100, Math.max(0, (ms / span) * 100));
  const missed = !stat.initialCorrect && Boolean(stat.initialAnswer) && stat.initialAnswer !== UNANSWERED;

  return (
    <div className="review-time">
      <div className="review-time-track" />
      <div
        className="review-time-run"
        data-missed={missed || undefined}
        style={{ width: `${Math.max(pct(runMs), runMs > 0 ? 1.5 : 0)}%` }}
      />
      {/* Absent under an unlimited clock, which owes nothing. */}
      {targetMs !== null && targetMs > 0 && targetMs <= span && (
        <div className="review-time-pace" style={{ left: `${pct(targetMs)}%` }} title={`Pace: ${formatClock(targetMs)} per question`} />
      )}
      {trail.slice(0, -1).map((entry, i) => (
        <span key={`${entry.atMs}-${entry.answer}-${i}`} className="review-time-change"
          style={{ left: `${pct(entry.atMs)}%` }} title={`${entry.answer} at ${formatClock(entry.atMs)}`}>
          {entry.answer}
        </span>
      ))}
    </div>
  );
}
