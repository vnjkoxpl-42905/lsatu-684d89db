import { Link, useNavigate } from 'react-router-dom';
import { blindReviewNote, sittingInsight } from '@/components/review/reviewQueue';
import SittingHeader from '@/components/review/SittingHeader';
import type { AssignedRcReview } from '../api/rcAssignedReview';
import { clock, rcReportParts } from '../lib/rcReportParts';
import type { RcSessionItem } from '../lib/rcSession';
import { isHistoricalRcGrade } from '../lib/rcHistoricalGrading';
import type { RcAttempt, RcDrillSession, RcPassage } from '../lib/rcTypes';
import { RcReportBody } from './RcReportBody';

interface Props {
  session: RcDrillSession;
  passages: RcPassage[];
  items: RcSessionItem[];
  attempts: ReadonlyMap<number, RcAttempt>;
  review: AssignedRcReview | null;
  returnTo: string;
}

export function RcSelfChosenReport({ session, passages, items, attempts, review, returnTo }: Props) {
  const navigate = useNavigate();
  const reviewed = review ? new Map<number, string>(review.answers.map(({ questionId, letter }) => [questionId, letter])) : null;
  const all = `/rc/drill?sessionId=${encodeURIComponent(session.id)}&review=1`;

  const right = items.filter(({ question }) => attempts.get(question.questionId)?.isCorrect === true).length;
  const reviewedRight = items.filter(({ question }) => reviewed?.get(question.questionId) === question.correctAnswer).length;
  const changed = items.filter(({ question }) => (reviewed?.get(question.questionId) ?? null) !== (attempts.get(question.questionId)?.selected ?? null)).length;
  const unanswered = items.filter(({ question }) => !attempts.get(question.questionId)?.selected).length;
  const elapsed = session.config.clockElapsedSeconds;
  const historical = items.some(({ question }) => {
    const attempt = attempts.get(question.questionId);
    return attempt && isHistoricalRcGrade(question.questionId, question.correctAnswer, attempt.selected, attempt.isCorrect);
  });

  return (
    <main className="review-page review-ground review-report pb-16">
      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-4 sm:px-6 sm:pt-6">
        <SittingHeader
          kind="Section report · Reading Comprehension"
          name={passages[0] ? `PT${passages[0].preptest}.S${passages[0].section}` : 'RC section results'}
          date={session.completedAt}
          raw={{
            correct: right,
            total: items.length,
            reviewed: reviewed ? reviewedRight : null,
            note: (
              <ul className="flex flex-wrap gap-x-5 gap-y-1">
                <li>{items.length ? Math.round((right / items.length) * 100) : 0}% right</li>
                {reviewed && <li>{blindReviewNote(right, reviewedRight)}</li>}
              </ul>
            ),
          }}
          figures={[
            ...(reviewed ? [{ label: 'Blind review', value: reviewedRight, of: items.length }, { label: 'Answers changed', value: changed }] : []),
            ...(Number.isFinite(elapsed) ? [{ label: 'Section time', value: clock(elapsed! * 1000) }] : []),
            ...(unanswered > 0 ? [{ label: 'Unanswered', value: unanswered }] : []),
          ]}
          insight={sittingInsight(rcReportParts(passages, items, attempts))}
          backLabel="Back to Practice"
          onBack={() => navigate(returnTo)}
          heading="h1"
        >
          {historical && <p>Your timed score uses the answer key from your sitting. The correct answers below use the current key.</p>}
        </SittingHeader>

        <Link to={all} className="review-btn review-cta w-full sm:w-auto">Review all questions</Link>

        <RcReportBody passages={passages} items={items} attempts={attempts} reviewed={reviewed}
          timed={session.config.timing?.mode === 'per_passage_budget' || !!session.config.timedSectionSittingId}
          onOpen={(questionId) => navigate(`${all}&q=${questionId}`)} />
      </div>
    </main>
  );
}
