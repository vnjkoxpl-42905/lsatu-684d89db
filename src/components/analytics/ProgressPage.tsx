import '@/components/student693/material.css';
import './overview.css';
import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import ProgressPresenter, { type ProgressView } from '@/components/analytics/prototype/ProgressPrototype';
import { useFirstAnswerProgress } from '@/hooks/useFirstAnswerProgress';
import { useProgressWindow } from '@/hooks/useProgressWindow';
import type { GradedQuestionAnswer, ProgressCoverage } from '@/lib/firstAnswerProgress';
import { StudentIdentityUnavailableError } from '@/lib/studentAccountScope';
import { useReviewProgressSnapshot } from '@/components/review/ReviewProgressSnapshotBoundary';
import { useAuth } from '@/contexts/AuthContext';
import { useUserPermissions } from '@/hooks/useUserPermissions';
import { useJournalEntries } from '@/hooks/useJournalEntries';
import type { ProgressReviewAccess } from '@/lib/progressReviewCapability';
import { PROGRESS_POLICY_EVIDENCE } from '@/lib/progressPolicyEvidence';

const MyAnalytics = lazy(() => import('@/pages/MyAnalytics'));

// Stable fallbacks so an unloaded read never changes the presenter's inputs.
const NO_ANSWERS: GradedQuestionAnswer[] = [];
const NO_COVERAGE: ProgressCoverage = { includedSources: [], missingSources: [], excludedRows: {} };
const NO_TIME = new Date(0).toISOString();

/** History has two ways in: by the day it was answered, or as one list of every question. */
function HistorySwitch({ questions }: { questions: boolean }) {
  const [, setParams] = useSearchParams();
  const show = (value: boolean) => setParams((current) => {
    const next = new URLSearchParams(current);
    if (value) next.set('historyView', 'questions'); else { next.delete('historyView'); next.delete('questionTag'); }
    return next;
  }, { replace: true });
  return (
    <div className="s-material ov-views">
      <div className="ov-switch" role="group" aria-label="How to list your history">
        <button type="button" aria-pressed={!questions} onClick={() => show(false)}>Day by day</button>
        <button type="button" aria-pressed={questions} onClick={() => show(true)}>Every question</button>
      </div>
    </div>
  );
}

/** Everything finer than a question type. It reads more, so it loads when it is opened. */
function CloserLook({ days }: { days?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="s-material ov-closer" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary><span><strong>A closer look</strong><small>By difficulty, reasoning, wrong answers and topic, with your goal score</small></span><ChevronDown size={18} aria-hidden="true" /></summary>
      {open && <Suspense fallback={<p role="status">Loading your results…</p>}><MyAnalytics panel="scores" days={days} /></Suspense>}
    </details>
  );
}

/**
 * Strengths & weaknesses and History for the signed-in student. Reads the saved first-answer ledger, hands one
 * validated window and one read time to the presenter, and says plainly when a read
 * is loading, partial, refreshing or failed. Nothing here writes.
 */
export default function ProgressPage({ view }: { view: ProgressView }) {
  // Each view keeps its date window in its own URL. Strengths start from the whole record, so a quiet month hides nothing.
  const [params] = useSearchParams();
  const [window, setWindow] = useProgressWindow(view === 'history' ? 30 : 'all');
  const shared = useReviewProgressSnapshot();
  const local = useFirstAnswerProgress(window, undefined, { revalidateOnMount: true, enabled: !shared });
  const data = shared ?? local;
  const { user, authReady } = useAuth();
  const permissions = useUserPermissions();
  const actorId = user?.id ?? null;
  const ownerId = data.ledger?.ownerId ?? null;
  const accessReady = Boolean(authReady && actorId && ownerId === actorId
    && !permissions.loading && permissions.resolved && permissions.resolvedFor === actorId);
  const canReadJournal = accessReady && (permissions.is_admin || permissions.has_journal_access);
  const journal = useJournalEntries(canReadJournal, ownerId ?? undefined);
  const reviewAccess = useMemo<ProgressReviewAccess>(() => ({
    actorId,
    ownerId,
    resolved: accessReady,
    isAdmin: accessReady && permissions.is_admin,
    analytics: accessReady && permissions.has_analytics_access,
    classroom: accessReady && permissions.has_classroom_access,
    drill: accessReady && permissions.has_drill_access,
    practice: accessReady && permissions.has_practice_access,
    journal: canReadJournal,
    journalQuestionIds: new Set(canReadJournal && journal.classId === ownerId
      ? (journal.data ?? []).map((entry) => entry.qid) : []),
    journalState: !canReadJournal ? 'ready'
      : journal.isError ? 'error'
        : journal.isLoading || journal.classId !== ownerId ? 'pending' : 'ready',
    // Current live policies and the tested downstream guards are recorded in POLICY-EVIDENCE.md.
    exactRcPolicyVerified: PROGRESS_POLICY_EVIDENCE.rc,
    exactPtPolicyVerified: PROGRESS_POLICY_EVIDENCE.practiceTest,
  }), [actorId, ownerId, accessReady, canReadJournal, permissions.is_admin,
    permissions.has_analytics_access, permissions.has_classroom_access,
    permissions.has_drill_access, permissions.has_practice_access,
    journal.classId, journal.data, journal.isError, journal.isLoading]);
  const { refresh } = data;
  const onRefresh = useCallback(() => { void refresh(); }, [refresh]);
  const hasLedger = !!data.ledger;
  const error = data.resolution.state === 'denied' ? 'This account cannot view this progress.'
    : data.error && !hasLedger ? (data.error instanceof StudentIdentityUnavailableError ? data.error.message : 'Could not load your saved answers.')
    : null;
  const questions = view === 'history' && params.get('historyView') === 'questions';
  if (questions) return <><HistorySwitch questions /><Suspense fallback={<p role="status">Loading your results…</p>}><MyAnalytics panel="questions" /></Suspense></>;
  return <>{view === 'history' && <HistorySwitch questions={false} />}<ProgressPresenter
    production
    view={view}
    window={window}
    onWindowChange={setWindow}
    answers={data.ledger?.answers ?? NO_ANSWERS}
    coverage={data.ledger?.coverage ?? NO_COVERAGE}
    asOf={data.asOf ?? NO_TIME}
    reviewAccess={reviewAccess}
    loading={!error && (data.loading || !hasLedger)}
    error={error}
    onRetry={onRefresh}
    checkedAt={data.dataUpdatedAt}
    fetching={data.fetching}
    refreshError={data.refreshError ? 'We could not refresh your saved answers.' : null}
    onRefresh={onRefresh}
    footer={view === 'history' || error || !hasLedger ? null : <CloserLook days={window === 'all' ? undefined : window} />}
  /></>;
}
