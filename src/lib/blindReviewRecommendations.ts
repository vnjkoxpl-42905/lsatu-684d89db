import { UNANSWERED } from '@/lib/sectionAnswer';

interface ReviewQuestion {
  qid: string;
  initialAnswer: string;
  initialCorrect?: boolean;
  eliminations?: readonly string[];
  switchCount?: number;
  flagged?: boolean;
  timeMs?: number;
  firstInPassage?: boolean;
}

interface RecommendationOptions {
  sealed: boolean;
  /** Positive timed pace for LR, or a timed-section marker for RC. */
  target: number | null;
  seed: string | null;
  kind: 'LR' | 'RC';
}

export interface BlindReviewRecommendation {
  qid: string;
  reason: string;
}

const SECOND_LOOK = 'Worth a second look.';
export const NO_MORE_RECOMMENDATIONS = 'No more recommended questions. Turn off Skip to see the rest.';

function formatTime(ms: number, slowThresholdMs?: number): string {
  if (ms < 1_000) return '0:01';
  // A slow time must still read as above the cutoff when both round to the same second.
  const minimum = slowThresholdMs === undefined ? 1 : Math.round(slowThresholdMs / 1_000) + 1;
  const seconds = Math.max(minimum, Math.round(ms / 1_000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function hasTime(ms: number | undefined): ms is number {
  return typeof ms === 'number' && Number.isFinite(ms) && ms > 0;
}

function medianTime(questions: readonly ReviewQuestion[]): number | null {
  const times = questions.map((question) => question.timeMs).filter(hasTime).sort((a, b) => a - b);
  if (times.length === 0) return null;
  const middle = Math.floor(times.length / 2);
  return times.length % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2;
}

function signal(question: ReviewQuestion, target: number | null, kind: RecommendationOptions['kind']): string | null {
  if (!question.initialAnswer || question.initialAnswer === UNANSWERED) return 'You left this blank.';
  if (new Set(question.eliminations).size === 3) return 'You were down to two.';
  if ((question.switchCount ?? 0) >= 2) return `You changed your answer ${question.switchCount} times.`;
  if (question.flagged) return 'You flagged this.';
  if (!target || !hasTime(question.timeMs)) return null;
  const slowThreshold = 1.5 * target;
  if (question.timeMs > slowThreshold && !(kind === 'RC' && question.firstInPassage)) {
    return `You spent ${formatTime(question.timeMs, slowThreshold)} here.`;
  }
  if (question.timeMs < target / 4) return `You answered in ${formatTime(question.timeMs)}.`;
  return null;
}

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index++) {
    result = Math.imul(result ^ value.charCodeAt(index), 16777619);
  }
  return result >>> 0;
}

export function recommend(
  questions: readonly ReviewQuestion[],
  { sealed, target, seed, kind }: RecommendationOptions,
): BlindReviewRecommendation[] {
  // An unassigned LR review needs the saved history ID to mix in correct questions.
  if (kind === 'LR' && !sealed && !seed) return [];

  const pace = hasTime(target ?? undefined) ? (kind === 'RC' ? medianTime(questions) : target) : null;
  const reasons = new Map<string, string>();
  const correctWithoutSignal: string[] = [];

  for (const question of questions) {
    const reason = signal(question, pace, kind);
    if (reason) reasons.set(question.qid, reason);
    else if (!sealed && question.initialCorrect === false) reasons.set(question.qid, SECOND_LOOK);
    else if (!sealed && question.initialCorrect === true) correctWithoutSignal.push(question.qid);
  }

  if (seed) {
    const count = hash(`${seed}:count`) % 3;
    const ranked = correctWithoutSignal.map((qid) => ({ qid, rank: hash(`${qid}:${seed}`) }));
    ranked.sort((a, b) => a.rank - b.rank);
    for (const { qid } of ranked.slice(0, count)) reasons.set(qid, SECOND_LOOK);
  }

  return questions.flatMap(({ qid }) => {
    const reason = reasons.get(qid);
    return reason ? [{ qid, reason }] : [];
  });
}
