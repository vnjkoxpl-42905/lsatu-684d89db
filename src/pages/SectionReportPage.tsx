import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { fetchSectionSittingGeneration } from '@/lib/sectionCloseout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/contexts/AuthContext';
import { launchDrill } from '@/lib/drillLaunch';
import { safeReviewHubReturn } from '@/lib/reviewHubReturn';
import { fetchOwnedSectionReport, type SectionHistoryRow } from '@/lib/sectionHistory';
import { saveSectionBlindReview } from '@/lib/sectionReviewRecord';
import { emailSectionReport } from '@/lib/sectionHistorySave';
import { SectionReport } from '@/components/section-report/SectionReport';
import {
  buildDeferredBrSession,
  storedPaceMsPerQuestion,
} from '@/components/section-report/sectionWalkAdapter';
import { SectionReviewViewer } from '@/components/section-report/SectionReviewViewer';
import { LeaveBlindReviewDialog } from '@/components/drill/LeaveBlindReviewDialog';
import { EnhancedBlindReview } from '@/components/drill/EnhancedBlindReview';
import { recommend } from '@/lib/blindReviewRecommendations';
import { sectionReleaseState } from '@/lib/sectionRelease';
import type { BlindReviewResult, DrillSession } from '@/types/drill';
import { isTrainingMode, trainingRetakeSetupPath } from '@/lib/trainingSittings';

type BrContext = {
  historyId: string;
  pt: number;
  section: number;
  questionQids: string[];
  row?: SectionHistoryRow;
  session: DrillSession;
};

export default function SectionReportPage() {
  const { historyId } = useParams<{ historyId: string }>();
  const { user } = useAuth();
  return <SectionReportSession key={JSON.stringify([user?.id, historyId])} historyId={historyId} userId={user?.id} />;
}

function SectionReportSession({ historyId, userId }: { historyId?: string; userId?: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedReturn = searchParams.get('returnTo');
  const fromClassroom = requestedReturn === '/classroom';
  const returnTo = fromClassroom ? '/classroom' : safeReviewHubReturn(requestedReturn) ?? '/review/history';
  const walkParam = searchParams.get('walk') === '1';
  const qidParam = searchParams.get('qid');

  const [refreshKey, setRefreshKey] = React.useState(0);
  const [walkRow, setWalkRow] = React.useState<SectionHistoryRow | null>(null);
  const [walkQid, setWalkQid] = React.useState<string | null>(qidParam);
  const [walkMissedOnly, setWalkMissedOnly] = React.useState(false);
  const [openingWalk, setOpeningWalk] = React.useState(Boolean((walkParam || qidParam) && userId && historyId));
  const reportReturn = React.useRef<{ x: number; y: number; focus: HTMLElement | null } | null>(null);

  React.useLayoutEffect(() => {
    if (!reportReturn.current) return;
    if (walkRow) {
      // The hidden report leaves the window scrolled; start the walk at its header.
      window.scrollTo({ left: 0, top: 0, behavior: 'instant' });
      return;
    }
    const { x, y, focus } = reportReturn.current;
    reportReturn.current = null;
    if (focus?.isConnected) focus.focus({ preventScroll: true });
    window.scrollTo({ left: x, top: y, behavior: 'instant' });
  }, [walkRow]);
  const [brContext, setBrContext] = React.useState<BrContext | null>(null);
  const [pendingBrResults, setPendingBrResults] = React.useState<BlindReviewResult[] | null>(null);
  const [brSaveError, setBrSaveError] = React.useState<string | null>(null);
  const [brSaving, setBrSaving] = React.useState(false);
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);
  const startingOver = React.useRef(false);
  const location = useLocation();
  const [checkingBr, setCheckingBr] = React.useState(false);
  const [initialReport, setInitialReport] = React.useState<Awaited<ReturnType<typeof fetchOwnedSectionReport>> | null>(null);
  const brCheck = React.useRef<number | null>(null);
  const brCheckSeq = React.useRef(0);

  // A pending blind-review check belongs to the address that started it.
  // Layout effects: cancel in the same commit as the navigation or unmount, before a late read can land.
  React.useLayoutEffect(() => () => { brCheck.current = null; }, []);
  React.useLayoutEffect(() => {
    if (brCheck.current === null) return;
    brCheck.current = null;
    setCheckingBr(false);
  }, [location.key]);

  // Re-read the section before starting blind review: a report kept during a walk can be stale
  // (another tab may have finished it). Start only on a conclusive "not done yet". The check
  // replaces the report, so the report reloads fresh afterwards, as it does on main.
  const startCheckedBlindReview = async (requestedHistoryId: string) => {
    if (!userId || brCheck.current !== null) return;
    const id = ++brCheckSeq.current;
    brCheck.current = id;
    setCheckingBr(true);
    let latest: Awaited<ReturnType<typeof fetchOwnedSectionReport>> | null = null;
    try {
      latest = await fetchOwnedSectionReport(userId, requestedHistoryId);
    } catch (err) {
      console.error('[sectionReport] could not check blind review', err);
    }
    if (brCheck.current !== id) return;
    brCheck.current = null;
    setCheckingBr(false);
    if (!latest) {
      toast.error('Could not open blind review. Please try again.');
      return;
    }
    let next: Omit<BrContext, 'session'> | null = null;
    if (latest.state === 'released') {
      const { row } = latest;
      if (row.brUsed) {
        toast.info('Blind review for this section is already done.');
      } else if (!row.practiceTestRunId && row.questions.length > 0) {
        next = {
          historyId: row.id,
          pt: row.pt,
          section: row.section,
          questionQids: row.questions.map((question) => question.qid),
          row,
        };
      }
    } else if (latest.state === 'sealed' && latest.reason === 'blind-review') {
      if (latest.blindReviewPreparationFailed || latest.questionQids.length === 0) {
        toast.error('Could not load the blind review questions. Please try again.');
      } else {
        next = { historyId: latest.id, pt: latest.pt, section: latest.section, questionQids: latest.questionQids };
      }
    }
    if (!next) return;
    setPendingBrResults(null);
    setBrSaveError(null);
    setBrContext({ ...next, session: buildDeferredBrSession(next) });
  };

  const startBlindReview = searchParams.get('blindReview') === '1';
  React.useEffect(() => {
    if (!startBlindReview || !historyId || !userId) return;
    let active = true;
    void fetchOwnedSectionReport(userId, historyId).then((result) => {
      if (!active || result.state !== 'released') return;
      const { row } = result;
      if (row.brUsed || row.practiceTestRunId || row.questions.length === 0) return;
      const questionQids = row.questions.map((question) => question.qid);
      const context = { historyId, pt: row.pt, section: row.section, questionQids, row };
      setBrContext({ ...context, session: buildDeferredBrSession(context) });
    }).catch(() => {
      if (active) toast.error('Could not open blind review. Try again from the report.');
    }).finally(() => {
      if (!active) return;
      setSearchParams((previous) => {
        const next = new URLSearchParams(previous);
        next.delete('blindReview');
        return next;
      }, { replace: true });
    });
    return () => { active = false; };
  }, [startBlindReview, historyId, userId, setSearchParams]);

  // The browser's Back closes a walk the report opened.
  const walkInAddress = React.useRef(walkParam);
  React.useEffect(() => {
    const left = walkInAddress.current && !walkParam;
    walkInAddress.current = walkParam;
    if (!left) return;
    setWalkRow(null);
    setWalkQid(null);
  }, [walkParam]);

  // If opened with ?walk=1 or ?qid=..., load the row directly so the walk opens immediately.
  React.useEffect(() => {
    if (!walkParam && !qidParam) {
      // The address no longer asks for a walk; an abandoned load must not leave the status behind.
      setOpeningWalk(false);
      return;
    }
    if (!historyId || !userId || walkRow?.id === historyId) return;
    let active = true;
    void fetchOwnedSectionReport(userId, historyId)
      .then((res) => {
        if (!active) return;
        setOpeningWalk(false);
        if (res.state !== 'released' || res.row.questions.length === 0) {
          // No walk to open: hand this read to the report so it does not read again.
          setInitialReport(res);
        }
        if (res.state === 'released' && res.row.questions.length > 0) {
          setWalkRow(res.row);
          setWalkQid(qidParam);
          setWalkMissedOnly(false);
        }
      })
      .catch(() => {
        // Fall back to SectionReport which shows the error state.
      })
      .finally(() => {
        if (active) setOpeningWalk(false);
      });
    return () => {
      active = false;
    };
  }, [walkParam, qidParam, historyId, userId, walkRow?.id]);

  const submitBlindReview = React.useCallback(
    async (ctx: BrContext, results: BlindReviewResult[]) => {
      setBrSaving(true);
      setBrSaveError(null);
      try {
        await saveSectionBlindReview(
          ctx.historyId,
          results,
          ctx.row
            ? {
                savedQuestions: ctx.row.questions,
                session: ctx.session,
                // The stored close-out pace, so a timed section is not re-read as untimed (B1).
                paceMsPerQuestion: storedPaceMsPerQuestion(ctx.row),
              }
            : undefined,
        );
        if (!ctx.row || ctx.row.releaseRequiresBr) void emailSectionReport(ctx.historyId);
        setPendingBrResults(null);
        setBrContext(null);
        void queryClient.invalidateQueries({ queryKey: ['journal', 'entries'] });
        void queryClient.invalidateQueries({ queryKey: ['review', 'sections'] });
        setRefreshKey((k) => k + 1);
      } catch (err: unknown) {
        setPendingBrResults(results);
        setBrSaveError(
          err instanceof Error
            ? err.message
            : 'Could not save your blind review. Please try again.',
        );
      } finally {
        setBrSaving(false);
      }
    },
    [queryClient],
  );

  // Deferred blind review save error / retry screen (preserves completed BR results).
  if (brContext && pendingBrResults) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="max-w-md w-full p-6 space-y-4 text-center">
          <h2 className="text-lg font-semibold">Could not save blind review</h2>
          <p role="alert" className="text-sm text-destructive">
            {brSaveError ?? 'Saving your blind review failed. Your answers are still here.'}
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button
              disabled={brSaving}
              onClick={() => void submitBlindReview(brContext, pendingBrResults)}
            >
              {brSaving ? 'Saving...' : 'Retry saving blind review'}
            </Button>
            <Button
              variant="outline"
              disabled={brSaving}
              onClick={() => setConfirmDiscard(true)}
            >
              Cancel
            </Button>
          </div>
        </Card>
        <LeaveBlindReviewDialog open={confirmDiscard} keepHint="Try saving again to keep them." onStay={() => setConfirmDiscard(false)} onLeave={() => {
          setConfirmDiscard(false);
          setPendingBrResults(null);
          setBrSaveError(null);
          setBrContext(null);
        }} />
      </div>
    );
  }

  // Active deferred blind review screen.
  if (brContext) {
    const { row } = brContext;
    // An unreleased row supplies a question roster only. Do not infer blanks
    // from the absence of first-pass activity in that response.
    const recommendations = row ? recommend(row.questions, {
      sealed: sectionReleaseState(row, undefined) === 'sealed' || Boolean(row.assignmentId),
      target: storedPaceMsPerQuestion(row),
      seed: row.id,
      kind: 'LR',
    }) : [];
    return (
      <EnhancedBlindReview
        session={brContext.session}
        reviewQids={brContext.questionQids}
        // The flags and cross-offs the sitting saved (B3). A sealed section has
        // no row here, so it opens with none.
        sittingMarks={brContext.row?.questions ?? null}
        recommendations={recommendations}
        sealed={!row}
        onComplete={(results) => {
          void submitBlindReview(brContext, results);
        }}
        onBack={() => {
          setBrContext(null);
          setBrSaveError(null);
        }}
      />
    );
  }

  // Keep the report mounted during a walk opened from the report.
  let reviewWalk: React.ReactNode = null;
  if (walkRow) {
    reviewWalk = (
      <SectionReviewViewer
        key={walkRow.id}
        row={walkRow}
        startQid={walkQid}
        missedOnly={walkMissedOnly}
        onClose={() => {
          setWalkRow(null);
          setWalkQid(null);
          // Opened from the report: step back to it, so Back does not meet it twice.
          if (walkParam && (location.state as { openedWalk?: boolean } | null)?.openedWalk) {
            navigate(-1);
          } else if (walkParam || qidParam) {
            const next = new URLSearchParams(searchParams);
            next.delete('walk');
            next.delete('qid');
            setSearchParams(next, { replace: true });
          }
        }}
      />
    );
  }

  // A walk that has already loaded wins over a pending ?blindReview=1 read, as on main.
  if ((startBlindReview && !walkRow) || checkingBr) {
    return <div className="review-page review-ground review-report p-6" role="status">Opening blind review…</div>;
  }

  // Only while the address still asks for a walk that has not loaded yet.
  if (openingWalk && (walkParam || qidParam) && !walkRow) {
    return <div className="review-page review-ground review-report p-6" role="status">Opening your questions…</div>;
  }

  if (walkRow && !reportReturn.current) return reviewWalk;

  return (
    <>
      <div hidden={Boolean(walkRow)}>
        <SectionReport
          historyId={historyId ?? null}
          initialResult={initialReport}
          onBack={() => navigate(returnTo)}
          backLabel={fromClassroom ? 'Back to Classroom' : requestedReturn ? 'Back' : 'Back to History'}
          onReviewSection={(qid, row, trigger, missedOnly) => {
            if (!row) return;
            // Safari does not focus a clicked button, so prefer the element that was activated.
            const focused = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
              ? document.activeElement
              : null;
            reportReturn.current = {
              x: window.scrollX,
              y: window.scrollY,
              focus: trigger ?? focused,
            };
            setWalkRow(row);
            setWalkQid(qid ?? null);
            setWalkMissedOnly(Boolean(missedOnly));
            // In the address, so the browser's Back closes the question, not the report.
            const next = new URLSearchParams(searchParams);
            next.set('walk', '1');
            if (qid) next.set('qid', qid); else next.delete('qid');
            setSearchParams(next, { state: { ...(location.state as object | null), openedWalk: true } });
          }}
          onStartOver={async (row) => {
            if (!userId || startingOver.current) return;
            // The saved row does not record which aids were on, so a Training
            // Sitting goes back to setup, where the student picks them again.
            if (isTrainingMode(row.mode)) {
              navigate(trainingRetakeSetupPath(row.pt, row.section));
              return;
            }
            startingOver.current = true;
            try {
              const launch = launchDrill({ kind: 'section', pt: row.pt, section: row.section });
              const intent = row.clientSittingId
                ? `restart=1&gen=${await fetchSectionSittingGeneration(userId, row.clientSittingId)}`
                : 'historicalRetake=1';
              navigate(`/drill?${launch}&${intent}`);
            } catch (err) {
              console.error('[sectionReport] could not start over', err);
              toast.error('Could not start over. Please try again.');
              startingOver.current = false;
            }
          }}
          onStartBlindReview={(ctx) => { void startCheckedBlindReview(ctx.historyId); }}
          refreshKey={refreshKey}
        />
      </div>
      {reviewWalk}
    </>
  );
}
