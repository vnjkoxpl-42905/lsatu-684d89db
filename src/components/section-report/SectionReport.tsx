import * as React from 'react';
import { SittingSkeleton } from '@/components/review/SittingHeader';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useSectionAnswerPopularity } from '@/hooks/useAnswerPopularity';
import {
  fetchOwnedSectionReport,
  type OwnedSectionReportResult,
  type SectionHistoryRow,
} from '@/lib/sectionHistory';
import {
  sectionHistoryToReportData,
  type SectionClockInfo,
  type SectionReportData,
} from './sectionReportModel';
import { SealedSectionReportView, SectionReportView, type SectionReportViewProps } from './SectionReportView';
import { SectionReplayEntry } from './SectionReplayPlayer';

function SectionReportWithPopularity(props: SectionReportViewProps) {
  const questionIds = props.data.stats
    .map(({ qid }) => qid)
    .filter((qid) => /^PT\d+-S\d+-Q\d+$/i.test(qid));
  const { data: popularity } = useSectionAnswerPopularity(questionIds);
  return <SectionReportView {...props} popularity={popularity} />;
}

function ReportNotice({ onBack, backLabel, children }: { onBack: () => void; backLabel: string; children: React.ReactNode }) {
  return (
    <div className="review-page review-ground review-report">
      <div className="mx-auto max-w-2xl px-4 pt-4 sm:px-6 sm:pt-6">
        <button type="button" onClick={onBack}
          className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
          <ArrowLeft className="h-4 w-4" aria-hidden />{backLabel}
        </button>
        <div className="review-card mt-6 px-6 py-8 text-[15px]">{children}</div>
      </div>
    </div>
  );
}

export interface SectionReportProps {
  historyId?: string | null;
  /** Immediate in-memory view model while a newly-saved row loads, or for legacy callers without a historyId. */
  fallbackData?: SectionReportData;
  /** The in-memory sitting has passed the release rule. */
  fallbackPopularityReleased?: boolean;
  /** Optional clock metadata (from an active session) to draw the pace tick. */
  sectionClock?: SectionClockInfo | null;
  onBack: () => void;
  backLabel?: string;
  /** Called when the user opens the read-only review walk (with optional qid and loaded row). */
  onReviewSection?: (qid?: string, row?: SectionHistoryRow, trigger?: HTMLElement, missedOnly?: boolean) => void;
  /** Called when the user clicks "Do blind review" on a released or sealed section. */
  onStartBlindReview?: (context: {
    historyId: string;
    pt: number;
    section: number;
    questionQids: string[];
    row?: SectionHistoryRow;
  }) => void;
  /** Called when the student explicitly starts a new sitting of a standalone section. */
  onStartOver?: (row: SectionHistoryRow) => void;
  /** Non-blocking retry state when prediction save failed (F11). */
  pendingPrediction?: number | null;
  retryingPrediction?: boolean;
  onRetryPrediction?: () => void;
  title?: string;
  /** Increment to force a reload from the server (for example after completing blind review). */
  refreshKey?: number;
  /** A result the caller already read for this section; used for the first render instead of a second read. */
  initialResult?: OwnedSectionReportResult | null;
}

export function SectionReport({
  historyId,
  fallbackData,
  fallbackPopularityReleased = false,
  sectionClock = null,
  onBack,
  backLabel = 'Back to Home',
  onReviewSection,
  onStartBlindReview,
  onStartOver,
  pendingPrediction,
  retryingPrediction,
  onRetryPrediction,
  title,
  refreshKey = 0,
  initialResult = null,
}: SectionReportProps) {
  const { user } = useAuth();
  const [result, setResult] = React.useState<OwnedSectionReportResult | null>(initialResult);
  const [loading, setLoading] = React.useState<boolean>(Boolean(historyId) && !initialResult);
  const skipInitialRead = React.useRef(Boolean(initialResult));
  const [error, setError] = React.useState<string | null>(null);
  const [retryCount, setRetryCount] = React.useState(0);

  React.useEffect(() => {
    if (!historyId || !user?.id) {
      setLoading(false);
      setResult(null);
      setError(null);
      return;
    }
    if (skipInitialRead.current) {
      skipInitialRead.current = false;
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    void fetchOwnedSectionReport(user.id, historyId)
      .then((res) => {
        if (!active) return;
        setResult(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load this section report.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [historyId, user?.id, refreshKey, retryCount]);

  // No historyId: pure in-memory fallback (e.g. practice-test leg or unit test).
  if (!historyId) {
    if (!fallbackData) return null;
    const ReportView = fallbackPopularityReleased ? SectionReportWithPopularity : SectionReportView;
    return (
      <ReportView
        data={fallbackData}
        onBack={onBack}
        backLabel={backLabel}
        onReviewSection={onReviewSection ? (qid, trigger, missedOnly) => onReviewSection(qid, undefined, trigger, missedOnly) : undefined}
        onStartBlindReview={
          !fallbackData.brUsed && onStartBlindReview
            ? () =>
                onStartBlindReview({
                  historyId: '',
                  pt: fallbackData.pt ?? 0,
                  section: fallbackData.section ?? 0,
                  questionQids: fallbackData.stats.map((s) => s.qid),
                })
            : undefined
        }
        title={title}
      />
    );
  }

  if (loading && !result) {
    return (
      <div className="review-page review-ground review-report">
        <div className="mx-auto max-w-7xl px-4 pt-20 sm:px-6"><SittingSkeleton label="Loading section report..." /></div>
      </div>
    );
  }

  if (error) {
    return (
      <ReportNotice onBack={onBack} backLabel={backLabel}>
        <p role="alert">{error}</p>
        <button type="button" className="review-btn review-btn-quiet mt-5" onClick={() => setRetryCount((n) => n + 1)}>Try again</button>
      </ReportNotice>
    );
  }

  if (!result || result.state === 'not-found') {
    return (
      <ReportNotice onBack={onBack} backLabel={backLabel}>
        <p role="status">This section report was not found in your account.</p>
      </ReportNotice>
    );
  }

  if (result.state === 'sealed') {
    return (
      <SealedSectionReportView
        pt={result.pt}
        section={result.section}
        reason={result.reason}
        onRetryBlindReviewPreparation={
          result.blindReviewPreparationFailed && onStartBlindReview
            ? () => setRetryCount((count) => count + 1)
            : undefined
        }
        onBack={onBack}
        backLabel={backLabel}
        pendingPrediction={pendingPrediction}
        retryingPrediction={retryingPrediction}
        onRetryPrediction={onRetryPrediction}
        onStartBlindReview={
          result.reason === 'blind-review' && onStartBlindReview && result.questionQids.length > 0
            ? () =>
                onStartBlindReview({
                  historyId: result.id,
                  pt: result.pt,
                  section: result.section,
                  questionQids: result.questionQids,
                })
            : undefined
        }
      />
    );
  }

  const row = result.row;
  const data = { ...sectionHistoryToReportData(row, sectionClock), ...(row.answersOnly ? { showPredictionStatus: false } : {}) };
  const canStartOver =
    Boolean(onStartOver) &&
    !row.practiceTestRunId &&
    !row.assignmentId &&
    !row.releaseRequiresBr &&
    row.pt > 0 &&
    row.section > 0;
  const ReportView = row.id === historyId && !row.practiceTestRunId ? SectionReportWithPopularity : SectionReportView;
  return (
    <ReportView
      data={data}
      replay={row.id === historyId && !row.practiceTestRunId ? (
        <SectionReplayEntry
          key={row.id}
          eventsJson={row.eventsJson}
          questions={row.questions.map(({ qid, qnum }) => ({ qid, qnum }))}
        />
      ) : undefined}
      onBack={onBack}
      backLabel={backLabel}
      onReviewSection={onReviewSection ? (qid, trigger, missedOnly) => onReviewSection(qid, row, trigger, missedOnly) : undefined}
      onStartOver={canStartOver ? () => onStartOver!(row) : undefined}
      pendingPrediction={pendingPrediction}
      retryingPrediction={retryingPrediction}
      onRetryPrediction={onRetryPrediction}
      onStartBlindReview={
        !row.brUsed && !row.answersOnly && !row.practiceTestRunId && onStartBlindReview && row.questions.length > 0
          ? () =>
              onStartBlindReview({
                historyId: row.id,
                pt: row.pt,
                section: row.section,
                questionQids: row.questions.map((q) => q.qid),
                row,
              })
          : undefined
      }
      title={title}
    />
  );
}
