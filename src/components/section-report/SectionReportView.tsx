import * as React from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Flag, Lock, X } from 'lucide-react';
import MissedTypes from '@/components/review/MissedTypes';
import { reveal } from '@/components/review/reveal';
import SittingHeader, { type SittingFigure } from '@/components/review/SittingHeader';
import SittingMap from '@/components/review/SittingMap';
import { cn } from '@/lib/utils';
import { UNANSWERED } from '@/lib/sectionAnswer';
import type { SectionQuestionStat } from '@/lib/sectionHistorySave';
import { lrQuestions, type SittingPart } from '@/lib/sittingReview';
import type { PopularityMap } from '@/hooks/useAnswerPopularity';
import { AnswerTimeline, formatClock } from './AnswerTimeline';
import { SectionDiagnosisBlock } from './SectionDiagnosisBlock';
import { buildFocusAreas, type SectionReportData } from './sectionReportModel';
import '@/components/review/review.css';

const noop = () => {};
const isAnswered = (stat: SectionQuestionStat) => Boolean(stat.initialAnswer) && stat.initialAnswer !== UNANSWERED;

const LEVELS = [
  { value: 'easy', label: 'Easy', holds: (difficulty: number) => difficulty <= 2 },
  { value: 'medium', label: 'Medium', holds: (difficulty: number) => difficulty > 2 && difficulty <= 4 },
  { value: 'hard', label: 'Hard', holds: (difficulty: number) => difficulty > 4 },
];

export function PredictionRetryBanner({
  predictedScore,
  retrying = false,
  onRetry,
}: {
  predictedScore: number;
  retrying?: boolean;
  onRetry: () => void;
}) {
  return (
    <div
      role="status"
      className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-3 text-left"
    >
      <span>
        Your prediction ({predictedScore}) did not save yet. Your section is safe.
      </span>
      <button
        type="button"
        disabled={retrying}
        onClick={onRetry}
        className="font-medium underline underline-offset-4 hover:text-foreground disabled:opacity-50"
      >
        {retrying ? 'Retrying...' : 'Retry saving prediction'}
      </button>
    </div>
  );
}

const answerLetters = ['A', 'B', 'C', 'D', 'E'];

interface ChoiceShare { letter: string; percent: number }

/** All five shares, or nothing: a partial or badly summed set would mislead. */
function completeChoices(percentages?: Record<string, number>): ChoiceShare[] | null {
  const choices = answerLetters.flatMap((letter) => {
    const percent = percentages?.[letter];
    return percent != null && Number.isFinite(percent) && percent >= 0 && percent <= 100
      ? [{ letter, percent }]
      : [];
  });
  const sum = choices.reduce((total, { percent }) => total + percent, 0);
  return choices.length === answerLetters.length && sum >= 97 && sum <= 103 ? choices : null;
}

function TestTakers({ choices, credited }: { choices: ChoiceShare[]; credited: string }) {
  return (
    <div role="group" aria-label="Test takers">
      <p aria-hidden="true" className="text-muted-foreground">What test takers picked</p>
      <ul className="mt-2 grid max-w-lg grid-cols-5 gap-2 sm:gap-4">
        {choices.map(({ letter, percent }) => (
          <li key={letter} className={cn('tabular-nums', letter === credited ? 'font-semibold' : 'text-muted-foreground')}>
            <span className="flex justify-between gap-1 text-[13px]">
              <span>{letter}</span>{' '}
              <span>{percent}%</span>
            </span>
            <span aria-hidden="true" className="review-share" data-credited={letter === credited || undefined}>
              <i style={{ width: `${percent}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface SectionReportViewProps {
  popularity?: PopularityMap;
  replay?: React.ReactNode;
  data: SectionReportData;
  onBack: () => void;
  backLabel?: string;
  /** Opens the questions, read-only: at one question, or through the misses alone. */
  onReviewSection?: (qid?: string, trigger?: HTMLElement, missedOnly?: boolean) => void;
  /** Opens blind review for a section that does not have one yet. */
  onStartBlindReview?: () => void;
  /** Starts the next fresh sitting generation for a standalone section. */
  onStartOver?: () => void;
  /** Non-blocking retry state when initial prediction save failed (F11). */
  pendingPrediction?: number | null;
  retryingPrediction?: boolean;
  onRetryPrediction?: () => void;
  title?: string;
}

export function SealedSectionReportView({
  pt,
  section,
  reason,
  onBack,
  backLabel = 'Back to Home',
  onStartBlindReview,
  onRetryBlindReviewPreparation,
  pendingPrediction,
  retryingPrediction,
  onRetryPrediction,
}: {
  pt?: number;
  section?: number;
  reason: 'blind-review' | 'practice-test';
  onBack: () => void;
  backLabel?: string;
  onStartBlindReview?: () => void;
  onRetryBlindReviewPreparation?: () => void;
  pendingPrediction?: number | null;
  retryingPrediction?: boolean;
  onRetryPrediction?: () => void;
}) {
  const sectionName =
    typeof pt === 'number' && pt > 0 && typeof section === 'number' && section > 0
      ? `PT${pt}.S${section}`
      : 'Timed section';

  return (
    <div className="review-page review-ground review-report pb-16">
      <div className="mx-auto max-w-2xl px-4 pt-4 sm:px-6 sm:pt-6">
        <button type="button" onClick={onBack}
          className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
          <ArrowLeft className="h-4 w-4" aria-hidden />{backLabel}
        </button>
        <div className="review-card mt-6 space-y-4 px-6 py-8 sm:px-9 sm:py-10">
          <Lock className="h-5 w-5 text-muted-foreground" aria-hidden />
          <div>
            <h1 className="text-sm text-muted-foreground">{sectionName}</h1>
            <h2 className="review-serif mt-1 text-3xl">Section complete</h2>
          </div>
          {reason === 'blind-review' ? (
            <>
              <p className="max-w-[60ch] text-[15px] leading-relaxed text-muted-foreground">
                Your answers are saved. Complete blind review to see your score, answers, and section report.
              </p>
              {onRetryBlindReviewPreparation && (
                <div className="space-y-3 pt-2">
                  <p role="alert" className="text-sm">Your blind review questions could not load.</p>
                  <button type="button" className="review-btn review-btn-quiet" onClick={onRetryBlindReviewPreparation}>Retry loading questions</button>
                </div>
              )}
              {onStartBlindReview && (
                <button type="button" className="review-btn review-cta w-full sm:w-auto" onClick={onStartBlindReview}>Do blind review</button>
              )}
            </>
          ) : (
            <p className="max-w-[60ch] text-[15px] leading-relaxed text-muted-foreground">
              Your answers are saved. This section unlocks once the full practice test is finished.
            </p>
          )}
          {pendingPrediction != null && onRetryPrediction && (
            <PredictionRetryBanner
              predictedScore={pendingPrediction}
              retrying={retryingPrediction}
              onRetry={onRetryPrediction}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export function SectionReportView({
  data,
  popularity,
  replay,
  onBack,
  backLabel = 'Back to Home',
  onReviewSection,
  onStartBlindReview,
  onStartOver,
  pendingPrediction,
  retryingPrediction,
  onRetryPrediction,
  title,
}: SectionReportViewProps) {
  const [expandedRows, setExpandedRows] = React.useState<Set<string>>(new Set());
  const [activeFilter, setActiveFilter] = React.useState<string | null>(null);
  const [sortByTime, setSortByTime] = React.useState(false);
  const questionHeading = React.useRef<HTMLHeadingElement>(null);

  const filterFromBreakdown = (filter: string | null) => {
    setActiveFilter(filter);
    reveal(questionHeading.current, true);
  };

  const {
    stats, initialScore, initialTotal, initialPercent, brScore, brDelta, totalTimeMs, unansweredCount,
    predictedScore, showPredictionStatus, analysis, analysisSource, brUsed, sectionClock, hasDetail,
  } = data;

  const named = typeof data.pt === 'number' && data.pt > 0 && typeof data.section === 'number' && data.section > 0;

  const part = React.useMemo<SittingPart>(() => ({
    id: data.historyId ?? 'section', kind: 'lr', section: data.section || null, status: 'released',
    questions: lrQuestions({ pt: data.pt ?? 0, section: data.section ?? 0, questions: stats, brResults: null }),
  }), [data.historyId, data.pt, data.section, stats]);

  const types = React.useMemo(() => buildFocusAreas(stats)
    .map((area) => ({ type: area.qtype, missed: area.total - area.correct, total: area.total }))
    .filter((area) => area.missed > 0)
    .sort((a, b) => b.missed - a.missed || a.total - b.total || a.type.localeCompare(b.type)), [stats]);

  // B6: the average is over questions the student answered. Dividing by blanks
  // made a 3-answer section read as 4 seconds a question.
  const answered = stats.filter(isAnswered);
  const avgAnsweredMs = answered.length
    ? Math.round(answered.reduce((sum, s) => sum + s.timeMs, 0) / answered.length)
    : 0;
  const blanks = hasDetail ? stats.length - answered.length : unansweredCount;
  const late = answered.filter((s) => s.answeredInOvertime);
  const onTime = answered.filter((s) => !s.answeredInOvertime);
  const right = (list: SectionQuestionStat[]) => list.filter((s) => s.initialCorrect).length;
  const firstMiss = [...stats].sort((a, b) => a.qnum - b.qnum).find((s) => !s.initialCorrect);

  const toggleRow = (qid: string) => {
    const next = new Set(expandedRows);
    if (next.has(qid)) next.delete(qid);
    else next.add(qid);
    setExpandedRows(next);
  };

  const listed = (stat: SectionQuestionStat) => {
    if (!activeFilter) return true;
    if (activeFilter.startsWith('qtype:')) return stat.qtype === activeFilter.slice('qtype:'.length);
    const level = LEVELS.find(({ value }) => value === activeFilter);
    if (level) return level.holds(stat.difficulty);
    if (activeFilter === 'incorrect') return !stat.initialCorrect && isAnswered(stat);
    if (activeFilter === 'unanswered') return !isAnswered(stat);
    return stat.flagged;
  };
  const displayStats = stats.filter(listed)
    .sort((a, b) => (sortByTime ? b.timeMs - a.timeMs : 0) || a.qnum - b.qnum);
  const shownQids = new Set(displayStats.map((stat) => stat.qid));

  const outcomeFilters = [
    { value: null, label: 'All questions', count: stats.length },
    { value: 'incorrect', label: 'Incorrect', count: answered.length - right(answered) },
    { value: 'unanswered', label: 'Unanswered', count: blanks },
    { value: 'flagged', label: 'Flagged', count: stats.filter((stat) => stat.flagged).length },
  ].filter(({ value, count }) => value === null || count > 0);

  const breakdownLabel = activeFilter?.startsWith('qtype:')
    ? `Type: ${activeFilter.slice('qtype:'.length)}`
    : LEVELS.some(({ value }) => value === activeFilter)
      ? `Difficulty: ${LEVELS.find(({ value }) => value === activeFilter)!.label}`
      : null;
  const canStartBlindReview = !brUsed && Boolean(onStartBlindReview) && hasDetail;

  const targetMsPerQuestion = sectionClock?.perQuestionMs ?? null;
  const slowestTimeMs = stats.reduce(
    (max, s) => Math.max(max, s.timeMs, s.answerTrail?.[s.answerTrail.length - 1]?.atMs ?? 0),
    0,
  );
  const timelineScaleMs = Math.max(slowestTimeMs, (targetMsPerQuestion ?? 0) * 1.1, 1);

  const figures: SittingFigure[] = [
    ...(brScore !== null ? [{ label: 'Blind review', value: brScore, of: initialTotal }] : []),
    { label: 'Total time', value: formatClock(totalTimeMs) },
    { label: 'Avg per answer', value: formatClock(avgAnsweredMs) },
    ...(blanks > 0 ? [{ label: 'Unanswered', value: blanks }] : []),
  ];
  const guess = typeof predictedScore === 'number'
    ? `You guessed ${predictedScore}${predictedScore === initialScore
      ? ', exactly right'
      : `, ${Math.abs(predictedScore - initialScore)} too ${predictedScore > initialScore ? 'high' : 'low'}`}`
    : showPredictionStatus ? 'No prediction saved' : null;
  const gained = brScore === null || brDelta === null ? null
    : brDelta > 0 ? `Blind review won back ${brDelta}`
      : brDelta < 0 ? `Blind review lost ${-brDelta}` : 'Blind review ended on the same score';

  const diagnosis = analysis && (
    <SectionDiagnosisBlock analysis={analysis} analysisSource={analysisSource} brUsed={brUsed} />
  );

  return (
    <div className="review-page review-ground review-report pb-16">
      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-4 sm:px-6 sm:pt-6">
        {pendingPrediction != null && onRetryPrediction && (
          <PredictionRetryBanner
            predictedScore={pendingPrediction}
            retrying={retryingPrediction}
            onRetry={onRetryPrediction}
          />
        )}

        <div className="space-y-5">
          <SittingHeader
            kind={title ?? (named ? 'Section report · Logical Reasoning' : 'Section report')}
            name={named ? `PT${data.pt}.S${data.section}` : 'Timed section'}
            date={data.completedAt}
            raw={{
              correct: initialScore,
              total: initialTotal,
              reviewed: brScore,
              note: (
                <ul className="flex flex-wrap gap-x-5 gap-y-1">
                  <li>{initialPercent}% right</li>
                  {gained && <li>{gained}</li>}
                  {guess && <li>{guess}</li>}
                </ul>
              ),
            }}
            figures={figures}
            backLabel={backLabel}
            onBack={onBack}
            heading="h1"
          >
            {late.length > 0 && (
              <p>
                In time: {right(onTime)} right of {onTime.length} answered. After time ran out: {right(late)} right
                of {late.length}. The score counts both.
              </p>
            )}
          </SittingHeader>

          <div className="review-actions flex flex-wrap items-center gap-3">
            {canStartBlindReview && (
              <button type="button" className="review-btn review-cta w-full sm:w-auto" onClick={onStartBlindReview}>
                Do blind review
              </button>
            )}
            {onReviewSection && hasDetail && (
              <button type="button"
                className={cn('review-btn w-full sm:w-auto', canStartBlindReview ? 'review-btn-quiet' : 'review-cta')}
                onClick={(event) => onReviewSection(firstMiss?.qid, event.currentTarget, Boolean(firstMiss))}>
                {firstMiss ? 'Review missed questions' : 'Review questions'}
              </button>
            )}
            {replay}
            {onStartOver && (
              <button type="button" className="review-btn review-btn-quiet" onClick={onStartOver}>Start over</button>
            )}
          </div>
        </div>

        {!hasDetail ? (
          <p className="review-card px-5 py-6 text-sm text-muted-foreground">
            The question-by-question record was not kept for this section. The score and timing above are everything that was saved.
          </p>
        ) : (
          <>
            <SittingMap
              parts={[part]}
              self
              matches={(q) => shownQids.has(q.key)}
              markRef={noop}
              onJump={noop}
              onOpen={({ q }) => {
                if (onReviewSection) { onReviewSection(q.key, document.activeElement as HTMLElement); return; }
                setActiveFilter(null);
                setExpandedRows((rows) => new Set(rows).add(q.key));
              }}
            />

            {diagnosis}

            <div className="grid gap-10 pt-2 xl:grid-cols-[17rem_minmax(0,1fr)] xl:gap-12">
              <section aria-label="Section breakdown" className="space-y-8 xl:sticky xl:top-6 xl:self-start">
                {types.length > 0 && (
                  <MissedTypes
                    types={types}
                    selected={activeFilter?.startsWith('qtype:') ? activeFilter.slice('qtype:'.length) : null}
                    onSelect={(type) => filterFromBreakdown(type && `qtype:${type}`)}
                  />
                )}
                <div>
                  <p className="review-serif text-2xl font-medium">By difficulty</p>
                  <ul className="mt-3">
                    {LEVELS.map(({ value, label, holds }) => {
                      const list = stats.filter((stat) => holds(stat.difficulty));
                      return list.length > 0 && (
                        <li key={value} className="border-t border-border">
                          <button type="button" aria-pressed={activeFilter === value}
                            onClick={() => filterFromBreakdown(activeFilter === value ? null : value)}
                            className="review-type !min-h-[48px] !flex-row items-baseline !justify-between">
                            <span className="review-type-name">{label}</span>
                            <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground">{right(list)} of {list.length} right</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </section>

              <section aria-label="Question review" className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                  <h2 ref={questionHeading} tabIndex={-1} className="review-serif scroll-mt-24 text-2xl font-medium outline-none lg:scroll-mt-8">Question review</h2>
                  <label className="flex items-center gap-2 text-sm text-muted-foreground">
                    Sort by
                    <select
                      value={sortByTime ? 'time' : 'question'}
                      onChange={(event) => setSortByTime(event.currentTarget.value === 'time')}
                      className="min-h-11 rounded-xl border border-border bg-card px-3 font-medium text-foreground"
                    >
                      <option value="question">Question number</option>
                      <option value="time">Time spent</option>
                    </select>
                  </label>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <div role="group" aria-label="Filter questions" className="flex flex-wrap gap-2">
                    {outcomeFilters.map(({ value, label, count }) => (
                      <button key={label} type="button" className="review-filter"
                        aria-pressed={activeFilter === value}
                        onClick={() => setActiveFilter(value)}>
                        {label} <span className="tabular-nums">{count}</span>
                      </button>
                    ))}
                  </div>
                  {breakdownLabel && (
                    <button type="button" className="review-filter" data-clear=""
                      aria-label={`Clear filter: ${breakdownLabel}`}
                      onClick={() => {
                        setActiveFilter(null);
                        questionHeading.current?.focus({ preventScroll: true });
                      }}>
                      {breakdownLabel}<X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <p className="sr-only" aria-live="polite">{displayStats.length} of {stats.length} questions</p>

                {displayStats.length === 0 ? (
                  <p className="review-card mt-4 px-5 py-6 text-sm text-muted-foreground">No questions match this filter. Clear it to see all questions.</p>
                ) : (
                  <ul className="review-card mt-4 divide-y divide-border overflow-hidden">
                    {displayStats.map((stat) => (
                      <QuestionRow
                        key={stat.qid}
                        stat={stat}
                        scaleMs={timelineScaleMs}
                        targetMs={targetMsPerQuestion}
                        percentages={popularity?.[stat.qid.toUpperCase()]}
                        expanded={expandedRows.has(stat.qid)}
                        onToggle={() => toggleRow(stat.qid)}
                        onOpen={onReviewSection ? (trigger) => onReviewSection(stat.qid, trigger) : undefined}
                      />
                    ))}
                  </ul>
                )}
                {sectionClock && targetMsPerQuestion && (
                  <p className="mt-3 text-[13px] text-muted-foreground">
                    The thin line on each bar marks your pace: {formatClock(targetMsPerQuestion)} a question for{' '}
                    {formatClock(sectionClock.totalMs)}{sectionClock.label ? ` (${sectionClock.label})` : ''}.
                  </p>
                )}
              </section>
            </div>
          </>
        )}

        {!hasDetail && diagnosis}
      </div>
    </div>
  );
}

/** One question. The row opens it; the arrow shows what else was saved about it. */
function QuestionRow({ stat, scaleMs, targetMs, percentages, expanded, onToggle, onOpen }: {
  stat: SectionQuestionStat;
  scaleMs: number;
  targetMs: number | null;
  percentages?: Record<string, number>;
  expanded: boolean;
  onToggle: () => void;
  onOpen?: (trigger: HTMLElement) => void;
}) {
  const panel = React.useId();
  const answered = isAnswered(stat);
  const reviewed = stat.brAnswer && stat.brAnswer !== UNANSWERED && (stat.brChanged || stat.brRationale);
  const trail = (stat.answerTrail?.length ?? 0) > 1 ? stat.answerTrail! : [];
  const choices = completeChoices(percentages);
  const more = Boolean(reviewed || stat.brRationale || trail.length || choices);
  const notes = [
    `Level ${stat.difficulty}`,
    stat.answeredInOvertime && answered ? 'After time' : null,
    stat.switchCount > 0 ? (stat.switchCount === 1 ? 'Changed once' : `Changed ${stat.switchCount} times`) : null,
  ].filter((note): note is string => note !== null);

  return (
    <li>
      <div className="flex items-stretch">
        <button type="button" className="review-row"
          aria-expanded={onOpen ? undefined : expanded}
          onClick={(event) => (onOpen ? onOpen(event.currentTarget) : onToggle())}>
          <span className="review-row-number">
            Q{stat.qnum}
            {stat.flagged && <><Flag className="ml-1.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden /><span className="sr-only">, flagged</span></>}
          </span>{' '}
          <span className="review-row-type">
            <span className="font-medium">{stat.qtype}</span>{' '}
            <span className="mt-0.5 flex flex-wrap gap-x-2.5 text-[13px] text-muted-foreground">
              {notes.map((note) => <span key={note}>{note}</span>)}
            </span>
          </span>{' '}
          <span aria-hidden className="review-row-time">
            <AnswerTimeline stat={stat} scaleMs={scaleMs} targetMs={targetMs} />
          </span>
          <span className="review-row-clock">{answered || stat.timeMs > 0 ? formatClock(stat.timeMs) : '–'}</span>{' '}
          <span className="review-row-answer">
            {stat.initialCorrect
              ? <><Check className="h-4 w-4 review-right" aria-hidden /><span className="text-muted-foreground">{stat.initialAnswer}</span><span className="sr-only">, correct</span></>
              : <>
                {answered
                  ? <span className="review-letter review-letter-wrong">{stat.initialAnswer}</span>
                  : <span className="text-muted-foreground">Blank</span>}
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                <span className="sr-only">, missed; correct answer </span>
                <span className="font-semibold">{stat.correctAnswer}</span>
              </>}
          </span>
        </button>
        {more ? (
          <button type="button" className="review-row-more" aria-expanded={expanded} aria-controls={panel}
            aria-label={`More about question ${stat.qnum}`} onClick={onToggle}>
            <ChevronDown className={cn('h-4 w-4 transition-transform motion-reduce:transition-none', expanded && 'rotate-180')} aria-hidden />
          </button>
        ) : <span aria-hidden className="w-12 shrink-0" />}
      </div>
      <div id={panel} hidden={!expanded} className="space-y-4 px-4 pb-5 pt-1 text-sm sm:pl-[5.5rem] sm:pr-14">
        {trail.length > 0 && (
          <p><span className="text-muted-foreground">Your answers: </span>
            {trail.map((entry) => `${entry.answer} at ${formatClock(entry.atMs)}`).join(', then ')}</p>
        )}
        {reviewed && (
          <p>
            <span className="text-muted-foreground">Blind review: </span>
            {stat.brChanged ? `${answered ? stat.initialAnswer : 'Blank'} to ${stat.brAnswer}` : `Kept ${stat.brAnswer}`},{' '}
            <span className={stat.brCorrect ? 'review-right font-semibold' : 'review-wrong font-semibold'}>{stat.brCorrect ? 'right' : 'missed'}</span>
            {stat.brTimeMs ? <span className="tabular-nums text-muted-foreground"> · {formatClock(stat.brTimeMs)}</span> : null}
          </p>
        )}
        {stat.brRationale && (
          <p className="max-w-[66ch]"><span className="text-muted-foreground">What you wrote: </span>{stat.brRationale}</p>
        )}
        {choices && <TestTakers choices={choices} credited={stat.correctAnswer} />}
      </div>
    </li>
  );
}
