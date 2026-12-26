import type { SittingPart } from '@/lib/sittingReview';
import type { RcSessionItem } from './rcSession';
import type { RcAttempt, RcPassage } from './rcTypes';

/** m:ss. Results show real recorded time, never an estimate. */
export function clock(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** One RC session as the results map reads it: a strip for each passage. */
export function rcReportParts(passages: RcPassage[], items: RcSessionItem[], attempts: ReadonlyMap<number, RcAttempt>,
  /** Blind review answers by question. */
  reviewed?: ReadonlyMap<number, string> | null): SittingPart[] {
  return passages.map((passage, index) => ({
    id: String(passage.passageId),
    kind: 'rc',
    section: passage.section ?? null,
    title: `Passage ${index + 1}${passage.title ? ` · ${passage.title}` : ''}`,
    status: 'released',
    questions: items.filter((item) => item.passageIndex === index).map((item) => {
      const attempt = attempts.get(item.question.questionId);
      return {
        key: `rc:${item.question.questionId}`,
        label: `Q${item.number}`,
        qnum: item.number,
        qtype: item.question.questionType || null,
        difficulty: item.question.difficulty ?? null,
        answer: attempt?.selected ?? null,
        correctAnswer: item.question.correctAnswer,
        correct: attempt?.isCorrect === true,
        timeMs: attempt?.timeMs ?? null,
        flagged: attempt?.flagged === true,
        blindReviewAnswer: reviewed?.get(item.question.questionId) ?? null,
        rc: { questionId: item.question.questionId, passageId: passage.passageId },
      };
    }),
  }));
}
