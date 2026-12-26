import { safeReviewHubReturn } from '@/lib/reviewHubReturn';
import * as React from 'react';
import { useLoadedPracticeTestAcknowledgment } from '@/hooks/useStudentWorkState';
import { useNavigate, useParams } from 'react-router-dom';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useUserPermissions } from '@/hooks/useUserPermissions';
import { practiceTestRaw, practiceTestScaled, hasOutdatedPt118Structure, type PracticeTestRun as Run } from '@/lib/practiceTest';
import { loadAccountPracticeTestRun } from '@/lib/practiceTestStore';
import { TimedWorkClient } from '@/lib/timedWorkClient';
import { loadPracticeTestReview, type PracticeTestLegReview } from '@/lib/practiceTestReview';
import { partsFromLegReviews } from '@/lib/sittingReview';
import { sittingInsight } from '@/components/review/reviewQueue';
import SittingHeader, { SittingSkeleton } from '@/components/review/SittingHeader';
import SittingQuestions from '@/components/review/SittingQuestions';
import TimedPracticeTestRun from './TimedPracticeTestRun';
import './testing-centre.css';
/** A finished PrepTest: what it was, the score, then every question. The whole page, heading included. */
export function ScoreReport({ run, userId, onExit }: { run: Run; userId: string; onExit: () => void }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const reviewReturn = safeReviewHubReturn(searchParams.get("returnTo"));
  const permissions = useUserPermissions();
  const canOpenDrill = !permissions.loading && (permissions.is_admin || permissions.has_drill_access);
  const { correct, total } = practiceTestRaw(run);
  const unfinished = run.legs.filter((l) => !l.completedAt);
  const [reviews, setReviews] = React.useState<PracticeTestLegReview[] | null>(null);
  const [reviewError, setReviewError] = React.useState(false);
  const [attempt, retry] = React.useReducer((n: number) => n + 1, 0);

  React.useEffect(() => {
    let cancelled = false;
    setReviews(null);
    setReviewError(false);
    void loadPracticeTestReview(userId, run)
      .then((value) => { if (!cancelled) setReviews(value); })
      .catch(() => { if (!cancelled) setReviewError(true); });
    return () => { cancelled = true; };
  }, [run, userId, attempt]);

  const parts = React.useMemo(() => reviews && partsFromLegReviews(run, reviews), [reviews, run]);
  const name = `PrepTest ${run.pt}`;

  return (
    <div className="review-page review-ground space-y-8 pb-10">
      <SittingHeader kind="Score report" name={name} heading="h1" date={run.createdAt}
        backLabel={reviewReturn ? "Back to Review" : "Back to Practice Exams"}
        onBack={() => (reviewReturn ? navigate(reviewReturn) : onExit())}
        score={practiceTestScaled(run)} figures={[{ label: "Correct", value: correct, of: total }]}
        insight={parts ? sittingInsight(parts) : null}>
        {unfinished.length > 0 && (
          <p className="max-w-[72ch]">
            {unfinished.length === 1 ? "One section was" : `${unfinished.length} sections were`} not finished.
            Those questions count as wrong here, so the estimate is lower than a full PrepTest would give you.
          </p>
        )}
      </SittingHeader>

      {reviewError ? (
        <div role="alert" className="text-sm text-foreground">
          <p>Question results could not be loaded.</p>
          <Button variant="outline" className="mt-3 min-h-11" onClick={retry}>Try again</Button>
        </div>
      ) : parts ? (
        <SittingQuestions parts={parts} title={name} self backLabel="Back to results" headingLevel={2} showPracticeLinks={canOpenDrill} />
      ) : <SittingSkeleton label="Loading question results…" />}
    </div>
  );
}


/** Dispatch before any old runner effect mounts. Legacy sittings are read-only. */
export default function PracticeTestRunPage() {
  const { runId } = useParams<{ runId: string }>();
  const { user } = useAuth();
  const ownerId = user?.id;
  const navigate = useNavigate();
  const [run, setRun] = React.useState<Run | null>();
  const [protectedRun, setProtectedRun] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [revision, reload] = React.useReducer(n => n + 1, 0);
  useLoadedPracticeTestAcknowledgment(run?.pt,!!run && !protectedRun && !error,ownerId);
  React.useEffect(() => {
    let active = true;
    setRun(undefined); setProtectedRun(false); setError(null);
    if (!ownerId || !runId) { setRun(null); return; }
    void (async () => {
      // An unacknowledged create may have no account row yet. Its retained UUID is the recovery door.
      const pending = new TimedWorkClient(ownerId, runId).readPending();
      if (pending) { if (active) setProtectedRun(true); return; }
      const loaded = await loadAccountPracticeTestRun(ownerId, runId);
      if (active) { setProtectedRun(loaded?.timedContractVersion === 1); setRun(loaded); }
    })().catch(e => { if (active) { setError(e instanceof Error ? e.message : 'Could not load this exam.'); setRun(null); } });
    return () => { active = false; };
  }, [ownerId, runId, revision]);
  if (protectedRun && user && runId) return <TimedPracticeTestRun key={`${user.id}:${runId}`} ownerId={user.id} runId={runId} />;
  if (run === undefined) return <p role="status">Loading your practice test…</p>;
  if (run?.status === 'complete' && run.timedContractVersion == null && !hasOutdatedPt118Structure(run)) return <ScoreReport run={run} userId={user!.id} onExit={() => navigate('/testing')} />;
  return <><h1 className="classroom-title">{run ? `Practice Test ${run.pt}` : 'Practice test unavailable'}</h1>
    <p className="testing-lede" role={error ? 'alert' : undefined}>{error ?? (run ? 'This earlier sitting remains saved. Start a new practice test to use the account-backed clock and section saves.' : 'This exam was not found in your account.')}</p>
    {error && <Button onClick={reload}>Retry loading account</Button>}
    <Button onClick={() => navigate('/testing')}>Back to Practice Exams</Button></>;
}
