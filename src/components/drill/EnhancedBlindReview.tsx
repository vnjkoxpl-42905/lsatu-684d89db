import * as React from 'react';
import OfficialDrillFrame from '@/components/drill/official/OfficialDrillFrame';
import OfficialDrillToolbar from '@/components/drill/official/OfficialDrillToolbar';
import OfficialQuestionPane from '@/components/drill/official/OfficialQuestionPane';
import OfficialAnswerNavigator from '@/components/drill/official/OfficialAnswerNavigator';
import { questionBank } from '@/lib/questionLoader';
import { cn } from '@/lib/utils';
import { QuestionTimer } from '@/lib/questionTimer';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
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
  onComplete,
  onBack,
}: EnhancedBlindReviewProps) {
  const { user } = useAuth();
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

  const handleToggleFlag = async () => {
    if (!user || !currentQuestion) return;
    
    const isCurrentlyFlagged = flaggedQuestions.has(currentQid);
    
    // Check the returned { error } (supabase-js never throws on a DB failure)
    // and only update local flag state after a confirmed write; toast on error.
    try {
      if (isCurrentlyFlagged) {
        const { error } = await supabase
          .from('flagged_questions')
          .delete()
          .eq('qid', currentQid)
          .eq('user_id', user.id);
        if (error) throw error;

        setFlaggedQuestions(prev => {
          const next = new Set(prev);
          next.delete(currentQid);
          return next;
        });
      } else {
        // The flag list may already hold this question from another day; the
        // table has no unique key, so look before adding a second row.
        const { data: existing, error: lookupError } = await supabase
          .from('flagged_questions')
          .select('qid')
          .eq('user_id', user.id)
          .eq('qid', currentQid)
          .limit(1);
        if (lookupError) throw lookupError;
        const { error } = (existing ?? []).length > 0 ? { error: null } : await supabase
          .from('flagged_questions')
          .insert({
            qid: currentQid,
            user_id: user.id,
            pt: currentQuestion.pt,
            section: currentQuestion.section,
            qnum: currentQuestion.qnum,
            qtype: currentQuestion.qtype,
            level: currentQuestion.difficulty,
            class_id: user.user_metadata?.class_id || user.id,
          });
        if (error) throw error;

        setFlaggedQuestions(prev => new Set([...prev, currentQid]));
      }
    } catch (err) {
      console.error('Error toggling flag:', err);
      toast.error('Could not update flag');
    }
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

  const headerNode = (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 w-full text-[14px]">
      <nav aria-label="Breadcrumb" className="flex min-w-0 basis-full flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] leading-tight md:flex-1 md:flex-nowrap md:text-[15px]">
        <button
          type="button"
          onClick={onBack}
          className="shrink-0 text-blue-700 hover:text-blue-800 font-semibold transition-colors"
        >
          Section complete
        </button>
        <span aria-hidden className="hidden text-slate-300 md:inline">/</span>
        <span className="whitespace-nowrap text-[#7f1d1d] font-semibold" aria-current="page">
          Blind Review · <span className="sr-only md:not-sr-only">Question </span>{currentIndex + 1} of {reviewQids.length}
        </span>
      </nav>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleFinish}
          className="rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-300 text-blue-900 px-3 sm:px-5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors"
        >
          Submit blind review
        </button>
      </div>
    </div>
  );

  const navigatorNode = (
    <OfficialAnswerNavigator
      questionQueue={reviewQids}
      currentIndex={currentIndex}
      attemptedQids={attemptedQids}
      flaggedQids={flaggedQuestions}
      recommendedQids={recommendationCount > 0 ? recommendedQids : undefined}
      aboveNavigation={recommendationCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pt-2 text-[13px] text-slate-700 sm:px-6">
          <p>{recommendationCount} {recommendationCount === 1 ? 'question' : 'questions'} worth a second look.</p>
          <label className="inline-flex min-h-8 cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={skipToRecommended}
              onChange={(event) => setSkipToRecommended(event.target.checked)}
              className="size-4 accent-[#8a6f3e]"
            />
            Skip to recommended
          </label>
          {noMoreRecommended && (
            <p role="status" className="basis-full text-pretty text-right text-xs">{NO_MORE_RECOMMENDATIONS}</p>
          )}
        </div>
      )}
      jumpEnabled
      showQuestionList
      prevDisabled={currentIndex === 0}
      nextDisabled={!hasNext}
      onJumpTo={(idx) => {
        timerRef.current.pause();
        setCurrentIndex(idx);
      }}
      onPrev={handlePrevious}
      onNext={handleNext}
    />
  );

  if (!currentQuestion) {
    return (
      <OfficialDrillFrame header={headerNode}>
        <div className="flex-1 flex items-center justify-center p-6 bg-white">
          <div className="max-w-md w-full rounded-lg border border-slate-200 bg-slate-50 p-6 text-center space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Question text is no longer available.
            </h2>
            <p className="text-sm text-slate-600">
              You can skip past this retired question and keep your blind review moving.
              {previousAttempt?.selectedAnswer
                ? ` Your timed answer (${previousAttempt.selectedAnswer}) stays saved.`
                : ''}
            </p>
            <div className="pt-2 flex items-center justify-center gap-2">
              {hasNext ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="rounded-md bg-blue-700 hover:bg-blue-800 px-4 py-2 text-sm font-medium text-white transition-colors"
                >
                  Continue to next question
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinish}
                  className="rounded-md bg-blue-700 hover:bg-blue-800 px-4 py-2 text-sm font-medium text-white transition-colors"
                >
                  Submit blind review
                </button>
              )}
            </div>
          </div>
        </div>
        {navigatorNode}
      </OfficialDrillFrame>
    );
  }

  const currentEliminated = eliminatedAnswers.get(currentQid) || new Set<string>();
  const isFlagged = flaggedQuestions.has(currentQid);
  const readOnly = answerTab === 'actual';

  return (
    <OfficialDrillFrame header={headerNode}>
      {/* Same toolbar as the section, minus the clock. A blind review is
          untimed, so there is no timer to show and none is passed. */}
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
        aboveChoices={
          <div className="flex items-center gap-1 border-b border-slate-200">
            {(['actual', 'br'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={answerTab === tab}
                onClick={() => setAnswerTab(tab)}
                className={cn(
                  '-mb-px border-b-2 px-3 py-2 text-[14px] font-semibold transition-colors',
                  answerTab === tab
                    ? 'border-[#7f1d1d] text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900',
                )}
              >
                {tab === 'actual' ? 'Actual' : 'BR'}
              </button>
            ))}
            <span className="ml-auto flex items-center gap-3 text-[13px] text-slate-500">
              <span>
                {readOnly
                  ? previousAttempt?.selectedAnswer
                    ? `You chose ${previousAttempt.selectedAnswer} under the clock`
                    : 'You left this one blank'
                  : currentAnswer
                    ? `Reviewed answer: ${currentAnswer}`
                    : 'No change yet'}
              </span>
            </span>
          </div>
        }
      />

      {/* Why this answer. The second pass is only worth reading back if she
          says what changed her mind, so the box rides directly under the
          choices. Read-only when looking at the timed attempt. */}
      <div className="px-4 py-3 border-t border-slate-200 bg-white">
        <label
          htmlFor="br-rationale"
          className="block text-[13px] font-semibold text-slate-700 mb-1.5"
        >
          Your rationale
        </label>
        <input
          id="br-rationale"
          type="text"
          value={readOnly ? '' : currentRationale}
          disabled={readOnly}
          onChange={(e) => handleRationaleChange(e.target.value)}
          placeholder="Why this answer?"
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-[14px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#7f1d1d]/30 disabled:bg-slate-50 disabled:text-slate-400"
        />
      </div>



      {navigatorNode}
    </OfficialDrillFrame>
  );
}
