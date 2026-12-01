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

function formatTime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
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
  if (question.timeMs > 1.5 * target && !(kind === 'RC' && question.firstInPassage)) {
    return `You spent ${formatTime(question.timeMs)} here.`;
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
