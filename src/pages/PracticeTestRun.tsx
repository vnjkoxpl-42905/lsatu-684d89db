import { safeReviewHubReturn } from '@/lib/reviewHubReturn';
import * as React from 'react';
import { useLoadedPracticeTestAcknowledgment } from '@/hooks/useStudentWorkState';
import { useNavigate, useParams } from 'react-router-dom';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useUserPermissions } from '@/hooks/useUserPermissions';
import { legLabel, practiceTestRaw, practiceTestScaled, hasOutdatedPt118Structure, type PracticeTestRun as Run } from '@/lib/practiceTest';
import { loadAccountPracticeTestRun } from '@/lib/practiceTestStore';
import { TimedWorkClient } from '@/lib/timedWorkClient';
import { loadPracticeTestReview, type PracticeTestLegReview } from '@/lib/practiceTestReview';
import { partsFromLegReviews } from '@/lib/sittingReview';
import SittingQuestions from '@/components/review/SittingQuestions';
import TimedPracticeTestRun from './TimedPracticeTestRun';
import './testing-centre.css';
export function ScoreReport({ run, userId, onExit }: { run: Run; userId: string; onExit: () => void }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedReturn = searchParams.get("returnTo");
  const reviewReturn = safeReviewHubReturn(requestedReturn);
  const legValue = searchParams.get("leg");
  const legParam = Number(legValue);
  const targetLeg = legValue !== null && Number.isSafeInteger(legParam) && legParam >= 0 && legParam < run.legs.length
    ? legParam : null;
  const targetQuestion = searchParams.get("q");
  const permissions = useUserPermissions();
  const canOpenDrill = !permissions.loading && (permissions.is_admin || permissions.has_drill_access);
  const { correct, total } = practiceTestRaw(run);
  const scaled = practiceTestScaled(run);
  const unfinished = run.legs.filter((l) => !l.completedAt);
  const [reviews, setReviews] = React.useState<PracticeTestLegReview[] | null>(null);
  const [reviewError, setReviewError] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    setReviews(null);
    setReviewError(false);
    void loadPracticeTestReview(userId, run)
      .then((value) => { if (!cancelled) setReviews(value); })
      .catch(() => { if (!cancelled) setReviewError(true); });
    return () => { cancelled = true; };
  }, [run, userId]);

  const parts = React.useMemo(() => reviews && partsFromLegReviews(run, reviews), [reviews, run]);
  const initialTarget = React.useMemo(
    () => targetLeg !== null && targetQuestion ? { legIndex: targetLeg, question: targetQuestion } : null,
    [targetLeg, targetQuestion],
  );

  return (
    <>
    <div className="testing-panel">
      <h2 className="testing-heading">Score report</h2>
      <div className="testing-score">
        <strong>{scaled}</strong>
        <span>
          estimated score · {correct} of {total} correct
        </span>
      </div>
      {/* Not fine print. This sentence is the difference between a number a
          student can act on and one they will quote at themselves for a week,
          and it sat at 12.5px and 2.10:1 under a 56px figure. */}
      <p className="testing-note testing-note-lead">
        Estimated from a typical modern LSAT curve, not PrepTest {run.pt}'s own
        conversion table. Treat it as a band, not a number.
      </p>

      <div className="testing-shape">
        {run.legs.map((leg, i) => (
          <div
            className="testing-shape-row"
            data-state={leg.completedAt ? "done" : undefined}
            key={`${leg.kind}-${leg.section}`}
          >
            <b>Section {i + 1}</b>
            <span>{legLabel(leg)}</span>
            <em>
              {leg.completedAt
                ? `${leg.correct ?? 0}/${leg.questionCount}`
                : "not finished"}
            </em>
          </div>
        ))}
      </div>

      {unfinished.length > 0 && (
        <p className="testing-note">
          {unfinished.length === 1 ? "One section was" : `${unfinished.length} sections were`}{" "}
          left unfinished, so those questions count against the raw total. The
          estimate is lower than a completed sitting would give you.
        </p>
      )}

      <div className="testing-actions">
        <Button onClick={() => reviewReturn ? navigate(reviewReturn) : onExit()}>{reviewReturn ? "Back to Review" : "Back to Practice Exams"}</Button>
      </div>
    </div>

    <section className="mt-10" aria-labelledby="exam-question-review">
      <h3 id="exam-question-review" className="mb-6 text-xl font-semibold text-foreground">Review each question</h3>
      {!parts && !reviewError && <p role="status" className="testing-note">Loading question results…</p>}
      {reviewError && <p role="alert" className="testing-note">Question results could not be loaded. Refresh to try again.</p>}
      {parts && <SittingQuestions parts={parts} title={`PrepTest ${run.pt}`} self backLabel="Back to results"
        initialTarget={initialTarget} showPracticeLinks={canOpenDrill} />}
    </section>
    </>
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
