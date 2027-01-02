import { useStudentDesign } from '@/components/student693/StudentDesign';
import * as React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { canRevealRcResults } from '../lib/rcResultsReveal';
import { assertRcParentReleased } from '../api/rcProtectedRelease';
import { isAssignedRcSealed, loadAssignedRcSeal, RcReviewConflictError, skipSelfChosenRcReview, type AssignedRcReview } from '../api/rcAssignedReview';
import { RcSelfChosenReport } from '../components/RcSelfChosenReport';
import { RcReviewSuggestions } from '../components/RcReviewSuggestions';
import { RcReportBody } from '../components/RcReportBody';
import { clock, rcReportParts } from '../lib/rcReportParts';
import { firstRcAttempts, rcRetryPassageIds } from '../lib/rcRetrySelection';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { blindReviewNote, sittingInsight } from '@/components/review/reviewQueue';
import SittingHeader, { SittingSkeleton } from '@/components/review/SittingHeader';
import { cn } from '@/lib/utils';
import {
  createSession,
  getSession,
  getSessionAttempts,
  setSessionExcluded,
  revealSessionResults,
} from '../api/rcProgress';
import { loadPassages } from '../lib/rcBank';
import { assertRcQuestionLimit, buildItems, rcQuestionLimit } from '../lib/rcSession';
import { completeRcGuidedAssignment } from '../api/rcGuidedRuns';
import { rcGuidedHome } from '@/lib/rcGuidedDrills';
import {
  type RcAttempt,
  type RcDrillSession,
  type RcPassage,
} from '../lib/rcTypes';
import '../rc.css';
import { missedRcConfig } from '@/lib/timedSectionAdoption';
import { safeRcReturnTo } from '../lib/rcReturnTo';
import { isHistoricalRcGrade } from '../lib/rcHistoricalGrading';

/** JSON comparison ignores object key order and absent optional fields. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.entries(value).filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => JSON.stringify(k) + ':' + canonical(v)).join(',') + '}';
  return JSON.stringify(value);
}

export default function RcResults() {
  const student=useStudentDesign();
  const { sessionId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  /** Validated internal destination carried from the drill's entry point. */
  const returnToParam = searchParams.get('returnTo');
  const returnTo = returnToParam ? safeRcReturnTo(returnToParam) : null;

  const [session, setSession] = React.useState<RcDrillSession | null>(null);
  const [passages, setPassages] = React.useState<RcPassage[]>([]);
  const [attempts, setAttempts] = React.useState<RcAttempt[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [excluded, setExcluded] = React.useState(false);
  const [includeSkipped, setIncludeSkipped] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [actionBusy, setActionBusy] = React.useState(false);
  /** Assigned RC stays sealed until its blind review is finished (plan B7). */
  const [sealed, setSealed] = React.useState(false);
  const [selfChosen, setSelfChosen] = React.useState(false);
  const [confirmSkip, setConfirmSkip] = React.useState(false);
  const [reload, setReload] = React.useState(0);
  /** Revision of the self-chosen review this page last read, and this page's writer ID. */
  const reviewRevision = React.useRef(0);
  const reviewWriter = React.useRef(crypto.randomUUID());
  const [assignedReview, setAssignedReview] = React.useState<AssignedRcReview | null>(null);
  const identity = React.useMemo(() => ({ actorId: user?.id, sessionId }), [user?.id, sessionId]);
  const activeIdentity = React.useRef<typeof identity | null>(identity);
  activeIdentity.current = identity;
  const actionLock = React.useRef<object | null>(null);
  React.useEffect(() => {
    activeIdentity.current = identity;
    return () => { if (activeIdentity.current === identity) activeIdentity.current = null; };
  }, [identity]);

  // Results are light, like the LR score screens in Drill.tsx and the rest of
  // the classroom. This route is mounted outside the classroom shell, so it
  // sets the class itself and puts the root back exactly as it found it.
  React.useEffect(() => {
    const root = document.documentElement;
    const wasLight = root.classList.contains('light');
    root.classList.add('light');
    return () => {
      root.classList.toggle('light', wasLight);
    };
  }, []);

  React.useEffect(() => {
    setSession(null); setSealed(false); setAssignedReview(null); setIncludeSkipped(false); setError(null); setActionError(null); setActionBusy(false); actionLock.current = null;
    setSelfChosen(false); setConfirmSkip(false);
    if (!sessionId || !user?.id) return;
    const actorId = user.id;
    let cancelled = false;
    (async () => {
      try {
        const s = await getSession(sessionId, actorId);
        if (!s || s.id !== sessionId || s.userId !== actorId) throw new Error('That drill could not be found for this account.');
        if (s.status !== 'completed') throw new Error('This drill is not finished. Return to Practice to continue.');
        await assertRcParentReleased(s, actorId);
        if (s.config.timedSectionSittingId) {
          const seal = await loadAssignedRcSeal(s.config.timedSectionSittingId);
          if (cancelled) return;
          setSelfChosen(seal.selfChosen === true);
          reviewRevision.current = seal.revision ?? 0;
          if (isAssignedRcSealed(seal)) {
            // Sealed: load nothing that carries a result, and show only the way into blind review.
            setSealed(true); setSession(s);
            return;
          }
          setAssignedReview(seal.skipped ? null : seal.review);
        }
        const [ps, as] = await Promise.all([
          loadPassages(s.passageIds),
          getSessionAttempts(sessionId),
        ]);
        if (cancelled) return;
        assertRcQuestionLimit(ps, s.config);
        setSession(s);
        setExcluded(s.excludedFromAnalytics);
        setPassages(ps);
        setAttempts(as);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Something went wrong.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, user?.id, reload]);

  const items = React.useMemo(() => buildItems(passages, session ? rcQuestionLimit(session.config) : undefined), [passages, session]);

  // Finishing the drill completes its assignment. This repairs a write that did not arrive.
  const [assignmentUnsaved, setAssignmentUnsaved] = React.useState(false);
  const [assignmentTry, retryAssignment] = React.useReducer((n: number) => n + 1, 0);
  const finishedRun = session?.config.guidedDrill?.assignmentId ? session : null;
  React.useEffect(() => {
    setAssignmentUnsaved(false);
    if (!finishedRun || !user?.id) return;
    let cancelled = false;
    completeRcGuidedAssignment(user.id, finishedRun).catch((err) => {
      console.error('[rc:guided-assignment] completion did not save', err);
      if (!cancelled) setAssignmentUnsaved(true);
    });
    return () => { cancelled = true; };
    // One check for each finished run, not one for each change to its settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finishedRun?.id, user?.id, assignmentTry]);

  /** Scoring uses first attempts only, so a review re-answer never inflates it. */
  const firstAttempts = React.useMemo(() => firstRcAttempts(attempts), [attempts]);

  if (error) {
    return (
      <div className="review-page review-ground review-report">
        <div className="mx-auto max-w-2xl px-4 pt-16 sm:px-6">
          <div className="review-card space-y-4 px-6 py-8">
            <h1 className="review-serif text-3xl">Results</h1>
            <p className="text-[15px] text-muted-foreground">{error}</p>
            <button type="button" className="review-btn review-cta" onClick={() => navigate(returnTo?.startsWith('/guided') ? returnTo : '/rc')}>{returnTo?.startsWith('/guided') ? 'Back to your drill' : 'Go to Reading Comprehension'}</button>
          </div>
        </div>
      </div>
    );
  }

  if (!session || session.id !== sessionId || session.userId !== user?.id) {
    return (
      <div className="review-page review-ground review-report">
        <div className="mx-auto max-w-7xl px-4 pt-16 sm:px-6"><SittingSkeleton label="Loading your results…" /></div>
      </div>
    );
  }

  const sectionReturn = returnTo || '/practice/exams/attempts';
  if (selfChosen && sealed) {
    const skip = async () => {
      const sittingId = session.config.timedSectionSittingId;
      if (actionLock.current || !sittingId) return;
      const command = {};
      actionLock.current = command;
      setActionBusy(true); setActionError(null);
      try {
        await skipSelfChosenRcReview(sittingId, reviewRevision.current, reviewWriter.current);
        if (activeIdentity.current === identity) setReload(value => value + 1);
      } catch (err) {
        if (activeIdentity.current !== identity) return;
        if (err instanceof RcReviewConflictError && err.kind === 'finished') { setReload(value => value + 1); return; }
        if (err instanceof RcReviewConflictError) {
          // Another tab saved blind review work since this page opened. Read the
          // newer revision so a second, deliberate click can still skip.
          const fresh = await loadAssignedRcSeal(sittingId).catch(() => null);
          if (fresh?.revision !== undefined) reviewRevision.current = fresh.revision;
          setActionError('You saved blind review changes in another tab or window. Opening results now ends that review.');
          return;
        }
        setActionError(err instanceof Error ? err.message : 'Your results could not be opened. Try again.');
      } finally {
        if (actionLock.current === command) {
          actionLock.current = null;
          if (activeIdentity.current === identity) setActionBusy(false);
        }
      }
    };
    return <div className="review-page review-ground review-report px-4 pt-12 sm:pt-20"><main className="review-card mx-auto max-w-2xl space-y-5 px-6 py-8 sm:px-9 sm:py-10">
      <h1 className="review-serif text-3xl">{confirmSkip ? 'Open your results?' : 'Section complete'}</h1>
      <p className="text-muted-foreground">{confirmSkip
        ? 'Opening results ends your chance to blind review this section.'
        : 'Revisit any question before you see your score. Your timed answers are saved.'}</p>
      {actionError && <p role="alert" className="text-destructive">{actionError}</p>}
      <div className="flex flex-wrap gap-2">
        {confirmSkip ? <>
          <button type="button" className="review-btn review-cta" disabled={actionBusy} onClick={skip}>{actionBusy ? 'Opening results…' : 'Open results'}</button>
          <button type="button" className="review-btn review-btn-quiet" disabled={actionBusy}  onClick={() => setConfirmSkip(false)}>Cancel</button>
        </> : <>
          <button type="button" className="review-btn review-cta" onClick={() => navigate(`/rc/blind-review/${encodeURIComponent(session.id)}${returnTo ? '?returnTo=' + encodeURIComponent(returnTo) : ''}`)}>Blind review</button>
          <button type="button" className="review-btn review-btn-quiet"  onClick={() => navigate(sectionReturn)}>Review later</button>
          <button type="button" className="review-btn review-btn-quiet"  onClick={() => setConfirmSkip(true)}>Skip to results</button>
        </>}
      </div>
    </main></div>;
  }
  if (sealed) {
    return (
      <div className="review-page review-ground review-report px-4 pt-12 sm:pt-20"><main className="review-card mx-auto max-w-2xl space-y-5 px-6 py-8 sm:px-9 sm:py-10">
        <h1 className="review-serif text-3xl">Section complete</h1>
        <p className="text-muted-foreground">
          Blind review comes first. Answer the questions again, untimed. Any you leave alone keep their timed answer. Your score and the credited answers open when you finish.
        </p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="review-btn review-cta" onClick={() => navigate(`/rc/blind-review/${encodeURIComponent(session.id)}`)}>Blind review</button>
          <button type="button" className="review-btn review-btn-quiet"  onClick={() => navigate('/classroom')}>Back to Classroom</button>
        </div>
      </main></div>
    );
  }

  if (selfChosen) {
    return <RcSelfChosenReport session={session} passages={passages} items={items} attempts={firstAttempts}
      review={assignedReview} returnTo={sectionReturn} />;
  }

  const total = items.length;
  // A question left alone in blind review keeps its timed result, with the
  // saved verdict rather than a fresh grade. The rest are graded against the
  // same answer key the report shows.
  const reviewedLetters = new Map((assignedReview?.answers ?? [])
    .filter((a) => items.some((i) => i.question.questionId === a.questionId))
    .map((a) => [a.questionId, a.letter] as const));
  const assignedReviewRight = items.filter((i) => {
    const letter = reviewedLetters.get(i.question.questionId);
    return letter === undefined ? firstAttempts.get(i.question.questionId)?.isCorrect === true : letter === i.question.correctAnswer;
  }).length;
  const leftAlone = assignedReview?.completedAt
    ? new Set(items.map((i) => i.question.questionId).filter((id) => !reviewedLetters.has(id))) : undefined;
  const correct = items.filter(
    (i) => firstAttempts.get(i.question.questionId)?.isCorrect === true,
  ).length;
  const answered = items.filter((i) => firstAttempts.get(i.question.questionId)?.selected).length;
  const totalMs = [...firstAttempts.values()].reduce((n, a) => n + a.timeMs, 0);
  const percent = total > 0 ? Math.round((correct / total) * 100) : 0;
  const protectedSection = !!session.config.timedSectionSittingId || !!session.config.practiceTestRunId;
  const sectionTimeMs = protectedSection && Number.isFinite(session.config.clockElapsedSeconds)
    ? session.config.clockElapsedSeconds! * 1000 : null;
  const isTimed = session.config.timing.mode === 'per_passage_budget';

  const missedPassageIds = rcRetryPassageIds(items, firstAttempts, includeSkipped);

  // A session enters state only after the account parent-release guard succeeds.
  const revealed = canRevealRcResults(session, true);
  const runAction = async (operation: (actorId: string, isCurrent: () => boolean) => Promise<void>) => {
    if (actionLock.current || !user?.id || session.id !== sessionId || session.userId !== user.id) return;
    const actorId = user.id;
    const command = {};
    const isCurrent = () => activeIdentity.current === identity;
    actionLock.current = command; setActionBusy(true); setActionError(null);
    try { await operation(actorId, isCurrent); }
    catch (err) { if (isCurrent()) setActionError(err instanceof Error ? err.message : 'That change did not save. Try again.'); }
    finally {
      if (actionLock.current === command) actionLock.current = null;
      if (isCurrent()) setActionBusy(false);
    }
  };
  const drillMisses = () => runAction(async (actorId, isCurrent) => {
    if (protectedSection) throw new Error('Start a new drill from Practice to retry a protected section.');
    // The durable command includes its payload, so recovery cannot adopt unrelated work.
    const key = `lsatu:rc-missed-create:v1:${actorId}:${session.id}`;
    const { resultsRevealedAt: _reveal, draftAnswers: _drafts, ...config } = missedRcConfig(session.config);
    const requested = { config, passageIds: missedPassageIds };
    const stored = localStorage.getItem(key);
    const pending = stored ? JSON.parse(stored) : { id: crypto.randomUUID(), ...requested };
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pending.id ?? '')
      || canonical(pending.config) !== canonical(config) || canonical(pending.passageIds) !== canonical(missedPassageIds)) {
      throw new Error('The saved retry command does not match this drill. Return to Practice to start a new drill.');
    }
    if (!stored) localStorage.setItem(key, JSON.stringify(pending));
    let fresh = await getSession(pending.id, actorId);
    if (!isCurrent()) return;
    if (!fresh) {
      try { fresh = await createSession(config, missedPassageIds, { id: pending.id, actorId }); }
      catch (err) { if (!isCurrent()) return; fresh = await getSession(pending.id, actorId); if (!fresh) throw err; }
    }
    if (!isCurrent()) return;
    if (fresh.userId !== actorId || fresh.id !== pending.id || fresh.status !== 'in_progress'
      || canonical(fresh.config) !== canonical(config) || canonical(fresh.passageIds) !== canonical(missedPassageIds)) {
      throw new Error('The new drill does not match the saved retry command. Return to Practice to check your drills.');
    }
    localStorage.removeItem(key);
    navigate('/rc/drill?sessionId=' + fresh.id);
  });
  const toggleExcluded = () => runAction(async (actorId, isCurrent) => {
    if (protectedSection) return;
    const next = !excluded;
    await setSessionExcluded(session.id, next);
    if (isCurrent()) setExcluded(next);
  });
  const revealResults = () => runAction(async (actorId, isCurrent) => {
    const saved = await revealSessionResults(session.id, actorId);
    if (isCurrent()) setSession(saved);
  });

  // A guided drill belongs to its own page. The student may have no other way into Reading Comprehension.
  const guided = rcGuidedHome(session.config);
  const home = { href: guided ? returnTo ?? guided.href : '/rc', label: `Back to ${guided?.title ?? 'Reading Comprehension'}` };
  const named = protectedSection && passages[0]?.preptest && passages[0]?.section;
  const openQuestion = (questionId: number) => navigate(`/rc/drill?sessionId=${session.id}&review=1&q=${questionId}`);
  const reviewScore = assignedReview?.completedAt ? assignedReviewRight : null;
  const historical = items.some((item) => {
    const attempt = firstAttempts.get(item.question.questionId);
    return attempt && isHistoricalRcGrade(item.question.questionId, item.question.correctAnswer, attempt.selected, attempt.isCorrect);
  });
  const answeredMs = items.reduce((sum, i) => {
    const a = firstAttempts.get(i.question.questionId);
    return a?.selected ? sum + a.timeMs : sum;
  }, 0);

  return (
    <div data-student-report={student||undefined} className="review-page review-ground review-report pb-16">
      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-4 sm:px-6 sm:pt-6">
        {!revealed && <>
          <button type="button" onClick={() => navigate(home.href)}
            className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
            <ArrowLeft className="h-4 w-4" aria-hidden />{home.label}
          </button>
          <section className="review-card max-w-2xl space-y-5 px-6 py-8 sm:px-9 sm:py-10">
            <h1 className="review-serif text-3xl">Your drill is complete</h1>
            <p className="max-w-[60ch] text-[15px] leading-relaxed text-muted-foreground">Your answers are saved. Review them before seeing your score or the credited answers.</p>
            <div className="review-actions flex flex-wrap gap-3">
              <button type="button" className="review-btn review-cta" disabled={actionBusy} onClick={() => navigate(`/rc/drill?sessionId=${session.id}&review=1`)}>Review without answers</button>
              <button type="button" className="review-btn review-btn-quiet" disabled={actionBusy} onClick={revealResults}>{actionBusy ? 'Saving…' : 'Reveal score and answers'}</button>
            </div>
          </section>
        </>}

        {revealed && (
          <SittingHeader
            kind={protectedSection ? 'Section report · Reading Comprehension' : `${isTimed ? 'Timed' : 'Untimed'} drill · Reading Comprehension`}
            name={named ? `PT${passages[0].preptest}.S${passages[0].section}` : `${passages.length} passage${passages.length === 1 ? '' : 's'}`}
            date={session.completedAt}
            raw={{
              correct,
              total,
              reviewed: reviewScore,
              note: (
                <ul className="flex flex-wrap gap-x-5 gap-y-1">
                  <li>{percent}% right</li>
                  {reviewScore !== null && <li>{blindReviewNote(correct, reviewScore)}</li>}
                  {reviewScore !== null && <li>You answered {reviewedLetters.size} of {total} again</li>}
                </ul>
              ),
            }}
            figures={[
              ...(reviewScore !== null ? [{ label: 'Blind review', value: reviewScore, of: total }] : []),
              { label: protectedSection ? 'Section time' : 'Total time', value: protectedSection ? (sectionTimeMs === null ? 'Not saved' : clock(sectionTimeMs)) : clock(totalMs) },
              ...(answeredMs > 0 ? [{ label: 'Avg per answer', value: clock(answeredMs / answered) }] : []),
              ...(total > answered ? [{ label: 'Unanswered', value: total - answered }] : []),
            ]}
            insight={sittingInsight(rcReportParts(passages, items, firstAttempts))}
            backLabel={home.label}
            onBack={() => navigate(home.href)}
            heading="h1"
          >
            {historical && <p role="status">A saved response has a recorded score that differs from the corrected answer key. This report preserves the recorded score and shows the current credited answer. Your saved answers and timing have not changed.</p>}
          </SittingHeader>
        )}

        {(returnTo && !guided || revealed) && (
          <div className="review-actions flex flex-wrap items-center gap-3">
            {/* Inside a practice test the sitting is not over, so getting back to it
                is the primary action and everything else waits until the end. */}
            {returnTo && !guided && (
              <button type="button" className="review-btn review-cta w-full sm:w-auto" onClick={() => navigate(returnTo)}>
                {session.config.practiceTestRunId ? 'Back to your practice test' : returnTo.startsWith('/classroom') ? 'Back to classroom' : 'Back to Practice'}
              </button>
            )}
            {revealed && (
              <button type="button" className={cn('review-btn w-full sm:w-auto', returnTo && !guided ? 'review-btn-quiet' : 'review-cta')}
                onClick={() => navigate(`/rc/drill?sessionId=${session.id}&review=1`)}>
                Review all
              </button>
            )}
            {revealed && !guided && (
              <button type="button" className="review-btn review-btn-quiet"
                disabled={actionBusy || protectedSection || missedPassageIds.length === 0}
                title={
                  protectedSection ? 'Start a new drill from Practice to retry a protected section.' : missedPassageIds.length === 0 ? 'You did not miss anything in this drill' : undefined
                }
                onClick={drillMisses}>
                Drill your misses
              </button>
            )}
            {!guided && <button type="button" className="review-btn review-btn-quiet" onClick={() => navigate('/rc')}>New drill</button>}
            {revealed && !protectedSection && !guided && (
              <div className="w-full text-sm text-muted-foreground">
                <label className="flex min-h-11 items-center gap-2">
                  <input type="checkbox" checked={includeSkipped} disabled={actionBusy} onChange={event => setIncludeSkipped(event.target.checked)} />
                  Include unanswered questions
                </label>
                <p>A new drill includes every question in each selected passage. {includeSkipped ? 'Passages with unanswered questions are included.' : 'Only passages with an incorrect answered question are included.'}</p>
              </div>
            )}
          </div>
        )}
        {actionError && <p role="alert" className="review-wrong text-sm font-semibold">{actionError}</p>}
        {assignmentUnsaved && (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
            <p>Your answers are saved, but this drill is not marked complete yet.</p>
            <button type="button" className="review-btn review-btn-quiet" onClick={retryAssignment}>Mark it complete</button>
          </div>
        )}
        {!protectedSection && <RcReviewSuggestions key={`${user!.id}:${session.id}`} actorId={user!.id} sessionId={session.id} items={items} firstAttempts={firstAttempts} />}

        {revealed && (
          <RcReportBody key={session.id} passages={passages} items={items} attempts={firstAttempts} timed={isTimed}
            reviewed={assignedReview?.completedAt ? reviewedLetters : null}
            leftAlone={leftAlone}
            onOpen={openQuestion} />
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-5 text-sm text-muted-foreground">
          <button type="button" className="review-more text-foreground disabled:opacity-50"
            disabled={actionBusy || protectedSection}
            title={protectedSection ? 'Protected section records retain their saved analytics status.' : undefined}
            onClick={toggleExcluded}>
            {excluded ? 'Include in analytics' : 'Exclude from analytics'}
          </button>
          {protectedSection
            ? <p>A timed section keeps the analytics setting it was saved with.</p>
            : <p role="status">{excluded ? 'This sitting is excluded from analytics.' : 'This sitting is included in analytics.'}</p>}
        </div>
      </div>
    </div>
  );
}
