import * as React from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import QuestionFoot from '@/components/drill/question/QuestionFoot';
import QuestionScreen, { useQuestionSurface } from '@/components/drill/question/QuestionScreen';
import QuestionTopBar from '@/components/drill/question/QuestionTopBar';
import { SmartDrillProgress, isSmartPassage, scoreSmartAnswer } from '@/components/drill/SmartDrillProgress';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { timedSectionResumeHref } from '@/lib/timedSectionAdoption';
import { useAuth } from '@/contexts/AuthContext';
import HelpSheet from '@/components/help/HelpSheet';
import AppLoading from '@/components/common/AppLoading';
import { RcPager, formatClock } from '../components/RcChrome';
import { RcDisplayMenu } from '../components/RcDisplayMenu';
import { RcExamPane, rcScreenTypeStyles } from '../components/RcExamPane';
import { RcEvidenceProvider, type RcShownEvidence } from '../components/RcEvidenceText';
import { RcPassagePane } from '../components/RcPassagePane';
import { RcQuestionPane } from '../components/RcQuestionPane';
import { useRcPlayerExposure } from '../hooks/useRcPlayerExposure';
import { useRcTraining } from '../hooks/useRcTraining';
import { useRcPresentationTraining } from '../hooks/useRcPresentationTraining';
import { RcLearningStatus, RcSavedNotes } from '../components/RcTraining';
import { RcPassageSummary } from '../components/RcPassageSummary';
import { RcBookmarks, RcQuestionDetails, RcSubmitConfirm } from '../components/RcModals';
import { RC_DIRECTIONS } from '../lib/rcDirections';
import { readActiveRcAnswerBackups, readRcAnswerBackups, writeRcAnswerBackup, requestRcAnswerBackupSave, clearRcAnswerBackup } from '../lib/rcAnswerBackup';
import { completedRcDestination, rcReviewRedirect } from '../lib/rcSessionDestination';
import { safeRcReturnTo } from '../lib/rcReturnTo';
import { canRevealRcResults } from '../lib/rcResultsReveal';
import { toast } from 'sonner';
import { rcGuidedHome } from '@/lib/rcGuidedDrills';
import { completeRcGuidedAssignment } from '../api/rcGuidedRuns';
import { assertRcParentReleased } from '../api/rcProtectedRelease';
import { loadAssignedRcSeal, isAssignedRcSealed } from '../api/rcAssignedReview';
import { RC_FONT_SIZES, RC_LINE_HEIGHTS, useRcA11y } from '../hooks/useRcA11y';
import { useRcFind } from '../hooks/useRcFind';
import { useRcHighlights } from '../hooks/useRcHighlights';
import { useRcFlagPersistence } from '../hooks/useRcFlagPersistence';
import StudyAidsControls from '@/components/drill/official/StudyAidsControls';
import DrillActorScope from '@/components/drill/DrillActorScope';
import { useQuestionStudyTools } from '@/hooks/useQuestionStudyTools';
import {
  bookmarkHref,
  eliminationsFor as studyEliminationsFor,
  setEliminations as setStudyEliminations,
  isBookmarked as isStudyBookmarked,
  listBookmarks,
  removeBookmark,
  studyQuestionKey,
  toggleBookmark,
} from '@/lib/questionStudyTools';
import { loadPassage, loadPassages } from '../lib/rcBank';
import { hydrateFromAttempts } from '../lib/rcHydration';
import { openingRcAttempts, openingRcSession } from '../lib/rcSmartDrillOpen';
import { rcDrillSaved } from '../lib/rcUnsavedDrills';
import {
  assertRcQuestionLimit,
  currentItem as getCurrentItem,
  initialState,
  isRevealed,
  itemsForPassage,
  pagerEntries,
  passageComplete,
  rcQuestionLimit,
  rcSessionReducer,
  totalBudgetSeconds,
  unansweredCount,
  type RcPagerEntry,
  type RcSessionItem,
} from '../lib/rcSession';
import {
  completeSession,
  createSession,
  getSession,
  recordAttempt,
  saveSessionClock,
} from '../api/rcProgress';
import type { RcAttempt, RcDrillConfig, RcDrillSession, RcHighlightMode, RcLetter, RcPassage } from '../lib/rcTypes';
import { readRcDraftAnswers } from '../lib/rcTypes';
// The player owns player.css; rc.css carries the review layer, which mounts
// inside the player too, so it must not depend on the hub having been visited.
import '../rc.css';
import '../player.css';

const DEFAULT_CONFIG: RcDrillConfig = {
  reveal: 'per_passage',
  timing: { mode: 'unlimited' },
  source: 'manual',
};
/** What stands above the message when a drill could not open. */
const WAITING_BAR = <header className="q-top"><h1 className="q-title">Reading Comprehension</h1></header>;
const TEXT_SIZES = RC_FONT_SIZES.map((size) => ({ value: size, label: `${size}%` }));
const isHandoffError = (err: unknown) =>
  err instanceof Error && err.message.includes('another device');
const clockBackupKey = (sessionId: string) => `lsatu:rc-clock:${sessionId}`;
const reviewBackupKey = (owner: string, session: string) => `lsatu:rc-review-answer:${owner}:${session}`;

function readClockBackup(sessionId: string): number {
  try {
    const seconds = Number(window.localStorage.getItem(clockBackupKey(sessionId)));
    return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  } catch {
    return 0;
  }
}

function writeClockBackup(sessionId: string, seconds: number): void {
  try {
    window.localStorage.setItem(clockBackupKey(sessionId), String(Math.max(0, seconds)));
  } catch {
    // The account row still saves on the heartbeat when local storage is unavailable.
  }
}

/**
 * The player is remounted whenever the signed-in actor changes. Its reducer
 * holds answers, cross-outs, flags and session ids for one account; a fresh
 * mount drops them, and the old mount's in-flight loads are cancelled by
 * their own effect cleanups, so nothing of account A paints or saves under B.
 */
export default function RcPlayer() {
  const { user } = useAuth();
  return (
    <DrillActorScope actorId={user?.id}>
      <RcPlayerRunner />
    </DrillActorScope>
  );
}

function RcPlayerRunner() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  /**
   * Where to go when this sitting is over. Same-origin paths only — it arrives
   * on the query string, so anything else would be an open redirect.
   */
  const returnToParam = params.get('returnTo');
  const returnTo = safeRcReturnTo(returnToParam) ?? null;
  /**
   * The way out of the player. A leg of a practice test says where it came
   * from, and a guided drill goes back to its own page; anything else lands on
   * the RC hub. The LR/RC toggle is a different errand and keeps its own hub
   * navigation below.
   */
  const [config, setConfig] = React.useState<RcDrillConfig>(DEFAULT_CONFIG);
  const guidedHome = rcGuidedHome(config);
  const exitPath = returnTo ?? guidedHome?.href ?? '/rc';
  const [passages, setPassages] = React.useState<RcPassage[] | null>(null);
  const [sessionId, setSessionId] = React.useState<string | null>(null);
  const [sessionOwnerId, setSessionOwnerId] = React.useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = React.useState<string | null>(null);
  const [loadingAnswers, setLoadingAnswers] = React.useState(true);
  const [answerLoadError, setAnswerLoadError] = React.useState(false);
  const [answerLoadRevision, retryAnswerLoad] = React.useReducer((revision: number) => revision + 1, 0);
  const [error, setError] = React.useState<string | null>(null);
  const [state, dispatch] = React.useReducer(rcSessionReducer, [], () => initialState([]));
  const completedRef = React.useRef(false);
  const completionPendingRef = React.useRef(false);
  const attemptIdsRef = React.useRef(new Map<number, string>());
  const draftTimeMsRef = React.useRef(new Map<number, number>());
  const answerWriteGenerationRef = React.useRef(0);
  const pendingReviewRef = React.useRef<{ attempt: RcAttempt; generation: number } | null>(null);
  const reviewWriteBusyRef = React.useRef(false);
  const [reviewSaving, setReviewSaving] = React.useState(false);

  const reviewOnly = params.get('review') === '1';
  const protectedReview = reviewOnly && (!!config.timedSectionSittingId || !!config.practiceTestRunId);
  const targetQuestionId = Number(params.get('q')) || null;
  // Study aids. RC highlights keep their own store (useRcHighlights), and
  // answered cross-outs travel on the attempt row. This adds bookmarks, and
  // keeps an unanswered question's cross-outs on this device for this
  // session so a reload does not lose them. A timed or practice-test
  // section, and its protected review, get none of it.
  const studyAidsEnabled =
    !!user?.id && !config.timedSectionSittingId && !config.practiceTestRunId && !protectedReview;
  const studyTools = useQuestionStudyTools(studyAidsEnabled ? user?.id : null);
  /** Session-scoped, so a later drill of the same question starts clean. */
  const rcCrossOutRef = (sid: string, questionId: number) => ({ family: 'rc' as const, id: `${sid}:${questionId}` });
  const changedCrossOuts = React.useRef(new Set<number>());
  const flagPersistence = useRcFlagPersistence({
    actorId: user?.id, sessionId,
    enabled: !!sessionId && sessionOwnerId === user?.id && !loadingAnswers && !answerLoadError && !protectedReview,
    recordedQuestionIds: [...state.recorded],
  });
  React.useEffect(() => {
    for (const [questionId, flagged] of flagPersistence.pendingFlags) {
      if (state.flagged.has(questionId) !== flagged) dispatch({ type: 'toggleFlag', questionId });
    }
  }, [flagPersistence.pendingFlags, state.flagged]);

  React.useEffect(() => {
    if (!changedCrossOuts.current.size || loadingAnswers || answerLoadError || !studyAidsEnabled || reviewOnly || !sessionId || sessionOwnerId !== user?.id || sessionStatus !== 'in_progress') return;
    const changed = [...changedCrossOuts.current];
    changedCrossOuts.current.clear();
    studyTools.update((saved) => changed.reduce((next, q) =>
      state.recorded.has(q) ? next : setStudyEliminations(next, rcCrossOutRef(sessionId, q), state.eliminations.get(q) ?? []), saved));
    // Persist the reducer's committed set, never the event handler's stale state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.eliminations, state.recorded, loadingAnswers, answerLoadError, studyAidsEnabled, reviewOnly, sessionId, sessionOwnerId, sessionStatus, user?.id]);

  /* ------------------------------------------------------------ boot */

  React.useEffect(() => {
    let cancelled = false;
    const answerWriteGeneration = ++answerWriteGenerationRef.current;

    // A new drill starts clean. React Router keeps this component mounted
    // across a search-param change, so without this the previous sitting's
    // re-attempts, clock, scroll positions and open modal ride into the next one.
    setError(null);
    changedCrossOuts.current.clear();
    setPassages(null);
    setSessionId(null);
    setSessionOwnerId(null);
    setSessionStatus(null);
    setLoadingAnswers(true);
    setAnswerLoadError(false);
    completedRef.current = false;
    completionPendingRef.current = false;
    attemptIdsRef.current.clear();
    draftTimeMsRef.current.clear();
    pendingSaveRef.current = null;
    pendingReviewRef.current = null;
    reviewWriteBusyRef.current = false;
    setReviewSaving(false);
    navigationInFlightRef.current = false;
    setSavingNavigation(false);
    setSubmitting(false);
    setRetryingSave(false);
    setSaveError(null);
    setReattemptPicks(new Map());
    setPriorReviewAttempts(new Map());
    setSkippedReattempt(new Set());
    setFirstAttemptEliminations(new Map());
    setScrollTops(new Map());
    setElapsed(0);
    setPassageOnly(false);
    setFindQuery('');
    setHighlightMode('none');
    setModal(null);

    (async () => {
      try {
        const existingId = params.get('sessionId');
        const passageParam = params.get('passage');
        const routed = (location.state ?? {}) as {
          config?: RcDrillConfig;
          passageIds?: number[];
          sessionId?: string;
        };

        async function checkReviewAccess(session: RcDrillSession, actorId: string) {
          await assertRcParentReleased(session, actorId);
          const sittingId = session.config.timedSectionSittingId;
          if (session.status === 'completed' && sittingId && !session.config.practiceTestRunId
            && isAssignedRcSealed(await loadAssignedRcSeal(sittingId))) {
            if (!cancelled) navigate(completedRcDestination(session.id, returnTo), { replace: true });
            return false;
          }
          return true;
        }

        if (existingId) {
          const session = await openingRcSession(existingId, user?.id);
          if (!session) throw new Error('That drill could not be found.');
          if (session.status === 'abandoned') throw new Error('This drill was discarded. Start a new drill from Practice.');
          if (!user || session.userId !== user.id) throw new Error('This drill belongs to another account.');
          if (reviewOnly && !(await checkReviewAccess(session, user.id))) return;
          if (cancelled) return;
          if (session.config.timedSectionSittingId && !reviewOnly) {
            if (!cancelled) navigate(timedSectionResumeHref(session.config.timedSectionSittingId), { replace: true });
            return;
          }
          const reviewRedirect = rcReviewRedirect(session.status, reviewOnly, location.search);
          if (reviewRedirect) {
            if (!cancelled) navigate(reviewRedirect, { replace: true });
            return;
          }
          if (session.status === 'completed' && !reviewOnly) {
            if (!cancelled) {
              completedRef.current = true;
              navigate(completedRcDestination(session.id, returnTo, session.config.practiceTestRunId), { replace: true });
            }
            return;
          }
          const loaded = await loadPassages(session.passageIds);
          if (cancelled) return;
          // Kept before the check, so a drill that cannot open still knows its way back.
          setConfig(session.config);
          assertRcQuestionLimit(loaded, session.config);
          setSessionOwnerId(session.userId);
          setSessionStatus(session.status);
          setElapsed(Math.max(session.config.clockElapsedSeconds ?? 0, readClockBackup(session.id)));
          setSessionId(session.id);
          setPassages(loaded);
          return;
        }

        if (passageParam) {
          if (reviewOnly) throw new Error('A saved drill is needed for review.');
          const passage = await loadPassage(Number(passageParam));
          if (!passage) throw new Error('That passage could not be found.');
          const session = await createSession(DEFAULT_CONFIG, [passage.passageId]);
          if (cancelled) return;
          setConfig(DEFAULT_CONFIG);
          setSessionOwnerId(session.userId);
          setSessionStatus(session.status);
          setSessionId(session.id);
          setPassages([passage]);
          return;
        }

        if (routed.passageIds?.length) {
          if (reviewOnly && !routed.sessionId) throw new Error('A saved drill is needed for review.');
          const nextConfig = routed.config ?? DEFAULT_CONFIG;
          const session =
            routed.sessionId
              ? await getSession(routed.sessionId)
              : await createSession(nextConfig, routed.passageIds);
          if (cancelled) return;
          if (!session) throw new Error('That drill could not be found.');
          if (session.status === 'abandoned') throw new Error('This drill was discarded. Start a new drill from Practice.');
          if (session && (!user || session.userId !== user.id)) throw new Error('This drill belongs to another account.');
          if (reviewOnly && user && !(await checkReviewAccess(session, user.id))) return;
          if (cancelled) return;
          if (session.config.timedSectionSittingId && !reviewOnly) {
            navigate(timedSectionResumeHref(session.config.timedSectionSittingId), { replace: true });
            return;
          }
          const reviewRedirect = session ? rcReviewRedirect(session.status, reviewOnly, location.search) : null;
          if (reviewRedirect) {
            navigate(reviewRedirect, { replace: true });
            return;
          }
          if (session?.status === 'completed' && !reviewOnly) {
            completedRef.current = true;
            navigate(completedRcDestination(session.id, returnTo, session.config.practiceTestRunId), { replace: true });
            return;
          }
          const loaded = await loadPassages(routed.passageIds);
          if (cancelled) return;
          assertRcQuestionLimit(loaded, session.config);
          setConfig(session?.config ?? nextConfig);
          if (session) {
            setSessionOwnerId(session.userId);
            setSessionStatus(session.status);
            setElapsed(Math.max(session.config.clockElapsedSeconds ?? 0, readClockBackup(session.id)));
          }
          setSessionId(session?.id ?? null);
          setPassages(loaded);
          return;
        }

        throw new Error('No drill to run. Start one from the Reading Comprehension hub.');
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Something went wrong.');
      }
    })();

    return () => {
      cancelled = true;
      if (answerWriteGenerationRef.current === answerWriteGeneration) answerWriteGenerationRef.current++;
    };
    // Re-boot when the drill being pointed at changes: React Router keeps this
    // component mounted across a search-param change, so an empty dep list
    // would leave a stale session on screen (resume, drill-your-misses).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.get('sessionId'), params.get('passage'), location.key]);

  // Seed the machine once the passages land, and restore prior work on resume.
  React.useEffect(() => {
    if (!passages) return;
    setLoadingAnswers(true);
    setAnswerLoadError(false);
    const seeded = initialState(passages, rcQuestionLimit(config));
    const targetIndex = targetQuestionId
      ? seeded.items.findIndex((item) => item.question.questionId === targetQuestionId)
      : -1;
    dispatch({
      type: 'restore',
      state: {
        ...seeded,
        currentIndex: targetIndex >= 0 ? targetIndex : seeded.currentIndex,
        paused: true,
      },
    });

    if (!sessionId || !sessionOwnerId) return;
    const clockNeedsSave = !reviewOnly && sessionStatus === 'in_progress'
      && Math.floor(readClockBackup(sessionId)) > (config.clockElapsedSeconds ?? 0);
    const pendingAnswers = readActiveRcAnswerBackups(sessionOwnerId, sessionId, sessionStatus, reviewOnly)
      .filter((answer) => seeded.items.some((entry) => entry.question.questionId === answer.questionId));
    const accountDrafts = !reviewOnly && sessionStatus === 'in_progress'
      && !config.timedSectionSittingId && !config.practiceTestRunId
      ? readRcDraftAnswers(config.draftAnswers).filter((draft) => seeded.items.some((entry) =>
        entry.question.questionId === draft.questionId && entry.question.choices.some((choice) => choice.letter === draft.selected)))
      : [];
    const pendingAnswer = pendingAnswers.at(-1);
    for (const draft of accountDrafts) {
      attemptIdsRef.current.set(draft.questionId, draft.attemptId);
      draftTimeMsRef.current.set(draft.questionId, draft.timeMs ?? 0);
    }
    for (const answer of pendingAnswers) attemptIdsRef.current.set(answer.questionId, answer.attemptId);
    if (pendingAnswer) {
      dispatch({
        type: 'restore',
        state: {
          answers: new Map(pendingAnswers.map((answer) => [answer.questionId, answer.selected])),
          currentIndex: Math.min(Math.max(pendingAnswer.currentIndex, 0), seeded.items.length - 1),
          paused: true,
        },
      });
      setElapsed((old) => Math.max(old, ...pendingAnswers.map((answer) => answer.elapsed)));
      if (pendingAnswers.some((answer) => answer.saveRequested)) setSaveError('Your last answer still needs to save.');
    }
    // The component stays mounted across a session change, so this promise can
    // land after the player has already moved to a different drill. Without the
    // guard, session A's answers get restored into session B.
    let cancelled = false;
    openingRcAttempts(sessionId, sessionOwnerId)
      .then((attempts) => {
        if (cancelled) return;
        const hydrated = hydrateFromAttempts({
          items: seeded.items,
          attempts,
          revealMode: config.reveal,
          reviewOnly,
          draftAnswers: accountDrafts,
        });
        // An unanswered question has no attempt row to carry its cross-outs,
        // so bring them back from this device's session-scoped copy. Never
        // in review, never over cross-outs an attempt already holds.
        const liveEliminations = new Map(hydrated.eliminations);
        if (!reviewOnly && studyAidsEnabled) {
          for (const entry of seeded.items) {
            const q = entry.question.questionId;
            if (hydrated.recorded.has(q) || (hydrated.eliminations.get(q)?.length ?? 0) > 0) continue;
            const saved = studyEliminationsFor(studyTools.state, rcCrossOutRef(sessionId, q));
            if (saved.length) liveEliminations.set(q, saved as RcLetter[]);
          }
        }
        const savedIndex = config.currentQuestionIndex;
        const unsavedAnswers = pendingAnswers.filter((answer) => !hydrated.recorded.has(answer.questionId));
        const pendingSaves = unsavedAnswers.filter((answer) => answer.saveRequested);
        const lastUnsavedAnswer = unsavedAnswers.at(-1);
        const restoredAnswers = new Map(hydrated.answers);
        for (const answer of unsavedAnswers) restoredAnswers.set(answer.questionId, answer.selected);
        const resumeIndex = !reviewOnly && Number.isSafeInteger(savedIndex) && savedIndex >= 0 && savedIndex < seeded.items.length
          ? savedIndex : hydrated.firstUnansweredIndex === -1 ? 0 : hydrated.firstUnansweredIndex;
        dispatch({
          type: 'restore',
          state: {
            answers: restoredAnswers,
            // In review this stays empty: `state.eliminations` is what a
            // re-attempt writes, and seeding it with the FIRST attempt's
            // cross-outs would file them against the second. The restored set
            // goes to `firstAttemptEliminations`, for display only. Resuming a
            // live drill is the opposite case — there they are still the
            // student's working set, so they come straight back.
            eliminations: reviewOnly ? new Map() : liveEliminations,
            flagged: hydrated.flagged,
            recorded: hydrated.recorded,
            revealed: hydrated.revealed,
            reviewedPassages: hydrated.reviewedPassages,
            currentIndex:
              lastUnsavedAnswer
                ? Math.min(Math.max(lastUnsavedAnswer.currentIndex, 0), seeded.items.length - 1)
                : targetIndex >= 0
                ? targetIndex
                : resumeIndex,
            submitted: hydrated.submitted,
            paused: clockNeedsSave || pendingSaves.length > 0,
          },
        });
        for (const answer of pendingAnswers) {
          if (attempts.some((attempt) => attempt.id === answer.attemptId && attempt.questionId === answer.questionId)) {
            clearRcAnswerBackup(sessionOwnerId, sessionId, answer.questionId, answer.attemptId);
          }
        }
        if (!pendingSaves.length) setSaveError(null);
        if (clockNeedsSave) setSaveError('Your saved clock still needs to reach your account.');
        // What the student crossed out the first time is theirs to see in
        // review. It is display only: the array written with a re-attempt is
        // built from what they do on this visit, not from this.
        setFirstAttemptEliminations(hydrated.eliminations);
        if (reviewOnly && !config.timedSectionSittingId && !config.practiceTestRunId) {
          const validHistory = new Map([...hydrated.reviewAttempts].map(([id, rows]) => [id, rows.filter(row =>
            row.selected && seeded.items.find(entry => entry.question.questionId === id)?.question.choices.some(choice => choice.letter === row.selected))]));
          setPriorReviewAttempts(validHistory);
          setReattemptPicks(new Map([...validHistory].flatMap(([id, rows]) => rows.length ? [[id, rows.at(-1)!.selected!] as [number, RcLetter]] : [])));
        }
        setLoadingAnswers(false);
      })
      .catch(() => {
        if (cancelled) return;
        setAnswerLoadError(true);
        setLoadingAnswers(false);
        dispatch({ type: 'setPaused', paused: true });
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passages, sessionId, sessionOwnerId, sessionStatus, targetQuestionId, answerLoadRevision]);

  /* ----------------------------------------------------------- tools */

  const a11y = useRcA11y();
  const passageIds = React.useMemo(() => (passages ?? []).map((p) => p.passageId), [passages]);
  const highlights = useRcHighlights(passageIds, user?.id);

  const [passageOnly, setPassageOnly] = React.useState(false);
  const [findQuery, setFindQuery] = React.useState('');
  const [highlightMode, setHighlightMode] = React.useState<RcHighlightMode>('none');
  const [modal, setModal] = React.useState<'details' | 'bookmarks' | 'submit' | null>(null);
  // Full-width reflow may clamp scrollTop. Keep the split position separately.
  const [scrollTops, setScrollTops] = React.useState<Map<string, number>>(new Map());
  const [priorReviewAttempts, setPriorReviewAttempts] = React.useState<Map<number, RcAttempt[]>>(new Map());
  const [reattemptPicks, setReattemptPicks] = React.useState<Map<number, RcLetter>>(new Map());
  const [skippedReattempt, setSkippedReattempt] = React.useState<Set<number>>(new Set());
  /**
   * What the student crossed out on their FIRST attempt, restored so review can
   * show it back to them. Held apart from `state.eliminations` on purpose: that
   * map is what a re-attempt writes, and merging the two would file the first
   * attempt's cross-outs against the second.
   */
  const [firstAttemptEliminations, setFirstAttemptEliminations] = React.useState<
    Map<number, RcLetter[]>
  >(new Map());
  /** A write that did not land. Shown to the student rather than swallowed. */
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [retryingSave, setRetryingSave] = React.useState(false);
  const surface = useQuestionSurface();
  const [submitting, setSubmitting] = React.useState(false);
  /** The question or passage whose answers are on their way to the account. Named, so a slow save on one never holds up another. */
  const [checking, setChecking] = React.useState<string | null>(null);
  const [savingNavigation, setSavingNavigation] = React.useState(false);
  const navigationInFlightRef = React.useRef(false);
  const pendingSaveRef = React.useRef<(() => Promise<boolean>) | null>(null);
  const failAccountSave = React.useCallback((message: string) => {
    setSaveError(message);
    dispatch({ type: 'setPaused', paused: true });
  }, []);
  // A drill just opened may still be saving. If that fails, say so before the student goes on.
  React.useEffect(() => {
    if (!sessionId || loadingAnswers) return;
    let current = true;
    rcDrillSaved(sessionId)?.catch(() => { if (current) failAccountSave('This drill has not reached your account yet.'); });
    return () => { current = false; };
  }, [sessionId, loadingAnswers, failAccountSave]);
  /**
   * LR carries a help circle on every question and RC carried none, in either
   * mode — so a student stuck on a passage had no route to Joshua from where
   * they were stuck.
   */
  const [helpOpen, setHelpOpen] = React.useState(false);

  const item = getCurrentItem(state);
  const find = useRcFind(findQuery, item?.passage.passageId);
  // The passage lines an explanation asked for. They belong to that question, so they clear with it.
  const [evidence, setEvidence] = React.useState<(RcShownEvidence & { questionId: number }) | null>(null);
  const evidenceCount = React.useRef(0);
  React.useEffect(() => setEvidence(null), [item?.question.questionId]);
  const canPredict = !reviewOnly && !!item && !state.recorded.has(item.question.questionId) && !state.answers.has(item.question.questionId);
  const training = useRcTraining({ actorId: user?.id, sessionId, passageId: item?.passage.passageId, questionId: item?.question.questionId,
    enabled: studyAidsEnabled && !config.assignmentOrigin && ['manual', 'adaptive'].includes(config.source) && !loadingAnswers && !answerLoadError && sessionOwnerId === user?.id,
    review: reviewOnly });
  const trainingCommandRef = training.pendingRequest;
  const presentation = useRcPresentationTraining({ config, reviewOnly,
    enabled: !loadingAnswers && !answerLoadError && !!user?.id && sessionOwnerId === user.id,
    scope: `${user?.id ?? ''}:${sessionId ?? ''}`, passageId: item?.passage.passageId,
    questionId: item?.question.questionId, canPredict });
  const choicesHidden = presentation.choicesHidden;
  const playerExposure = useRcPlayerExposure(user?.id, sessionId, !!sessionId && sessionOwnerId === user?.id && !loadingAnswers && !answerLoadError);
  React.useEffect(() => {
    if (!reviewOnly || protectedReview || loadingAnswers || !sessionId || sessionOwnerId !== user?.id || pendingReviewRef.current) return;
    try {
      const raw = localStorage.getItem(reviewBackupKey(sessionOwnerId, sessionId));
      if (!raw) return;
      const attempt = JSON.parse(raw) as RcAttempt;
      const entry = state.items.find(value => value.question.questionId === attempt.questionId && value.passage.passageId === attempt.passageId);
      if (!entry || attempt.userId !== sessionOwnerId || attempt.sessionId !== sessionId
        || typeof attempt.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(attempt.id) || attempt.isFirstAttempt !== false
        || !entry.question.choices.some(choice => choice.letter === attempt.selected)
        || attempt.isCorrect !== (attempt.selected === entry.question.correctAnswer)
        || !Number.isFinite(attempt.timeMs) || attempt.timeMs < 0 || typeof attempt.flagged !== 'boolean'
        || !Array.isArray(attempt.eliminations) || attempt.eliminations.some(letter => !entry.question.choices.some(choice => choice.letter === letter))
        || new Set(attempt.eliminations).size !== attempt.eliminations.length || attempt.eliminations.includes(attempt.selected!)) {
        setSaveError('The saved second answer could not be verified. Keep this page open and contact Joshua.');
        return;
      }
      pendingReviewRef.current = { attempt, generation: answerWriteGenerationRef.current };
      setSaveError('A second answer is waiting for account confirmation. Retry it before continuing.');
    } catch {
      // Storage may be disabled. New writes still retain their exact command in memory.
    }
  }, [reviewOnly, protectedReview, loadingAnswers, sessionId, sessionOwnerId, user?.id, state.items]);
  React.useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pendingReviewRef.current) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  const type = React.useMemo(
    () => rcScreenTypeStyles(a11y.fontScale, a11y.extraLeading),
    [a11y.fontScale, a11y.extraLeading],
  );

  /* ---------------------------------------------------------- clocks */

  const [elapsed, setElapsed] = React.useState(0);
  const elapsedRef = React.useRef(0);
  elapsedRef.current = elapsed;
  const questionStart = React.useRef<number>(Date.now());

  React.useEffect(() => {
    if (state.paused || loadingAnswers || answerLoadError || !sessionId || !passages || reviewOnly) return;
    let lastTick = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const delta = Math.max(0, (now - lastTick) / 1000);
      lastTick = now;
      setElapsed((e) => {
        const next = e + delta;
        writeClockBackup(sessionId, next);
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.paused, loadingAnswers, answerLoadError, sessionId, passages, reviewOnly]);

  React.useEffect(() => {
    if (!sessionId || loadingAnswers || answerLoadError || reviewOnly || sessionStatus !== 'in_progress' || completedRef.current) return;
    const save = () => {
      if (completedRef.current) return;
      writeClockBackup(sessionId, elapsedRef.current);
      void saveSessionClock(sessionId, elapsedRef.current).catch((err) => {
        if (isHandoffError(err)) {
          setError('This practice test is active on another device. This device has stopped saving.');
          return;
        }
        failAccountSave('The section clock did not save.');
        console.error('[rc:clock] save failed', err);
      });
    };
    const heartbeat = window.setInterval(save, 5000);
    window.addEventListener('pagehide', save);
    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener('pagehide', save);
      if (!completedRef.current) save();
    };
  }, [sessionId, sessionStatus, loadingAnswers, answerLoadError, reviewOnly, failAccountSave]);

  // Async continuations belong to the drill that rendered their callback.
  // Sampling the current generation inside an old closure would adopt a new
  // drill after navigation and let its delayed save mutate that drill.
  const answerWriteGeneration = answerWriteGenerationRef.current;
  const retryAccountSave = async () => {
    if (answerWriteGenerationRef.current !== answerWriteGeneration) return;
    if (!sessionId || sessionStatus !== 'in_progress' || retryingSave) return;
    setRetryingSave(true);
    try {
      writeClockBackup(sessionId, elapsedRef.current);
      const pendingAnswers = sessionOwnerId ? readRcAnswerBackups(sessionOwnerId, sessionId)
        .filter((answer) => answer.saveRequested && !state.recorded.has(answer.questionId)) : [];
      const saveDraftsFrom = async (start: number): Promise<boolean> => {
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        for (let index = start; index < pendingAnswers.length; index++) {
          const answer = pendingAnswers[index];
          const target = state.items.find((entry) => entry.question.questionId === answer.questionId);
          if (!target || !await writeAttempt(target, answer.selected)) {
            if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
            pendingSaveRef.current = () => saveDraftsFrom(index);
            return false;
          }
        }
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        return true;
      };
      const pending = pendingSaveRef.current ?? (pendingAnswers.length ? () => saveDraftsFrom(0) : null);
      // An answer retry alone does not acknowledge the stopped section clock.
      // If completion reached the account before its response was lost, the
      // completion retry is idempotent and there is no active clock to update.
      const latest = completionPendingRef.current ? await getSession(sessionId) : null;
      if (answerWriteGenerationRef.current !== answerWriteGeneration) return;
      if (latest?.status !== 'completed' || latest.userId !== sessionOwnerId) {
        await saveSessionClock(sessionId, elapsedRef.current, state.currentIndex);
      }
      if (answerWriteGenerationRef.current !== answerWriteGeneration) return;
      if (pending) {
        if (!await pending()) return;
      }
      if (answerWriteGenerationRef.current !== answerWriteGeneration) return;
      pendingSaveRef.current = null;
      setSaveError(null);
      dispatch({ type: 'setPaused', paused: false });
    } catch (err) {
      if (answerWriteGenerationRef.current !== answerWriteGeneration) return;
      if (isHandoffError(err)) {
        setError('This practice test is active on another device. This device has stopped saving.');
      } else {
        console.error('[rc:save:retry] account save failed', err);
      }
    } finally {
      if (answerWriteGenerationRef.current === answerWriteGeneration) setRetryingSave(false);
    }
  };

  React.useEffect(() => {
    questionStart.current = Date.now();
  }, [state.currentIndex]);

  const budget = totalBudgetSeconds(config, passages?.length ?? 0);
  const clockSeconds = budget == null ? Math.floor(elapsed) : budget - Math.floor(elapsed);
  const overBudget = budget != null && clockSeconds < 0;

  /* --------------------------------------------------------- writing */

  const writeAttempt = React.useCallback(
    async (target: RcSessionItem, selected: RcLetter | null): Promise<boolean> => {
      if (!sessionId || answerWriteGenerationRef.current !== answerWriteGeneration) return false;
      // A question already written once in this session is not written again.
      // Resume used to lose the reveal state, which left Confirm enabled on a
      // question that was already answered and inserted a second attempt row
      // for it. The reveal state is restored now; this is the belt.
      if (state.recorded.has(target.question.questionId)) return true;
      const questionId = target.question.questionId;
      if (sessionOwnerId && !requestRcAnswerBackupSave(sessionOwnerId, sessionId, [questionId])) {
        pendingSaveRef.current = () => writeAttempt(target, selected);
        failAccountSave('The answer save could not be backed up on this device. Keep this page open and retry.');
        return false;
      }
      const attemptId = attemptIdsRef.current.get(questionId) ?? crypto.randomUUID();
      attemptIdsRef.current.set(questionId, attemptId);
      // Closing a set persists unanswered scoring rows too. Only the visible
      // question owns this timer; other filler rows have no measured dwell.
      const currentTimeMs = state.items[state.currentIndex]?.question.questionId === questionId
        ? Math.max(0, Date.now() - questionStart.current)
        : 0;
      const timeMs = currentTimeMs + (!config.timedSectionSittingId && !config.practiceTestRunId
        ? draftTimeMsRef.current.get(questionId) ?? 0 : 0);
      try {
        await recordAttempt({
          id: attemptId,
          sessionId,
          questionId,
          passageId: target.passage.passageId,
          selected,
          isCorrect: selected ? selected === target.question.correctAnswer : null,
          timeMs,
          flagged: state.flagged.has(target.question.questionId),
          eliminations: state.eliminations.get(target.question.questionId) ?? [],
          isFirstAttempt: true,
        });
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        dispatch({ type: 'markRecorded', questionIds: [questionId] });
        if (selected && sessionOwnerId && isSmartPassage(config)) {
          scoreSmartAnswer(sessionOwnerId, 'RC', 'rc:' + sessionId + ':' + questionId, selected === target.question.correctAnswer);
        }
        flagPersistence.acknowledgeRecordedFlag(questionId, state.flagged.has(questionId));
        if (sessionOwnerId) clearRcAnswerBackup(sessionOwnerId, sessionId, questionId, attemptId);
        if (attemptIdsRef.current.get(questionId) === attemptId) attemptIdsRef.current.delete(questionId);
        return true;
      } catch (err) {
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        if (isHandoffError(err)) {
          setError('This practice test is active on another device. This device has stopped saving.');
          return false;
        }
        /*
         * A failed write used to return quietly and the caller carried on:
         * Confirm revealed, the passage moved into review, and submit walked to
         * the results screen — all of it telling the student work was recorded
         * when none of it was. Losing their place is still the wrong cure, so
         * the drill stays where it is and says what happened instead.
         */
        if (selected && sessionOwnerId) {
          const newerAnswer = readRcAnswerBackups(sessionOwnerId, sessionId)
            .find((answer) => answer.questionId === questionId && answer.attemptId !== attemptId);
          const backedUp = !!newerAnswer || writeRcAnswerBackup(sessionOwnerId, sessionId, {
            questionId,
            selected,
            attemptId,
            currentIndex: state.currentIndex,
            elapsed: elapsedRef.current,
            saveRequested: true,
          });
          if (!backedUp) {
            pendingSaveRef.current = () => writeAttempt(target, selected);
            failAccountSave('The answer did not reach your account, and a device backup is unavailable. Keep this page open and retry.');
            return false;
          }
        }
        pendingSaveRef.current = () => writeAttempt(target, selected);
        failAccountSave('That answer did not save.');
        return false;
      }
    },
    [answerWriteGeneration, sessionId, sessionOwnerId, config, state.flagged, state.eliminations, state.recorded, state.currentIndex, state.items, failAccountSave, flagPersistence],
  );

  const recordPassage = React.useCallback(
    async (passageId: number) => {
      if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
      const items = itemsForPassage(state, passageId).filter(
        (i) => !state.recorded.has(i.question.questionId),
      );
      if (sessionId && sessionOwnerId && !requestRcAnswerBackupSave(sessionOwnerId, sessionId, items.map((entry) => entry.question.questionId))) {
        pendingSaveRef.current = () => recordPassage(passageId);
        failAccountSave('The passage save could not be backed up on this device. Keep this page open and retry.');
        return false;
      }
      const saveFrom = async (start: number): Promise<boolean> => {
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        for (let index = start; index < items.length; index++) {
          const target = items[index];
          if (!await writeAttempt(target, state.answers.get(target.question.questionId) ?? null)) {
            if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
            pendingSaveRef.current = () => saveFrom(index);
            return false;
          }
        }
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        dispatch({ type: 'reviewPassage', passageId });
        return true;
      };
      return saveFrom(0);
    },
    [answerWriteGeneration, sessionId, sessionOwnerId, state, writeAttempt, failAccountSave],
  );

  /* ------------------------------------------------------ navigation */

  const goTo = React.useCallback(
    async (index: number) => {
      if (answerWriteGenerationRef.current !== answerWriteGeneration) return;
      if (trainingCommandRef.current || state.paused || loadingAnswers || answerLoadError || navigationInFlightRef.current || reviewWriteBusyRef.current || pendingReviewRef.current || !state.items[index]) return;
      navigationInFlightRef.current = true;
      setSavingNavigation(true);
      const leaving = getCurrentItem(state);
      let answerSaved = !leaving || config.reveal !== 'end_of_set'
        || state.recorded.has(leaving.question.questionId) || !state.answers.has(leaving.question.questionId);
      const move = async (): Promise<boolean> => {
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        if (!answerSaved && leaving) {
          if (!await writeAttempt(leaving, state.answers.get(leaving.question.questionId) ?? null)) {
            if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
            pendingSaveRef.current = move;
            return false;
          }
          if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
          answerSaved = true;
        }
        try {
          if (!reviewOnly) {
            if (!sessionId) throw new Error('This section is not available to save.');
            await saveSessionClock(sessionId, elapsedRef.current, index);
          }
          if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
          if (leaving && index !== state.currentIndex && !reviewOnly
            && !config.timedSectionSittingId && !config.practiceTestRunId && !state.recorded.has(leaving.question.questionId)) {
            const questionId = leaving.question.questionId;
            draftTimeMsRef.current.set(questionId, (draftTimeMsRef.current.get(questionId) ?? 0)
              + Math.max(0, Date.now() - questionStart.current));
          }
          dispatch({ type: 'goto', index });
          return true;
        } catch (err) {
          if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
          if (isHandoffError(err)) {
            setError('This practice test is active on another device. This device has stopped saving.');
          } else {
            pendingSaveRef.current = move;
            failAccountSave('Your question position did not save.');
          }
          return false;
        }
      };
      try {
        await move();
      } finally {
        if (answerWriteGenerationRef.current === answerWriteGeneration) {
          navigationInFlightRef.current = false;
          setSavingNavigation(false);
        }
      }
    },
    [trainingCommandRef, answerWriteGeneration, state, config, writeAttempt, loadingAnswers, answerLoadError, reviewOnly, sessionId, failAccountSave],
  );

  const handleSubmit = React.useCallback(async () => {
    if (answerWriteGenerationRef.current !== answerWriteGeneration) return;
    if (trainingCommandRef.current || navigationInFlightRef.current || submitting) return;
    if (config.guidedDrill && state.answers.size === 0) {
      toast.error('Answer at least one question before you finish this drill.');
      return;
    }
    navigationInFlightRef.current = true;
    setSubmitting(true);
    const targets = state.items.filter((target) => !state.recorded.has(target.question.questionId));
    if (sessionId && sessionOwnerId && !requestRcAnswerBackupSave(sessionOwnerId, sessionId, targets.map((target) => target.question.questionId))) {
      pendingSaveRef.current = async () => { await handleSubmit(); return completedRef.current; };
      failAccountSave('The drill save could not be backed up on this device. Keep this page open and retry.');
      setSubmitting(false);
      navigationInFlightRef.current = false;
      return;
    }
    const finish = async (): Promise<boolean> => {
      if (!sessionId || answerWriteGenerationRef.current !== answerWriteGeneration) return false;
      completionPendingRef.current = true;
      try {
        const latest = await getSession(sessionId);
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        if (latest?.status !== 'completed') await saveSessionClock(sessionId, elapsedRef.current);
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        await completeSession(sessionId);
      } catch (err) {
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        if (isHandoffError(err)) {
          setError('This practice test is active on another device. This device has stopped saving.');
          return false;
        }
        pendingSaveRef.current = finish;
        failAccountSave('The drill did not finish saving.');
        return false;
      }
      if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
      if (sessionOwnerId && config.guidedDrill) {
        // The answers are safe by now, so this never holds the student here.
        // The results page finishes it if it did not arrive.
        await completeRcGuidedAssignment(sessionOwnerId, { status: 'completed', userId: sessionOwnerId, config })
          .catch((err) => console.error('[rc:guided-assignment] completion did not save', err));
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
      }
      completedRef.current = true;
      completionPendingRef.current = false;
      dispatch({ type: 'submit' });
      // A leg of a practice test goes straight back to the invigilator. The
      // session is already completed in the database by this point, so the
      // sitting can score it; showing the results screen first would reveal a
      // section score with sections still to sit. RC is frequently section 1
      // or 2, so this is the common case, not an edge one.
      navigate(completedRcDestination(sessionId, returnTo, config.practiceTestRunId));
      return true;
    };
    const saveFrom = async (start: number): Promise<boolean> => {
      if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
      for (let index = start; index < targets.length; index++) {
        const target = targets[index];
        if (!await writeAttempt(target, state.answers.get(target.question.questionId) ?? null)) {
          if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
          pendingSaveRef.current = () => saveFrom(index);
          return false;
        }
      }
      return finish();
    };
    try {
      await saveFrom(0);
    } finally {
      if (answerWriteGenerationRef.current === answerWriteGeneration) {
        setSubmitting(false);
        navigationInFlightRef.current = false;
      }
    }
  }, [trainingCommandRef, answerWriteGeneration, state, writeAttempt, sessionId, sessionOwnerId, navigate, returnTo, config, failAccountSave, submitting]);

  const handleSaveExit = React.useCallback(async () => {
    if (trainingCommandRef.current) return;
    if (answerWriteGenerationRef.current !== answerWriteGeneration) return;
    if (reviewOnly) {
      if (pendingReviewRef.current || reviewWriteBusyRef.current) return;
      navigate(exitPath);
      return;
    }
    if (!sessionId || state.paused || navigationInFlightRef.current) return;
    navigationInFlightRef.current = true;
    setModal(null);
    const protectedSession = !!config.timedSectionSittingId || !!config.practiceTestRunId;
    const drafts = state.items.flatMap((entry) => {
      const questionId = entry.question.questionId;
      const selected = state.answers.get(questionId);
      if (!selected || state.recorded.has(questionId) || isRevealed(state, config.reveal, entry)) return [];
      const attemptId = attemptIdsRef.current.get(questionId) ?? crypto.randomUUID();
      attemptIdsRef.current.set(questionId, attemptId);
      const timeMs = (draftTimeMsRef.current.get(questionId) ?? 0)
        + (state.items[state.currentIndex]?.question.questionId === questionId ? Math.max(0, Date.now() - questionStart.current) : 0);
      return [{ questionId, selected, attemptId, timeMs, flagged: state.flagged.has(questionId), eliminations: state.eliminations.get(questionId) ?? [] }];
    });
    const saveAndExit = async (): Promise<boolean> => {
      if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
      try {
        if (protectedSession) {
          const current = getCurrentItem(state);
          if (current && state.answers.has(current.question.questionId)
            && !state.recorded.has(current.question.questionId)) {
            if (!await writeAttempt(current, state.answers.get(current.question.questionId) ?? null)) return false;
          }
        }
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        if (protectedSession) {
          await saveSessionClock(sessionId, elapsedRef.current, state.currentIndex);
        } else {
          if (!sessionOwnerId) throw new Error('The drill owner could not be verified.');
          await saveSessionClock(sessionId, elapsedRef.current, state.currentIndex, { actorId: sessionOwnerId, answers: drafts });
        }
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        if (!protectedSession && sessionOwnerId) {
          for (const draft of drafts) clearRcAnswerBackup(sessionOwnerId, sessionId, draft.questionId, draft.attemptId);
        }
        navigate(exitPath);
        return true;
      } catch (err) {
        if (answerWriteGenerationRef.current !== answerWriteGeneration) return false;
        if (isHandoffError(err)) {
          setError('This practice test is active on another device. This device has stopped saving.');
        } else {
          pendingSaveRef.current = saveAndExit;
          failAccountSave('Your work did not finish saving. Keep this page open and retry.');
          console.error('[rc:exit] account save failed', err);
        }
        return false;
      }
    };
    try {
      await saveAndExit();
    } finally {
      if (answerWriteGenerationRef.current === answerWriteGeneration) navigationInFlightRef.current = false;
    }
  }, [trainingCommandRef, answerWriteGeneration, reviewOnly, navigate, exitPath, sessionId, sessionOwnerId, config, state, writeAttempt, failAccountSave]);

  const toggleFlag = React.useCallback(
    (questionId: number) => {
      if (protectedReview || state.paused || navigationInFlightRef.current || submitting) return;
      dispatch({ type: 'toggleFlag', questionId });
      flagPersistence.setFlag(questionId, !state.flagged.has(questionId));
    },
    [flagPersistence, state.flagged, state.paused, submitting, protectedReview],
  );

  /* ------------------------------------------------- selection, guarded */

  /**
   * Is this question still waiting on a blind re-attempt?
   *
   * Review of work the student did not just answer starts with a fresh attempt,
   * and until they make it, nothing on screen may state the verdict — not the
   * question pane, and not the pager.
   *
   * This and everything below it sit ABOVE the loading and error returns. They
   * have to: the keyboard effect is a hook, the early returns are conditional,
   * and a hook declared past a conditional return changes the hook count
   * between renders.
   */
  const awaitingReattempt = React.useCallback(
    (id: number) =>
      reviewOnly && !protectedReview &&
      state.recorded.has(id) &&
      !reattemptPicks.has(id) &&
      !skippedReattempt.has(id),
    [reviewOnly, protectedReview, state.recorded, reattemptPicks, skippedReattempt],
  );

  const reviewResultsVisible = !reviewOnly || protectedReview || canRevealRcResults({ status: sessionStatus as 'completed', config });
  const revealed = item ? reviewResultsVisible && isRevealed(state, config.reveal, item) : false;
  const reattemptMode = item ? awaitingReattempt(item.question.questionId) : false;

  const saveReviewAnswer = React.useCallback(async () => {
    const pending = pendingReviewRef.current;
    if (!pending || reviewWriteBusyRef.current || pending.generation !== answerWriteGenerationRef.current
      || pending.attempt.userId !== user?.id || pending.attempt.sessionId !== sessionId) return;
    reviewWriteBusyRef.current = true;
    setReviewSaving(true);
    setSaveError(null);
    try {
      await recordAttempt(pending.attempt);
      if (pending.generation !== answerWriteGenerationRef.current || pendingReviewRef.current !== pending) return;
      setReattemptPicks(previous => new Map(previous).set(pending.attempt.questionId, pending.attempt.selected!));
      setPriorReviewAttempts(previous => new Map(previous).set(pending.attempt.questionId, [...(previous.get(pending.attempt.questionId) ?? []), pending.attempt]));
      try { localStorage.removeItem(reviewBackupKey(pending.attempt.userId!, pending.attempt.sessionId)); } catch { /* The acknowledged account answer is authoritative. */ }
      pendingReviewRef.current = null;
    } catch {
      if (pending.generation === answerWriteGenerationRef.current && pendingReviewRef.current === pending) {
        setSaveError('That second answer did not save. Retry it before continuing.');
      }
    } finally {
      if (pending.generation === answerWriteGenerationRef.current) {
        reviewWriteBusyRef.current = false;
        setReviewSaving(false);
      }
    }
  }, [sessionId, user?.id]);

  /**
   * The ONE way a choice gets picked.
   *
   * The pane and the keyboard used to take different routes: the pane's handler
   * carried the re-attempt and revealed guards, and the keyboard dispatched
   * straight into the reducer with neither. So a keypress during blind review
   * silently overwrote the student's recorded first answer — invisibly, because
   * the row highlight reads `reattemptPick` in that state, not `selected` — and
   * the verdict then reported a first pick they never made.
   */
  const selectLetter = React.useCallback(
    (letter: RcLetter) => {
      if (choicesHidden || protectedReview || !item || state.paused || navigationInFlightRef.current || submitting || reviewWriteBusyRef.current || pendingReviewRef.current) return;
      const id = item.question.questionId;
      if (!item.question.choices.some((c) => c.letter === letter)) return;

      if (awaitingReattempt(id)) {
        if (!sessionId || !sessionOwnerId || sessionOwnerId !== user?.id) return;
        pendingReviewRef.current = { generation: answerWriteGenerationRef.current, attempt: {
          id: crypto.randomUUID(),
          userId: sessionOwnerId,
          sessionId,
          questionId: id,
          passageId: item.passage.passageId,
          selected: letter,
          isCorrect: letter === item.question.correctAnswer,
          timeMs: Math.max(0, Date.now() - questionStart.current),
          flagged: state.flagged.has(id),
          // What they cross out on THIS visit. The first attempt's cross-outs
          // live in `firstAttemptEliminations` and are never written here.
          eliminations: (state.eliminations.get(id) ?? []).filter(value => value !== letter),
          isFirstAttempt: false,
        } };
        try { localStorage.setItem(reviewBackupKey(sessionOwnerId, sessionId), JSON.stringify(pendingReviewRef.current.attempt)); } catch { /* Keep the mounted command and warn before leaving. */ }
        void saveReviewAnswer();
        return;
      }

      if (reviewOnly || revealed) return;
      if (sessionId && sessionOwnerId && !reviewOnly) {
        const attemptId = crypto.randomUUID();
        attemptIdsRef.current.set(id, attemptId);
        const backedUp = writeRcAnswerBackup(sessionOwnerId, sessionId, {
          questionId: id,
          selected: letter,
          attemptId,
          currentIndex: state.currentIndex,
          elapsed: elapsedRef.current,
          saveRequested: false,
        });
        if (!backedUp) {
          pendingSaveRef.current = () => writeAttempt(item, letter);
          failAccountSave('A device backup could not be saved. Keep this page open and save your answer to your account.');
        }
      }
      if (studyAidsEnabled && !reviewOnly && !state.recorded.has(id)) changedCrossOuts.current.add(id);
      dispatch({ type: 'select', questionId: id, letter });
    },
    [choicesHidden, item, awaitingReattempt, revealed, sessionId, sessionOwnerId, user?.id, saveReviewAnswer, reviewOnly, protectedReview, studyAidsEnabled, state.currentIndex, state.flagged, state.eliminations, state.recorded, state.paused, submitting, writeAttempt, failAccountSave],
  );

  /* -------------------------------------------------------- keyboard */

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!item) return;
      // A paused drill is paused for the keyboard too. The scrim stops the
      // pointer and used to stop nothing else.
      if (state.paused) return;
      if (modal || helpOpen) return;
      // Copying a phrase is Ctrl+C, not an answer of C.
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      if (target?.isContentEditable) return;
      // Radix renders dialogs, sheets and popovers into a portal outside this
      // tree, so `modal` alone does not know they are open. Typing a letter
      // with focus inside one must not answer the question underneath it.
      if (target?.closest?.('[role="dialog"], [role="menu"], [role="listbox"]')) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(state.currentIndex - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goTo(state.currentIndex + 1);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFlag(item.question.questionId);
      } else if (/^[a-eA-E]$/.test(e.key)) {
        e.preventDefault();
        selectLetter(e.key.toUpperCase() as RcLetter);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, modal, helpOpen, state.paused, state.currentIndex, toggleFlag, goTo, selectLetter]);

  /* ----------------------------------------------------------- render */

  if (error) {
    return (
      <QuestionScreen subject="rc" top={WAITING_BAR}>
        <div className="q-wait">
          <p>{error}</p>
          <button type="button" className="q-pill" data-main="true" onClick={() => navigate(error.includes('another device') ? '/testing' : exitPath)}>
            {error.includes('another device') ? 'Practice Exams' : exitPath.startsWith('/guided') ? 'Back to your drill' : 'Go to Reading Comprehension'}
          </button>
        </div>
      </QuestionScreen>
    );
  }

  if (answerLoadError) {
    return (
      <QuestionScreen subject="rc" top={WAITING_BAR}>
        <div className="q-wait">
          <p role="alert">Your saved answers could not be loaded. The clock and questions are paused.</p>
          <button type="button" className="q-pill" data-main="true" onClick={retryAnswerLoad}>Retry loading answers</button>
        </div>
      </QuestionScreen>
    );
  }

  if (!passages || !item || loadingAnswers) {
    return <AppLoading label={passages ? 'Loading your saved answers…' : 'Loading the passage…'} />;
  }

  // `revealed`, `reattemptMode` and `awaitingReattempt` are declared above the
  // early returns, with the guarded selector that shares them.
  const questionId = item.question.questionId;
  const selected = state.answers.get(questionId) ?? null;

  const passageDone = passageComplete(state, item.passage.passageId);
  const passageReviewed = state.reviewedPassages.has(item.passage.passageId);

  /**
   * A pager entry's verdict as a value. Derived once so the colour classes and
   * the glyph/aria status below can never disagree about what a pill means.
   */
  const pillStatus = (entry: RcPagerEntry): 'correct' | 'incorrect' | 'answered' | 'unanswered' => {
    if (entry.kind !== 'question' || entry.questionId == null) return 'unanswered';
    // A pill that reads "correct" beside a question the student is being asked
    // to answer again blind has already answered it for them.
    if (awaitingReattempt(entry.questionId)) return state.answers.has(entry.questionId) ? 'answered' : 'unanswered';
    const target = state.items.find((i) => i.question.questionId === entry.questionId);
    // The pill states the same verdict the review layer does, which reads the
    // latest pick (`secondPick ?? firstPick`). Reading `answers` alone put a
    // green check beside a question whose banner said "Not quite" — the pill
    // was scoring the first attempt while the banner scored the re-attempt.
    const pick = reattemptPicks.get(entry.questionId) ?? state.answers.get(entry.questionId);
    const showResult = target ? reviewResultsVisible && isRevealed(state, config.reveal, target) : false;
    if (showResult && pick && target) {
      return pick === target.question.correctAnswer ? 'correct' : 'incorrect';
    }
    return pick ? 'answered' : 'unanswered';
  };

  /** Label and handler for the footer's primary pill, per reveal mode. */
  const primary = (() => {
    if (reviewOnly) return null;
    if (config.reveal === 'per_question') {
      return {
        label: 'Confirm',
        checks: `${sessionId}:question:${questionId}`,
        disabled: !selected || revealed,
        onClick: async () => {
          // Reveal is the reward for a recorded answer, so it waits for one.
          if (await writeAttempt(item, selected)) {
            dispatch({ type: 'reveal', questionId });
          } else {
            if (answerWriteGenerationRef.current !== answerWriteGeneration) return;
            pendingSaveRef.current = async () => {
              if (!await writeAttempt(item, selected)) return false;
              dispatch({ type: 'reveal', questionId });
              return true;
            };
          }
        },
      };
    }
    if (config.reveal === 'per_passage') {
      if (!passageReviewed) {
        return {
          label: 'Check passage',
          checks: `${sessionId}:passage:${item.passage.passageId}`,
          disabled: !passageDone,
          title: passageDone ? undefined : 'Answer every question on this passage first',
          onClick: () => recordPassage(item.passage.passageId),
        };
      }
      const nextPassageItem = state.items.findIndex(
        (i) => i.passageIndex === item.passageIndex + 1,
      );
      return nextPassageItem === -1
        ? { label: 'Finish drill', disabled: false, onClick: handleSubmit }
        : {
            label: 'Next passage',
            disabled: false,
            onClick: () => goTo(nextPassageItem),
          };
    }
    return { label: 'Submit', disabled: false, onClick: () => setModal('submit') };
  })();
  const isChecking = !!primary?.checks && checking === primary.checks;
  const runPrimary = async () => {
    if (!primary) return;
    const { checks } = primary;
    if (!checks) { await primary.onClick(); return; }
    setChecking(checks);
    try { await primary.onClick(); } finally { setChecking((current) => (current === checks ? null : current)); }
  };

  // The passage, not the question's number on the real test: a "Q7" up here beside a question numbered 1 reads as a mistake.
  const crumbs = [
    { label: guidedHome?.title ?? 'Reading Comprehension', onClick: () => navigate(exitPath) },
    {
      label: `PrepTest ${item.passage.preptest} · Section ${item.passage.section} · Passage ${item.passage.setNumber}`,
      short: `PT${item.passage.preptest} · Section ${item.passage.section} · Passage ${item.passage.setNumber}`,
    },
  ];

  const shownEvidence = revealed && !reattemptMode && evidence?.questionId === questionId ? evidence : null;

  // Only results that are already out: before that, naming a miss would answer it.
  const missed = reviewOnly ? state.items.flatMap((entry, index) => {
    const id = entry.question.questionId;
    return reviewResultsVisible && isRevealed(state, config.reveal, entry) && !awaitingReattempt(id)
      && (reattemptPicks.get(id) ?? state.answers.get(id) ?? null) !== entry.question.correctAnswer ? [index] : [];
  }) : [];
  const nextMissed = missed.find((index) => index > state.currentIndex) ?? missed.find((index) => index < state.currentIndex);

  const reviewBusy = reviewSaving || !!pendingReviewRef.current;
  const savedReviews = reviewOnly && !protectedReview ? priorReviewAttempts.get(questionId) ?? [] : [];
  const reviewHistory = savedReviews.length > 0 && (
    <div className="q-history">
      {/* While the student answers again, what they picked before stays out of sight. */}
      {!awaitingReattempt(questionId) && <>
        <h3>Saved review answers</h3>
        <ul>{savedReviews.map((attempt, index) => <li key={attempt.id ?? index}>Review {index + 1}: {attempt.selected}{attempt.createdAt ? ` · ${attempt.createdAt.slice(0, 10)}` : ''}</li>)}</ul>
      </>}
      <button type="button" className="q-pill" disabled={reviewBusy} onClick={() => {
        if (reviewWriteBusyRef.current || pendingReviewRef.current) return;
        if (awaitingReattempt(questionId)) setReattemptPicks(previous => new Map(previous).set(questionId, savedReviews.at(-1)!.selected!));
        else {
          setReattemptPicks(previous => { const next = new Map(previous); next.delete(questionId); return next; });
          setSkippedReattempt(previous => { const next = new Set(previous); next.delete(questionId); return next; });
        }
      }}>{awaitingReattempt(questionId) ? 'Use latest saved review answer' : 'Answer again blind'}</button>
    </div>
  );

  const hasCrossOuts = (state.eliminations.get(questionId)?.length ?? 0) > 0;
  const clearCrossOuts = () => {
    if (navigationInFlightRef.current || submitting || state.paused) return;
    changedCrossOuts.current.add(questionId);
    for (const letter of state.eliminations.get(questionId) ?? []) dispatch({ type: 'toggleElimination', questionId, letter });
  };
  const bookmarkList = {
    bookmarks: listBookmarks(studyTools.state, 'rc').map((b) => ({
      key: studyQuestionKey(b),
      label: b.label,
      href: bookmarkHref(b, () => ''),
      isCurrent: b.id === String(questionId),
    })),
    onRemoveBookmark: (key: string) => {
      const b = studyTools.state.bookmarks[key];
      if (b) studyTools.update((s) => removeBookmark(s, b));
    },
    deviceSaved: studyTools.deviceSaved,
    notice: studyTools.notice,
  };

  const marksStatus = highlights.statusForPassage(item.passage.passageId);
  const marksUnsaved = marksStatus === 'error' || marksStatus === 'recovered';
  const flagStatus = flagPersistence.statusForQuestion(questionId);
  // A flag waits on the device until its answer is recorded. Only after that is an unsaved one a failure.
  const flagUnsaved = (flagStatus === 'error' || flagStatus === 'recovered') && state.recorded.has(questionId);

  return (
    <>
      <QuestionScreen
        subject="rc"
        isPaused={state.paused}
        onResume={saveError ? () => { void retryAccountSave(); } : () => dispatch({ type: 'setPaused', paused: false })}
        pauseNoun="Drill"
        top={
          <QuestionTopBar
            crumbs={crumbs}
            mode={highlightMode}
            setMode={(mode) => setHighlightMode(mode as RcHighlightMode)}
            search={findQuery}
            setSearch={setFindQuery}
            matches={find.matches}
            fontScale={a11y.fontScale}
            setFontScale={(n) => a11y.update({ fontSize: Math.round(n * 100) })}
            directions={RC_DIRECTIONS}
            passageOnly={{ on: passageOnly, onToggle: () => setPassageOnly((v) => !v) }}
            display={{
              label: 'Text and display',
              content: (
                <RcDisplayMenu
                  size={{ value: a11y.settings.fontSize, options: TEXT_SIZES, onChange: (fontSize) => a11y.update({ fontSize }) }}
                  spacing={{ value: a11y.settings.lineHeight, options: RC_LINE_HEIGHTS, onChange: (lineHeight) => a11y.update({ lineHeight }) }}
                  scheme={a11y.settings.scheme}
                  onScheme={(scheme) => a11y.update({ scheme })}
                  paragraphFocus={a11y.settings.paragraphFocus}
                  onParagraphFocus={(paragraphFocus) => a11y.update({ paragraphFocus })}
                />
              ),
            }}
            toolsDisabled={state.paused}
            /* No clock in review. A stopwatch running while you read your own
               explanations counts nothing and reads as pressure. */
            clock={reviewOnly ? undefined : {
              kind: budget != null ? 'remaining' : 'elapsed',
              value: `${overBudget ? '+' : ''}${formatClock(Math.abs(clockSeconds))}`,
              over: overBudget,
              left: budget ? Math.min(1, Math.max(0, clockSeconds / budget)) : undefined,
            }}
            /* Review has no clock and nothing to pause: the work is already
               done. Pausing a review only puts a scrim over your own answers. */
            pause={reviewOnly ? undefined : {
              paused: state.paused,
              label: state.paused ? 'Resume Drill' : 'Pause Drill',
              onToggle: () => dispatch({ type: 'setPaused', paused: !state.paused }),
            }}
            finish={reviewOnly ? undefined : { label: 'Complete Drill', onClick: () => setModal('submit') }}
            onOpenHelp={() => setHelpOpen(true)}
            extraTools={studyAidsEnabled && (
              <StudyAidsControls
                menu={false}
                bookmarked={isStudyBookmarked(studyTools.state, { family: 'rc', id: String(questionId) })}
                onToggleBookmark={() =>
                  studyTools.update((s) =>
                    toggleBookmark(s, {
                      family: 'rc',
                      id: String(questionId),
                      passageId: item.passage.passageId,
                      label: `PT${item.passage.preptest} · S${item.passage.section} · P${item.passage.setNumber} · Q${item.question.position}`,
                    }),
                  )
                }
                {...bookmarkList}
                hasMarks={hasCrossOuts}
              />
            )}
            more={[
              ...(studyAidsEnabled && !reviewOnly && !state.recorded.has(questionId) ? [{
                label: 'Clear cross-outs on this question', disabled: !hasCrossOuts || state.paused || submitting, onSelect: clearCrossOuts,
              }] : []),
              ...(studyAidsEnabled ? [{ label: 'Bookmarks', disabled: state.paused || submitting, onSelect: () => setModal('bookmarks') }] : []),
              { label: 'Question details', disabled: state.paused || submitting, onSelect: () => setModal('details') },
            ]}
          />
        }
        foot={
          <QuestionFoot
            end={{ label: reviewOnly ? 'Exit review' : 'Save and exit', onClick: () => { void handleSaveExit(); }, disabled: state.paused || submitting }}
            pager={
              <RcPager
                entries={pagerEntries(state)}
                currentIndex={state.currentIndex}
                pillStatus={pillStatus}
                isFlagged={(entry) =>
                  entry.kind === 'question' && entry.questionId != null
                    ? state.flagged.has(entry.questionId)
                    : false
                }
                onNavigate={goTo}
                onPrev={() => goTo(Math.max(0, state.currentIndex - 1))}
                onNext={() => goTo(Math.min(state.items.length - 1, state.currentIndex + 1))}
                canPrev={state.currentIndex > 0}
                canNext={state.currentIndex < state.items.length - 1}
              />
            }
            progress={!reviewOnly && isSmartPassage(config) ? <SmartDrillProgress key={sessionId} area="RC" /> : undefined}
            // Black only when it can be pressed, so the bar shows when a passage is ready to check.
            actions={primary ? [{
              label: isChecking ? 'Checking…' : primary.label,
              title: primary.title,
              main: !primary.disabled,
              disabled: primary.disabled || isChecking || state.paused || submitting,
              onClick: () => { void runPrimary(); },
            }] : nextMissed != null ? [{
              label: 'Next missed', ariaLabel: `Next missed question, question ${nextMissed + 1}`, disabled: reviewBusy, onClick: () => { void goTo(nextMissed); },
            }] : []}
          />
        }
      >
        {/* Routine saves are announced, not shown: a line that comes and goes would move the question under the student. */}
        <div className="sr-only">
          {!highlights.loadError && !highlights.loaded && <span role="status">Loading passage marks…</span>}
          {(marksStatus === 'saving' || marksStatus === 'saved') && <span role="status">Passage marks: {marksStatus === 'saving' ? 'Saving…' : 'Saved'}</span>}
          {flagStatus !== 'idle' && !flagUnsaved && <span role="status">Flag: {flagStatus === 'saved' ? 'Saved' : flagStatus === 'saving' ? 'Saving…' : 'Pending until this answer is recorded'}</span>}
        </div>
        {protectedReview && <p role="status" className="q-notice">This protected section keeps its saved answers and flags unchanged. Personal highlights and reading preferences are separate from the original attempt. Return to Practice to start separate practice.</p>}
        {highlights.loadError && <div role="alert" className="q-notice"><p>Passage marks could not be loaded. Editing is unavailable.</p><button type="button" className="q-pill" onClick={highlights.retryLoad}>Retry loading marks</button></div>}
        {marksUnsaved && <div role="alert" className="q-notice"><p>Passage marks: {marksStatus === 'recovered' ? 'Recovered, not saved' : 'Not saved'}</p><button type="button" className="q-pill" onClick={() => highlights.retrySave(item.passage.passageId)}>Retry saving marks</button></div>}
        {flagUnsaved && <div role="alert" className="q-notice"><p>Flag: Not saved</p><button type="button" className="q-pill" onClick={() => flagPersistence.retry(questionId)}>Retry saving flag</button></div>}
        {flagPersistence.recoveryError && <p role="alert" className="q-notice">{flagPersistence.recoveryError}</p>}
        {playerExposure.error && <div role="alert" className="q-notice"><p>This passage didn't save as seen to your account.</p><button type="button" className="q-pill" onClick={playerExposure.retry}>Try again</button></div>}
        <RcLearningStatus training={training} />
        <RcExamPane
          passageFocusKey={shownEvidence ? `evidence:${shownEvidence.id}` : find.focusKey}
          asking={{ number: item.number, stem: item.question.prompt }}
          step={{ passageId: item.passage.passageId, questionId }}
          responsive
          schemeClassName={a11y.className}
          passageOnly={passageOnly}
          passage={
            <RcPassagePane
              evidence={shownEvidence}
              numbered={reviewOnly || revealed}
              onContentShown={playerExposure.onShown}
              sentenceLimit={presentation.lineByLine ? presentation.sentenceLimit : undefined}
              onSentenceCount={presentation.setSentenceCount}
              readingControls={presentation.lineByLine && <div className="q-reading" role="group" aria-label="One sentence at a time">
                <span role="status">Sentence {Math.min(presentation.sentenceLimit, presentation.sentenceCount || 1)} of {presentation.sentenceCount || '…'}</span>
                <button type="button" className="q-pill" disabled={state.paused || presentation.sentenceLimit >= presentation.sentenceCount} onClick={presentation.nextSentence}>Next sentence</button>
                {presentation.sentenceLimit < presentation.sentenceCount && <button type="button" className="q-pill q-quiet" disabled={state.paused} onClick={presentation.showPassage}>Show full passage</button>}
              </div>}
              paragraphFocus={a11y.settings.paragraphFocus}
              annotationsDisabled={!highlights.loaded}
              passage={item.passage}
              highlights={highlights.forPassage(item.passage.passageId)}
              color={highlights.color}
              onColorChange={highlights.setColor}
              onAddHighlight={(start, end, chosen, kind) =>
                highlights.add(item.passage.passageId, 'passage', start, end, chosen, kind)
              }
              onRemoveHighlight={(offset) =>
                highlights.removeAt(item.passage.passageId, 'passage', offset)
              }
              onRemoveRange={(start, end) =>
                highlights.removeRange(item.passage.passageId, 'passage', start, end)
              }
              highlightMode={highlightMode}
              findQuery={findQuery}
              findIndex={find.findIndex}
              onFindCount={find.onFindCount}
              scrollTop={
                scrollTops.get(`${item.passage.passageId}:${passageOnly}`) ??
                scrollTops.get(`${item.passage.passageId}:${!passageOnly}`) ??
                0
              }
              onScroll={(top) =>
                setScrollTops((prev) => new Map(prev).set(`${item.passage.passageId}:${passageOnly}`, top))
              }
              textStyle={type.passage}
              passageOnly={passageOnly}
            >
              {/* Review material, so it waits for feedback — and it stays shut
                  during a blind re-answer. A summary states the main point, and
                  the first question on most passages asks for exactly that. */}
              {revealed && !reattemptMode && !state.items.some(entry => entry.passage.passageId === item.passage.passageId && awaitingReattempt(entry.question.questionId)) && (
                <RcPassageSummary summaries={item.passage.summaries} />
              )}
            </RcPassagePane>
          }
          question={
            <RcEvidenceProvider passage={item.passage} onShow={(target) => {
              // One set of marks at a time, so the line asked for is the one that stands out.
              setFindQuery('');
              if (passageOnly) setPassageOnly(false);
              evidenceCount.current += 1;
              setEvidence({ id: evidenceCount.current, questionId, target });
            }}>
            <RcQuestionPane
              actorId={user?.id}
              choicesHidden={choicesHidden}
              trainingControls={presentation.choicesHidden
                ? <button type="button" className="q-pill" disabled={state.paused || savingNavigation || submitting || reviewSaving} onClick={presentation.showChoices}>Show answer choices</button>
                : <>{reviewOnly && revealed && !reattemptMode && <RcSavedNotes training={training} />}{reviewHistory}</>}
              annotationsDisabled={!highlights.loaded}
              item={item}
              selected={selected}
              eliminations={
                // In review the cross-outs on screen are the ones the student
                // made the first time round, restored from their attempt. In a
                // live drill they are the ones they are making now.
                (reviewOnly
                  ? firstAttemptEliminations.get(questionId)
                  : state.eliminations.get(questionId)) ?? []
              }
              revealed={revealed}
              reattemptMode={reattemptMode}
              reattemptPick={reattemptPicks.get(questionId) ?? null}
              flagged={state.flagged.has(questionId)}
              onToggleFlag={() => toggleFlag(questionId)}
              type={type}
              onSelect={selectLetter}
              interactionDisabled={choicesHidden || protectedReview || state.paused || savingNavigation || submitting || reviewSaving || !!pendingReviewRef.current}
              onToggleElimination={(letter) => {
                if (protectedReview || navigationInFlightRef.current || submitting || state.paused || reviewWriteBusyRef.current || pendingReviewRef.current) return;
                if (!reviewOnly && state.answers.get(questionId) === letter) return;
                if (studyAidsEnabled && !reviewOnly && !state.recorded.has(questionId)) changedCrossOuts.current.add(questionId);
                dispatch({ type: 'toggleElimination', questionId, letter });
              }}
              onSkipToAnswer={() => { if (!reviewWriteBusyRef.current && !pendingReviewRef.current) setSkippedReattempt((prev) => new Set(prev).add(questionId)); }}
              onShowAll={() => { if (!reviewWriteBusyRef.current && !pendingReviewRef.current) setSkippedReattempt(new Set(state.items.map((entry) => entry.question.questionId))); }}
              highlights={highlights.forPassage(item.passage.passageId)}
              color={highlights.color}
              onColorChange={highlights.setColor}
              highlightMode={highlightMode}
              onAddHighlight={(target, start, end, chosen, kind) =>
                highlights.add(item.passage.passageId, target, start, end, chosen, kind)
              }
              onRemoveHighlight={(target, offset) =>
                highlights.removeAt(item.passage.passageId, target, offset)
              }
              onRemoveRange={(target, start, end) =>
                highlights.removeRange(item.passage.passageId, target, start, end)
              }
            />
            </RcEvidenceProvider>
          }
        />

        {submitting && !saveError && (
          <div className="rc-save-error" role="status">Saving your section…</div>
        )}

        {reviewSaving && <div className="rc-save-error" role="status">Saving your second answer…</div>}
        {reviewOnly && !reviewResultsVisible && <div className="rc-save-error" role="status">
          Blind review keeps scores and answers hidden.
          <button type="button" className="rc-skip-link" disabled={reviewSaving || !!pendingReviewRef.current}
            onClick={() => { if (!reviewWriteBusyRef.current && !pendingReviewRef.current && sessionId) navigate(`/rc/results/${encodeURIComponent(sessionId)}`); }}>Return to results</button>
        </div>}
        {saveError && (
          <div className="rc-save-error" role="alert">
            {saveError}{reviewOnly ? '' : ' The clock and questions are paused.'}
            {reviewOnly && (
              <button type="button" className="rc-skip-link" disabled={reviewSaving} onClick={() => { void saveReviewAnswer(); }}>
                Retry second answer
              </button>
            )}
          </div>
        )}
      </QuestionScreen>

      <AlertDialog open={!!saveError && !reviewOnly}>
        <AlertDialogContent className={surface}>
          <AlertDialogHeader>
            <AlertDialogTitle>Saving paused this section</AlertDialogTitle>
            <AlertDialogDescription>
              {saveError} Your clock and questions are paused. Your current choices remain on this page.
              Retry the account save to continue.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <button type="button" className="q-pill" data-main="true" onClick={() => { void retryAccountSave(); }} disabled={retryingSave}>
              {retryingSave ? 'Trying to save…' : 'Retry save'}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {helpOpen && <HelpSheet open={helpOpen} onOpenChange={setHelpOpen} />}

      {modal === 'details' && (
        <RcQuestionDetails
          question={item.question}
          passage={item.passage}
          number={item.question.position}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'bookmarks' && <RcBookmarks {...bookmarkList} onClose={() => setModal(null)} />}

      {modal === 'submit' && (
        <RcSubmitConfirm
          unanswered={unansweredCount(state)}
          onCancel={() => setModal(null)}
          onConfirm={() => {
            setModal(null);
            void handleSubmit();
          }}
        />
      )}
    </>
  );
}
