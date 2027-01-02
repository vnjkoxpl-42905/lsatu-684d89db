import * as React from 'react';
import DrillNotepad from '@/components/drill/DrillNotepad';
import QuestionFoot from '@/components/drill/question/QuestionFoot';
import QuestionPane from '@/components/drill/question/QuestionPane';
import QuestionScreen from '@/components/drill/question/QuestionScreen';
import QuestionTopBar from '@/components/drill/question/QuestionTopBar';
import { questionBank } from '@/lib/questionLoader';
import { QuestionTimer } from '@/lib/questionTimer';
import { LeaveBlindReviewDialog } from '@/components/drill/LeaveBlindReviewDialog';
import type { DrillSession, BlindReviewResult } from '@/types/drill';
import type { HighlightMode } from '@/lib/highlightUtils';
import { useQuestionHighlights } from '@/hooks/useQuestionHighlights';
import { NO_MORE_RECOMMENDATIONS, type BlindReviewRecommendation } from '@/lib/blindReviewRecommendations';

interface EnhancedBlindReviewProps {
  session: DrillSession;
  /**
   * Every question in the section, in order. All questions stay accessible
   * even when Next is set to skip to recommendations.
   */
  reviewQids: string[];
  /**
   * The flag and the cross-offs each question had when the section was
   * saved (B3). Blind review opens with both showing. The Actual tab shows
   * the cross-offs as the sitting left them; the BR tab starts from them, and
   * changes there stay in the review. Omitted: read from the session attempts.
   */
  sittingMarks?: ReadonlyArray<{ qid: string; flagged?: boolean; eliminations?: string[] }> | null;
  recommendations?: readonly BlindReviewRecommendation[];
  /** The timed answers stay closed until this review is finished, so there is no Actual tab. */
  sealed?: boolean;
  onComplete: (results: BlindReviewResult[]) => void;
  onBack: () => void;
}

interface SittingMarks {
  flagged: Set<string>;
  eliminations: Map<string, ReadonlySet<string>>;
}

/** The sitting's flags and cross-offs, from the saved stats or the live attempts. */
function readSittingMarks(
  session: DrillSession,
  saved: EnhancedBlindReviewProps['sittingMarks'],
): SittingMarks {
  const flagged = new Set<string>();
  const eliminations = new Map<string, ReadonlySet<string>>();
  const rows = saved && saved.length > 0
    ? saved
    : [...session.attempts.entries()].map(([qid, attempt]) => ({
        qid,
        flagged: attempt.brMarked,
        eliminations: attempt.eliminations,
      }));
  for (const row of rows) {
    if (row.flagged) flagged.add(row.qid);
    if (row.eliminations && row.eliminations.length > 0) {
      eliminations.set(row.qid, new Set(row.eliminations));
    }
  }
  return { flagged, eliminations };
}

export function EnhancedBlindReview({
  session,
  reviewQids,
  sittingMarks,
  recommendations = [],
  sealed = false,
  onComplete,
  onBack,
}: EnhancedBlindReviewProps) {
  // Read once: the sitting is finished, so its marks cannot change under us.
  const [sitting] = React.useState(() => readSittingMarks(session, sittingMarks));
  const recommendationByQid = new Map(recommendations.map(({ qid, reason }) => [qid, reason]));
  const [currentIndex, setCurrentIndex] = React.useState(() =>
    Math.max(0, reviewQids.findIndex((qid) => recommendationByQid.has(qid))),
  );
  const [skipToRecommended, setSkipToRecommended] = React.useState(true);
  const [brAnswers, setBrAnswers] = React.useState<Map<string, string>>(new Map());
  const [brRationales, setBrRationales] = React.useState<Map<string, string>>(new Map());
  // The BR pass starts from the sitting's cross-offs. Copies, so a change here
  // never reaches what the Actual tab shows.
  const [eliminatedAnswers, setEliminatedAnswers] = React.useState<Map<string, Set<string>>>(
    () => new Map([...sitting.eliminations].map(([qid, keys]) => [qid, new Set(keys)])),
  );
  const [highlightMode, setHighlightMode] = React.useState<HighlightMode>('none');
  // Same highlight behaviour as the section itself, including on the choices.
  const questionHighlights = useQuestionHighlights();
  // The flags from this sitting, not the flag list from every other day.
  const [flaggedQuestions, setFlaggedQuestions] = React.useState<Set<string>>(
    () => new Set(sitting.flagged),
  );
  const [jumpToInput, setJumpToInput] = React.useState('');
  /**
   * Which answer is on screen. `br` is the live second pass; `actual` is a
   * read-only look at what was chosen under the clock. Both are kept per
   * question, so the student can see what they are changing away from without
   * losing it. Resets to `br` on every question, because the review is the job.
   */
  const [answerTab, setAnswerTab] = React.useState<'actual' | 'br'>('br');
  const [searchTerm, setSearchTerm] = React.useState('');
  const [fontScale, setFontScale] = React.useState(1);
  const timerRef = React.useRef(new QuestionTimer());
  const [longPressTimer, setLongPressTimer] = React.useState<ReturnType<typeof setTimeout> | null>(null);

  const currentQid = reviewQids[currentIndex];
  const recommendedQids = new Set(reviewQids.filter((qid) => recommendationByQid.has(qid)));
  const recommendationCount = recommendedQids.size;
  const nextIndex = skipToRecommended && recommendationCount > 0
    ? reviewQids.findIndex((qid, index) => index > currentIndex && recommendedQids.has(qid))
    : currentIndex + 1;
  const hasNext = nextIndex >= 0 && nextIndex < reviewQids.length;
  const noMoreRecommended = nextIndex < 0 && currentIndex < reviewQids.length - 1;
  const currentQuestion = questionBank.getQuestion(currentQid);
  const previousAttempt = session.attempts.get(currentQid);
  const progress = ((currentIndex + 1) / reviewQids.length) * 100;

  const currentAnswer = brAnswers.get(currentQid) || '';
  const currentRationale = brRationales.get(currentQid) || '';

  const hasUnsavedWork = [...brAnswers.values()].some(Boolean) || [...brRationales.values()].some((text) => text.trim() !== '');
  const [confirmLeave, setConfirmLeave] = React.useState(false);
  React.useEffect(() => {
    if (!hasUnsavedWork) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsavedWork]);
  const leaveDialog = <LeaveBlindReviewDialog open={confirmLeave} onStay={() => setConfirmLeave(false)} onLeave={onBack} />;

  // Start timing when question changes
  React.useEffect(() => {
    timerRef.current.start(currentQid);
    
    return () => {
      timerRef.current.pause();
    };
  }, [currentIndex, currentQid]);

  const handleAnswerSelect = (answer: string) => {
    // Toggle behavior: clicking same answer deselects it
    const newAnswer = brAnswers.get(currentQid) === answer ? '' : answer;
    setBrAnswers(new Map(brAnswers.set(currentQid, newAnswer)));
    timerRef.current.recordAnswer(currentQid, newAnswer);
  };

  const handleRationaleChange = (rationale: string) => {
    setBrRationales(new Map(brRationales.set(currentQid, rationale)));
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      timerRef.current.pause();
      setCurrentIndex(currentIndex - 1);
    }
  };

  const handleNext = () => {
    if (hasNext) {
      timerRef.current.pause();
      setCurrentIndex(nextIndex);
    }
  };

  const handleJumpTo = () => {
    const num = parseInt(jumpToInput);
    if (num >= 1 && num <= reviewQids.length) {
      timerRef.current.pause();
      setCurrentIndex(num - 1);
      setJumpToInput('');
    }
  };

  const handleFinish = () => {
    timerRef.current.pause();
    
    const results: BlindReviewResult[] = reviewQids.map(qid => {
      const question = questionBank.getQuestion(qid);
      const previousAttempt = session.attempts.get(qid);
      const brAnswer = brAnswers.get(qid) || '';
      const brRationale = brRationales.get(qid) || '';
      const metrics = timerRef.current.getMetrics(qid);
      
      if (!question) return null;

      // Handle unanswered questions (no previous attempt)
      const preAnswer = previousAttempt?.selectedAnswer || '';
      const preCorrect = previousAttempt?.correct || false;

      // Untouched means the student read it again and let their answer stand,
      // so the question keeps the result it already had. Scoring it as wrong
      // because review collected no new letter is what made a blind review
      // read as a collapse rather than a second look.
      const brTouched = brAnswer !== '';

      return {
        qid,
        preAnswer,
        brAnswer,
        brRationale,
        brTimeMs: metrics.totalTimeMs,
        brTouched,
        brChanged: brTouched && brAnswer !== preAnswer,
        correct: brTouched ? brAnswer === question.correctAnswer : preCorrect,
        preCorrect,
        switchCount: metrics.answerSwitchCount,
        revisitCount: metrics.revisitCount,
      };
    }).filter(Boolean) as BlindReviewResult[];

    onComplete(results);
  };

  const handleEliminateAnswer = (answer: string) => {
    const qidEliminated = eliminatedAnswers.get(currentQid) || new Set<string>();
    const newQidEliminated = new Set(qidEliminated);
    
    if (newQidEliminated.has(answer)) {
      newQidEliminated.delete(answer);
    } else {
      newQidEliminated.add(answer);
      // Deselect if currently selected
      if (brAnswers.get(currentQid) === answer) {
        setBrAnswers(new Map(brAnswers.set(currentQid, '')));
        timerRef.current.recordAnswer(currentQid, '');
      }
    }
    
    setEliminatedAnswers(new Map(eliminatedAnswers.set(currentQid, newQidEliminated)));
  };

  // Flags here mark this review only. The student's bookmarks are never touched.
  const handleToggleFlag = () => {
    setFlaggedQuestions((prev) => {
      const next = new Set(prev);
      if (!next.delete(currentQid)) next.add(currentQid);
      return next;
    });
  };

  // The review is the job, so every question opens on the BR pass. Landing on
  // Actual would put a read-only screen in front of the work.
  React.useEffect(() => {
    setAnswerTab('br');
  }, [currentIndex]);

  const handleUndo = questionHighlights.undo;

  const handleLongPressStart = (answer: string) => {
    const timer = setTimeout(() => {
      handleEliminateAnswer(answer);
    }, 500); // 500ms for long press
    setLongPressTimer(timer);
  };

  const handleLongPressEnd = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      setLongPressTimer(null);
    }
  };

  const attemptedQids = new Set<string>();
  for (const qid of reviewQids) {
    if ((brAnswers.get(qid) || '') !== '') attemptedQids.add(qid);
  }

  // The section's own bar, minus the clock: blind review is untimed.
  const top = (
    <QuestionTopBar
      crumbs={[
        { label: 'Section complete', onClick: () => { if (hasUnsavedWork) setConfirmLeave(true); else onBack(); } },
        { label: `Blind review · Question ${currentIndex + 1} of ${reviewQids.length}` },
      ]}
      mode={highlightMode}
      setMode={setHighlightMode}
      search={searchTerm}
      setSearch={setSearchTerm}
      fontScale={fontScale}
      setFontScale={setFontScale}
      toolsDisabled={!currentQuestion}
      extraTools={<DrillNotepad />}
      finish={{ label: 'Submit blind review', onClick: handleFinish }}
    />
  );

  const foot = (
    <QuestionFoot
      numbers={{
        questionQueue: reviewQids,
        currentIndex,
        answeredQids: attemptedQids,
        flaggedQids: flaggedQuestions,
        recommendedQids,
        jumpEnabled: true,
        onJumpTo: (idx) => {
          timerRef.current.pause();
          setCurrentIndex(idx);
        },
      }}
      actions={[
        { label: 'Previous', ariaLabel: 'Previous question', disabled: currentIndex === 0, onClick: handlePrevious },
        { label: 'Next', ariaLabel: 'Next question', main: true, disabled: !hasNext, onClick: handleNext },
      ]}
    />
  );

  const secondLook = recommendationCount > 0 && (
    <div className="q-notice">
      <p>{recommendationCount} {recommendationCount === 1 ? 'question' : 'questions'} worth a second look.</p>
      <label>
        <input type="checkbox" checked={skipToRecommended} onChange={(event) => setSkipToRecommended(event.target.checked)} />
        Skip to recommended
      </label>
      {noMoreRecommended && <p role="status">{NO_MORE_RECOMMENDATIONS}</p>}
    </div>
  );

  if (!currentQuestion) {
    return (
      <QuestionScreen top={top} foot={foot}>
        {secondLook}
        <div className="q-wait">
          <h2 className="text-base font-semibold">Question text is no longer available.</h2>
          <p>
            You can skip past this retired question and keep your blind review moving.
            {!sealed && previousAttempt?.selectedAnswer
              ? ` Your timed answer (${previousAttempt.selectedAnswer}) stays saved.`
              : ''}
          </p>
          {hasNext ? (
            <button type="button" className="q-pill" data-main="true" onClick={handleNext}>Continue to next question</button>
          ) : (
            <button type="button" className="q-pill" data-main="true" onClick={handleFinish}>Submit blind review</button>
          )}
        </div>
        {leaveDialog}
      </QuestionScreen>
    );
  }

  const currentEliminated = eliminatedAnswers.get(currentQid) || new Set<string>();
  const isFlagged = flaggedQuestions.has(currentQid);
  const readOnly = answerTab === 'actual';

  return (
    <QuestionScreen top={top} foot={foot}>
      {secondLook}
      <QuestionPane
        key={currentQid}
        question={{
          qid: currentQuestion.qid,
          qnum: currentQuestion.qnum,
          stimulus: currentQuestion.stimulus,
          questionStem: currentQuestion.questionStem,
          answerChoices: currentQuestion.answerChoices,
        }}
        displayNumber={currentIndex + 1}
        reviewReason={recommendationByQid.get(currentQid)}
        selectedAnswer={readOnly ? previousAttempt?.selectedAnswer || '' : currentAnswer}
        eliminatedAnswers={
          readOnly ? new Set(sitting.eliminations.get(currentQid) ?? []) : currentEliminated
        }
        isFlagged={isFlagged}
        highlights={questionHighlights.highlightsFor(currentQid)}
        highlightMode={highlightMode}
        searchTerm={searchTerm}
        fontScale={fontScale}
        onAnswerSelect={(key) => !readOnly && handleAnswerSelect(key)}
        onEliminate={(key) => !readOnly && handleEliminateAnswer(key)}
        onToggleFlag={handleToggleFlag}
        onTextSelection={(regions) =>
          questionHighlights.applySelection(currentQid, highlightMode, regions)
        }
        onHighlightClick={(id) => {
          if (highlightMode === 'erase') questionHighlights.removeHighlight(currentQid, id);
        }}
        aboveChoices={<>
          {sealed && (
            <p className="q-aid">
              Your timed answers are saved and stay hidden until you submit. A question you leave blank here keeps the answer you had.
            </p>
          )}
          <div className="q-views">
            <div role="tablist" aria-label="Answer shown">
              {(sealed ? ['br'] as const : ['actual', 'br'] as const).map((tab) => (
                <button key={tab} type="button" role="tab" aria-selected={answerTab === tab} onClick={() => setAnswerTab(tab)}>
                  {tab === 'actual' ? 'Actual' : 'BR'}
                </button>
              ))}
            </div>
            <span>
              {readOnly
                ? previousAttempt?.selectedAnswer
                  ? `You chose ${previousAttempt.selectedAnswer} under the clock`
                  : 'You left this one blank'
                : currentAnswer
                  ? `Reviewed answer: ${currentAnswer}`
                  : 'No change yet'}
            </span>
          </div>
        </>}
      />

      {/* Why this answer. The second pass is only worth reading back if she
          says what changed her mind, so the line rides directly under the
          question. Read-only when looking at the timed attempt. */}
      <div className="q-why">
        <label htmlFor="br-rationale">Your rationale</label>
        <input
          id="br-rationale"
          type="text"
          value={readOnly ? '' : currentRationale}
          disabled={readOnly}
          onChange={(e) => handleRationaleChange(e.target.value)}
          placeholder="Why this answer?"
        />
      </div>
      {leaveDialog}
    </QuestionScreen>
  );
}
