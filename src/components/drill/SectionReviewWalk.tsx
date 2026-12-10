/**
 * Walking a finished section, read-only.
 *
 * Until now the only way to see the teaching for a question you had just sat
 * was to open the row on Section Results and press "Review this question",
 * which navigates to `/drill` as a fresh single-question type-drill. The
 * question is served again, must be ANSWERED again before anything is
 * revealed, and the re-attempt lands in the student's attempt history as
 * another row. One question at a time, and the record of the sitting gets
 * dirtier every time they review it.
 *
 * The content was never the problem — `lr_answer_choices` carries a trap tag
 * and a student percentage on all 18,855 of them, and `InlineChoiceExplanation`
 * has always rendered both. What was missing was a way to READ the section
 * back.
 *
 * So this is the same exam chrome the section and the blind review already run
 * in — `OfficialDrillFrame` / `OfficialDrillToolbar` / `OfficialQuestionPane` /
 * `OfficialAnswerNavigator` — with temporary study marks. The sitting stays read-only.
 *
 * Three tabs, which is the whole idea:
 *   Clean   the question with no answer marked, the way it looked on test day
 *   Actual  what was chosen under the clock
 *   BR      the blind review answer, present only when a review was actually sat
 *
 * `Show answers` is off by default and reveals the correct answer together with
 * the per-choice explanations. Off-by-default matters: the most useful thing a
 * student can do with a finished section is re-read a question cold and catch
 * their own error before being told it.
 */

import * as React from 'react';
import OfficialDrillFrame from '@/components/drill/official/OfficialDrillFrame';
import OfficialDrillToolbar from '@/components/drill/official/OfficialDrillToolbar';
import OfficialQuestionPane from '@/components/drill/official/OfficialQuestionPane';
import OfficialAnswerNavigator from '@/components/drill/official/OfficialAnswerNavigator';
import { type InlineChoiceNotes } from '@/components/drill/official/InlineChoiceExplanation';
import { useLrExplanation, type LrStyleKey } from '@/hooks/useLrExplanation';
import ArgumentBreakdown from '@/components/drill/official/ArgumentBreakdown';
import { questionBank } from '@/lib/questionLoader';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import type { DrillSession, BlindReviewResult } from '@/types/drill';
import type { HighlightMode } from '@/lib/highlightUtils';
import { useQuestionHighlights } from '@/hooks/useQuestionHighlights';
import { UNANSWERED, type SectionQuestionStat } from '@/lib/sectionHistorySave';

export type ReviewTab = 'clean' | 'actual' | 'br';

/** All the walk reads from a sitting: the order, and what was picked. */
export interface ReviewWalkSession {
  questionQueue: DrillSession['questionQueue'];
  attempts: Map<string, { selectedAnswer?: string | null }>;
}

interface Props {
  session: ReviewWalkSession;
  /** Present only when a blind review was actually sat. Gates the BR tab. */
  brResults?: BlindReviewResult[] | null;
  onBack: () => void;
  /** Breadcrumb text for onBack. */
  backLabel?: string;
  /** Question to open on. Follows later changes, e.g. browser back. */
  initialIndex?: number;
  initialTab?: ReviewTab;
  notepadEnabled?: boolean;
  /** Told whenever the open question changes, so a page can keep it in its URL. */
  onIndexChange?: (index: number) => void;
  /**
   * 'drill' is the finished-drill review (7Sage's tester shape): every choice
   * has its own note toggle from the start, Show analysis sits under the
   * stimulus, and the switch reads "Show correct". 'section' (default) keeps
   * the timed-section behaviour, where notes arrive only with Show answers.
   */
  variant?: 'section' | 'drill';
  /** Extra header controls for the open question, e.g. Notes and Bookmark. */
  headerExtras?: (qid: string) => React.ReactNode;
  /**
   * Credited answer per qid saved when the section was sat. When provided, the
   * walk grades against this map instead of the current question bank's key.
   */
  savedCorrectAnswers?: Record<string, string>;
  /** Saved per-question outcomes so missing bank questions still show their saved record. */
  savedStatsByQid?: Record<string, SectionQuestionStat>;
  /** Number each question as its section did, not by its place in the queue. */
  useQuestionNumbers?: boolean;
  /**
   * For a page that brings its own header and step buttons: the question only,
   * no exam frame or question strip, always on `initialIndex`. Every choice
   * shows its tag and share, and the pick and the credited answer start
   * explained. Try again hides all of it until the student asks.
   */
  bare?: boolean;
  /** Names the saved first answer, for a reader who did not give it. */
  pickLabel?: string;
  /** Shows a saved flag as a mark instead of a button. */
  flagReadOnly?: boolean;
  /** With bare: false while Try again hides the answer, so the page around it can too. */
  onAnswerShownChange?: (shown: boolean) => void;
}

/** Which tabs this section can offer. BR appears only if a review happened. */
export function reviewTabsFor(brResults?: BlindReviewResult[] | null): ReviewTab[] {
  const hasBr = Array.isArray(brResults) && brResults.length > 0;
  return hasBr ? ['clean', 'actual', 'br'] : ['clean', 'actual'];
}

const TAB_LABELS: Record<ReviewTab, string> = {
  clean: 'Clean',
  actual: 'Actual',
  br: 'BR',
};

/** The same three views, worded for the bare walk. */
const BARE_TAB_LABELS: Record<ReviewTab, string> = {
  actual: 'First answer',
  br: 'Blind review',
  clean: 'Try again',
};

export default function SectionReviewWalk({ session, brResults, onBack, backLabel = 'Section results', initialIndex, initialTab = 'clean', notepadEnabled, onIndexChange, variant = 'section', headerExtras, savedCorrectAnswers, savedStatsByQid, useQuestionNumbers = false, bare = false, pickLabel = 'Your answer', flagReadOnly = false, onAnswerShownChange }: Props) {
  const drillVariant = variant === 'drill';
  const [analysisOpen, setAnalysisOpen] = React.useState(false);
  const [analysisStyle, setAnalysisStyle] = React.useState<LrStyleKey | null>(null);
  const qids = session.questionQueue;
  const [ownIndex, setCurrentIndex] = React.useState(initialIndex ?? 0);
  // Bare reads the prop directly, so stepping never shows the last question for a frame.
  const currentIndex = bare ? initialIndex ?? 0 : ownIndex;
  React.useEffect(() => {
    if (initialIndex !== undefined) setCurrentIndex(initialIndex);
  }, [initialIndex]);
  const onIndexChangeRef = React.useRef(onIndexChange);
  onIndexChangeRef.current = onIndexChange;
  React.useEffect(() => {
    onIndexChangeRef.current?.(currentIndex);
  }, [currentIndex]);
  const [tab, setTab] = React.useState<ReviewTab>(initialTab);
  const [showAnswers, setShowAnswers] = React.useState(false);
  // Clean is for re-trying a question cold. A click marks a fresh pick here,
  // on this screen only: it is never written, so the record of the sitting
  // can't change.
  const [freshPicks, setFreshPicks] = React.useState<Record<string, string>>({});
  const [eliminatedByQid, setEliminatedByQid] = React.useState<Map<string, Set<string>>>(new Map());
  const [highlightMode, setHighlightMode] = React.useState<HighlightMode>('none');
  const questionHighlights = useQuestionHighlights();
  const [searchTerm, setSearchTerm] = React.useState('');
  const [fontScale, setFontScale] = React.useState(1);

  const tabs = React.useMemo(() => reviewTabsFor(brResults), [brResults]);

  const currentQid = qids[currentIndex];
  // Bare only. Kept with its question, so stepping lands on the saved answer.
  const [bareView, setBareView] = React.useState<{ qid: string; tab: ReviewTab; answer: boolean } | null>(null);
  const bareTab = bareView?.qid === currentQid ? bareView.tab : 'actual';
  const bareRevealed = bareTab !== 'clean' || (bareView?.qid === currentQid && bareView.answer);
  // Forget it on the way out, so coming back starts on the saved answer too.
  React.useEffect(() => () => setBareView(null), [currentQid]);
  const onAnswerShownRef = React.useRef(onAnswerShownChange);
  onAnswerShownRef.current = onAnswerShownChange;
  React.useLayoutEffect(() => { onAnswerShownRef.current?.(bareRevealed); }, [bareRevealed, currentQid]);
  const question = questionBank.getQuestion(currentQid);
  const attempt = session.attempts.get(currentQid);
  const brResult = brResults?.find((b) => b.qid === currentQid);

  const { data: explanation } = useLrExplanation(
    {
      pt: question?.pt ?? null,
      section: question?.section ?? null,
      questionNumber: question?.qnum ?? null,
    },
    // Only fetched once the student asks to see answers. A review walk taken
    // cold should not be quietly pulling the answer down in the background.
    // The bare walk opens on the saved answer and its notes.
    showAnswers || drillVariant || bare,
  );
  React.useEffect(() => { setAnalysisOpen(false); }, [currentQid]);

  /**
   * Per-letter tag, percentage and prose. Tags and percentages are real source
   * data and survive on questions with no authored prose, so a letter with a
   * percentage but no note still renders the percentage.
   */
  const inlineNotes = React.useMemo<InlineChoiceNotes | null>(() => {
    if (!explanation) return null;
    const style = explanation.styles[0] ?? null;
    const map: InlineChoiceNotes = {};
    for (const choice of explanation.choices) {
      map[choice.letter] = {
        tag: choice.tag,
        studentPercent: choice.studentPercent,
        note: style?.notesByLetter[choice.letter] ?? null,
      };
    }
    return map;
  }, [explanation]);

  // Which answer the pane shows. Clean marks nothing: the point of that tab is
  // the question without the memory of what you picked.
  const shownAnswer =
    tab === 'actual'
      ? attempt?.selectedAnswer || ''
      : tab === 'br'
        ? brResult?.brAnswer || ''
        : freshPicks[currentQid] ?? '';

  const answeredQids = React.useMemo(() => {
    const set = new Set<string>();
    for (const qid of qids) {
      if (session.attempts.get(qid)?.selectedAnswer) set.add(qid);
    }
    return set;
  }, [qids, session]);

  const savedStat = savedStatsByQid?.[currentQid];
  const effectiveCorrectAnswer =
    savedCorrectAnswers?.[currentQid] ?? savedStat?.correctAnswer ?? question?.correctAnswer ?? '';

  if (!question && bare) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-10">
        <div className="mx-auto max-w-2xl text-slate-900">
          <p className="text-lg font-semibold">Question text is no longer available.</p>
          <p className="mt-2 text-sm text-slate-600">This question has left the question bank. The result above is the one saved from this sitting.</p>
        </div>
      </div>
    );
  }

  if (!question) {
    return (
      <OfficialDrillFrame
        notepadEnabled={notepadEnabled}
        header={
          <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[14px]">
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 flex-1 items-center gap-2 truncate text-[15px]"
            >
              <button
                type="button"
                onClick={onBack}
                className="font-semibold text-blue-700 transition-colors hover:text-blue-800"
              >
                {backLabel}
              </button>
              <span aria-hidden className="text-slate-300">/</span>
              <span className="font-semibold text-slate-900" aria-current="page">
                Review · Question {currentIndex + 1} of {qids.length}
              </span>
            </nav>
            <label className="flex shrink-0 cursor-pointer items-center gap-2 text-[13px] font-medium text-slate-700">
              <Switch
                checked={showAnswers}
                onCheckedChange={setShowAnswers}
                aria-label={drillVariant ? 'Show correct' : 'Show answers'}
              />
              {drillVariant ? 'Show correct' : 'Show answers'}
            </label>
          </div>
        }
      >
        <div className="mx-auto my-8 max-w-2xl rounded-xl border border-slate-200 bg-white p-6 space-y-4 text-slate-900">
          <p className="text-base font-semibold">Question text is no longer available.</p>
          <p className="text-sm text-slate-600">
            This question is no longer in the current question bank. Your saved result from this sitting is shown below.
          </p>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-sm">
            {savedStat ? (
              <>
                <p>
                  First answer:{' '}
                  <strong>
                    {savedStat.initialAnswer === UNANSWERED ? 'Blank' : savedStat.initialAnswer}
                  </strong>
                  {savedStat.initialAnswer !== UNANSWERED && (
                    <span> · {savedStat.initialCorrect ? 'Correct' : 'Missed'}</span>
                  )}
                </p>
                {brResult?.brAnswer && (
                  <p>
                    Blind review answer: <strong>{brResult.brAnswer}</strong>
                  </p>
                )}
                {showAnswers && effectiveCorrectAnswer && (
                  <p>
                    Saved credited answer: <strong>{effectiveCorrectAnswer}</strong>
                  </p>
                )}
              </>
            ) : (
              <>
                <p>
                  First answer: <strong>{attempt?.selectedAnswer || 'Blank'}</strong>
                </p>
                {showAnswers && effectiveCorrectAnswer && (
                  <p>
                    Saved credited answer: <strong>{effectiveCorrectAnswer}</strong>
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        <OfficialAnswerNavigator
          questionQueue={qids}
          currentIndex={currentIndex}
          attemptedQids={answeredQids}
          jumpEnabled
          showQuestionList
          prevDisabled={currentIndex === 0}
          nextDisabled={currentIndex >= qids.length - 1}
          onJumpTo={setCurrentIndex}
          onPrev={() => setCurrentIndex((i) => Math.max(0, i - 1))}
          onNext={() => setCurrentIndex((i) => Math.min(qids.length - 1, i + 1))}
        />
      </OfficialDrillFrame>
    );
  }

  const noop = () => {};
  const pickFresh = (letter: string) => setFreshPicks((prev) => {
    const next = { ...prev };
    if (next[currentQid] === letter) delete next[currentQid];
    else next[currentQid] = letter;
    return next;
  });
  const toggleEliminated = (letter: string) => setEliminatedByQid((prev) => {
    const eliminated = new Set(prev.get(currentQid));
    if (eliminated.has(letter)) eliminated.delete(letter);
    else eliminated.add(letter);
    return new Map(prev).set(currentQid, eliminated);
  });

  if (bare) {
    const pick = bareTab === 'actual' ? attempt?.selectedAnswer || ''
      : bareTab === 'br' ? brResult?.brAnswer || '' : freshPicks[currentQid] ?? '';
    const bareTabs: ReviewTab[] = brResult?.brAnswer ? ['actual', 'br', 'clean'] : ['actual', 'clean'];
    return (
      <>
        <div className="review-toolbar hidden shrink-0 lg:block">
          <OfficialDrillToolbar
            highlightMode={highlightMode}
            setHighlightMode={setHighlightMode}
            timerLabel=""
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            fontScale={fontScale}
            setFontScale={setFontScale}
          />
        </div>
        <OfficialQuestionPane
          // A new question starts at its top, in both columns.
          key={question.qid}
          question={{
            qid: question.qid,
            qnum: question.qnum,
            stimulus: question.stimulus,
            questionStem: question.questionStem,
            answerChoices: question.answerChoices,
          }}
          displayNumber={(useQuestionNumbers && (savedStat?.qnum || question.qnum)) || currentIndex + 1}
          selectedAnswer={pick}
          // Cross-outs belong to the try, not to the saved answers or the answer key.
          eliminatedAnswers={(!bareRevealed && eliminatedByQid.get(currentQid)) || new Set<string>()}
          isFlagged={savedStat?.flagged === true}
          flagReadOnly
          stackedScroll
          answerRevealed={bareRevealed}
          correctAnswer={effectiveCorrectAnswer}
          inlineNotes={bareRevealed ? inlineNotes : null}
          choiceNoteExpanders
          initialOpenLetters={[effectiveCorrectAnswer, pick].filter(Boolean)}
          pickLabel={bareTab === 'actual' ? pickLabel : bareTab === 'br' ? 'Blind review answer' : 'Your new answer'}
          belowStimulus={!bareRevealed || explanation === undefined ? undefined
            // Some questions have choice notes and no breakdown.
            : explanation?.hasAuthored ? explanation.styles.some((s) => s.steps.length > 0) && (
              <ArgumentBreakdown
                labelled
                data={explanation}
                activeStyle={analysisStyle}
                onStyleChange={setAnalysisStyle}
                fontScale={fontScale}
                open={analysisOpen}
                onToggle={() => setAnalysisOpen((v) => !v)}
              />
            ) : (
              <p className="border-t border-slate-200 pt-3 text-sm text-slate-600">No written explanation for this question yet.</p>
            )}
          highlights={questionHighlights.highlightsFor(question.qid)}
          highlightMode={highlightMode}
          searchTerm={searchTerm}
          fontScale={fontScale}
          onAnswerSelect={(letter) => { if (bareTab === 'clean') pickFresh(letter); }}
          onEliminate={toggleEliminated}
          onToggleFlag={noop}
          onTextSelection={(regions) => questionHighlights.applySelection(question.qid, highlightMode, regions)}
          onHighlightClick={(id) => {
            if (highlightMode === 'erase') questionHighlights.removeHighlight(question.qid, id);
          }}
          aboveChoices={
            <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-slate-200">
              <div role="group" aria-label="Answer shown" className="flex">
                {bareTabs.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={bareTab === t}
                    onClick={() => setBareView({ qid: currentQid, tab: t, answer: false })}
                    className={cn(
                      '-mb-px min-h-11 border-b-2 px-3 text-sm font-semibold transition-colors',
                      bareTab === t
                        ? 'border-slate-900 text-slate-900'
                        : 'border-transparent text-slate-600 hover:text-slate-900',
                    )}
                  >
                    {BARE_TAB_LABELS[t]}
                  </button>
                ))}
              </div>
              {bareTab === 'clean' && (
                <button
                  type="button"
                  onClick={() => setBareView({ qid: currentQid, tab: 'clean', answer: !bareRevealed })}
                  className="min-h-11 px-1 text-sm font-semibold text-slate-900 underline underline-offset-4 hover:no-underline"
                >
                  {bareRevealed ? 'Hide answer' : 'Show answer'}
                </button>
              )}
            </div>
          }
        />
      </>
    );
  }

  return (
    <OfficialDrillFrame
      notepadEnabled={notepadEnabled}
      header={
        <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[14px]">
          <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 flex-1 items-center gap-2 truncate text-[15px]"
          >
            <button
              type="button"
              onClick={onBack}
              className="font-semibold text-blue-700 transition-colors hover:text-blue-800"
            >
              {backLabel}
            </button>
            <span aria-hidden className="text-slate-300">
              /
            </span>
            <span className="font-semibold text-slate-900" aria-current="page">
              Review · Question {currentIndex + 1} of {qids.length}
            </span>
          </nav>

          {/* A switch, not a checkbox. A bare checkbox renders here as a solid
              dark square with no accent colour, so OFF reads as ON — the one
              thing this control must never do. */}
          {headerExtras && <div className="flex shrink-0 items-center gap-1">{headerExtras(currentQid)}</div>}
          <label className="flex shrink-0 cursor-pointer items-center gap-2 text-[13px] font-medium text-slate-700">
            <Switch
              checked={showAnswers}
              onCheckedChange={setShowAnswers}
              aria-label={drillVariant ? 'Show correct' : 'Show answers'}
            />
            {drillVariant ? 'Show correct' : 'Show answers'}
          </label>
        </div>
      }
    >
      {/* The section's toolbar without the clock. Nothing here is timed. */}
      <OfficialDrillToolbar
        highlightMode={highlightMode}
        setHighlightMode={setHighlightMode}
        timerLabel=""
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        fontScale={fontScale}
        setFontScale={setFontScale}
      />

      <OfficialQuestionPane
        question={{
          qid: question.qid,
          qnum: question.qnum,
          stimulus: question.stimulus,
          questionStem: question.questionStem,
          answerChoices: question.answerChoices,
        }}
        displayNumber={(useQuestionNumbers && (savedStat?.qnum || question.qnum)) || currentIndex + 1}
        selectedAnswer={shownAnswer}
        eliminatedAnswers={eliminatedByQid.get(currentQid) ?? new Set<string>()}
        isFlagged={savedStat?.flagged === true}
        answerRevealed={showAnswers}
        correctAnswer={effectiveCorrectAnswer}
        inlineNotes={showAnswers || drillVariant ? inlineNotes : null}
        choiceNoteExpanders={drillVariant}
        choiceNotesHiddenUntilOpen={drillVariant}
        belowStimulus={drillVariant ? (
          <ArgumentBreakdown
            data={explanation ?? null}
            activeStyle={analysisStyle}
            onStyleChange={setAnalysisStyle}
            fontScale={fontScale}
            open={analysisOpen}
            onToggle={() => setAnalysisOpen((v) => !v)}
          />
        ) : undefined}
        highlights={questionHighlights.highlightsFor(question.qid)}
        highlightMode={highlightMode}
        searchTerm={searchTerm}
        fontScale={fontScale}
        // Every input that touches the record is inert. This screen reads a
        // sitting that is already over; it must not be able to change what
        // the record says happened. Fresh picks, cross-outs, and highlights
        // are temporary marks for this review.
        onAnswerSelect={(letter) => {
          if (tab === 'clean') pickFresh(letter);
        }}
        onEliminate={toggleEliminated}
        flagReadOnly={flagReadOnly}
        pickLabel={tab === 'actual' ? pickLabel : undefined}
        onToggleFlag={noop}
        onTextSelection={(regions) =>
          questionHighlights.applySelection(question.qid, highlightMode, regions)
        }
        onHighlightClick={(id) => {
          if (highlightMode === 'erase') questionHighlights.removeHighlight(question.qid, id);
        }}
        aboveChoices={
          <div className="space-y-1.5">
            {savedCorrectAnswers && (
              <p className="text-[12px] text-slate-500">
                Current question wording. Graded from the credited answer saved with this section.
              </p>
            )}
            <div className="flex items-center gap-1 border-b border-slate-200">
              {tabs.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={cn(
                    '-mb-px border-b-2 px-3 py-2 text-[14px] font-semibold transition-colors',
                    tab === t
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900',
                  )}
                >
                  {TAB_LABELS[t]}
                </button>
              ))}
              <span className="ml-auto text-[13px] text-slate-500">
                {tab === 'clean'
                  ? freshPicks[currentQid]
                    ? `Fresh pick: ${freshPicks[currentQid]} · not saved`
                    : 'Pick an answer to re-try it cold'
                  : tab === 'actual'
                    ? attempt?.selectedAnswer
                      ? `First answer: ${attempt.selectedAnswer}`
                      : pickLabel === 'Your answer' ? 'You left this one blank' : 'Left blank'
                    : brResult?.brAnswer
                      ? `Blind review: ${brResult.brAnswer}`
                      : 'Not revisited in blind review'}
              </span>
            </div>
          </div>
        }
      />

      <OfficialAnswerNavigator
        questionQueue={qids}
        currentIndex={currentIndex}
        attemptedQids={answeredQids}
        jumpEnabled
        showQuestionList
        prevDisabled={currentIndex === 0}
        nextDisabled={currentIndex >= qids.length - 1}
        onJumpTo={setCurrentIndex}
        onPrev={() => setCurrentIndex((i) => Math.max(0, i - 1))}
        onNext={() => setCurrentIndex((i) => Math.min(qids.length - 1, i + 1))}
      />
    </OfficialDrillFrame>
  );
}
