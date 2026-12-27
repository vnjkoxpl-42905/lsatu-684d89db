import * as React from 'react';
import { ChevronLeft, ChevronRight, Flag, LayoutGrid } from 'lucide-react';
import { QuestionNumbers } from '@/components/drill/question/QuestionFoot';
import type { RcPagerEntry } from '../lib/rcSession';

/** m:ss, counting past an hour as minutes rather than adding an hour field. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ pager */

/** Spoken suffix for each pill verdict, so screen readers get the status too. */
const PILL_STATUS_LABEL: Record<'correct' | 'incorrect' | 'answered' | 'unanswered', string> = {
  correct: ', correct',
  incorrect: ', incorrect',
  answered: ', answered',
  unanswered: ', unanswered',
};

/** The word each overview row shows under its question number. */
const OVERVIEW_WORD: Record<'correct' | 'incorrect' | 'answered' | 'unanswered', string> = {
  correct: 'Correct', incorrect: 'Incorrect', answered: 'Answered', unanswered: 'Not answered',
};

interface PagerProps {
  entries: RcPagerEntry[];
  currentIndex: number;
  /** A verdict only once the drill has revealed the answer. It is drawn as a glyph and spoken, never colour alone. */
  pillStatus: (entry: RcPagerEntry) => 'correct' | 'incorrect' | 'answered' | 'unanswered';
  isFlagged: (entry: RcPagerEntry) => boolean;
  onNavigate: (index: number) => void;
  onPrev: () => void;
  onNext: () => void;
  canPrev: boolean;
  canNext: boolean;
}

/**
 * The Reading Comprehension drill's own way through a set: an overview that
 * names every question by its PrepTest, section and passage, the question
 * numbers in passage groups, and a step back or forward.
 */
export function RcPager({ entries, currentIndex, pillStatus, isFlagged, onNavigate, onPrev, onNext, canPrev, canNext }: PagerProps) {
  const questions = entries.filter((entry) => entry.kind === 'question');
  const answered = questions.filter((entry) => pillStatus(entry) !== 'unanswered');
  const flagged = questions.filter((entry) => isFlagged(entry));
  const passages = Array.from(new Set(questions.map((entry) => entry.passageId)), (passageId) => {
    const group = questions.filter((entry) => entry.passageId === passageId);
    return { passageId, group, label: group[0]?.passageLabel ?? `Passage ${passageId}` };
  });
  const nameOf = (entry: RcPagerEntry) => {
    const place = `${entry.label} of ${questions.length}`;
    return `${entry.sourceLabel ? `${entry.sourceLabel} (${place})` : `Question ${place}`}${PILL_STATUS_LABEL[pillStatus(entry)]}${isFlagged(entry) ? ', flagged' : ''}`;
  };
  const overviewRef = React.useRef<HTMLDetailsElement>(null);
  const closeOverview = () => { if (overviewRef.current) overviewRef.current.open = false; };

  // The panel floats over the passage, so it closes the way a menu does:
  // Escape, or a press anywhere outside it.
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && overviewRef.current?.open) {
        closeOverview();
        overviewRef.current.querySelector('summary')?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      const el = overviewRef.current;
      if (el?.open && !el.contains(event.target as Node)) closeOverview();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, []);

  return (
    <div className="q-pager">
      <details ref={overviewRef} className="q-overview">
        <summary className="q-btn" aria-label="Question overview" title="Question overview"><LayoutGrid size={18} strokeWidth={1.8} aria-hidden /></summary>
        <div className="q-overview-panel">
          <div className="q-overview-head">
            <p>Question overview</p>
            <span>{answered.length} of {questions.length} answered{flagged.length > 0 ? ` · ${flagged.length} flagged` : ''}</span>
          </div>
          {passages.map(({ passageId, group, label }) => (
            <section key={passageId} aria-label={label}>
              <h3>{label}</h3>
              <ul>
                {group.map((entry) => {
                  const status = pillStatus(entry);
                  const sourceNumber = entry.sourceLabel?.match(/Question (\d+)$/)?.[1];
                  return (
                    <li key={entry.questionId}>
                      <button type="button" onClick={() => { onNavigate(entry.index); closeOverview(); }} aria-current={entry.index === currentIndex ? 'true' : undefined} aria-label={nameOf(entry)}>
                        <b aria-hidden data-done={status !== 'unanswered'}>{entry.label}</b>
                        <span aria-hidden>Question {sourceNumber ?? entry.label}<small data-verdict={status}>{OVERVIEW_WORD[status]}</small></span>
                        {isFlagged(entry) && <Flag aria-hidden size={13} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </details>
      <QuestionNumbers
        questionQueue={questions.map((entry) => String(entry.questionId))}
        currentIndex={currentIndex}
        answeredQids={new Set(answered.map((entry) => String(entry.questionId)))}
        flaggedQids={new Set(flagged.map((entry) => String(entry.questionId)))}
        passages={passages.map(({ group, label }) => ({ label, size: group.length }))}
        nameFor={(index) => nameOf(questions[index])}
        verdictFor={(index) => { const status = pillStatus(questions[index]); return status === 'correct' || status === 'incorrect' ? status : undefined; }}
        jumpEnabled
        onJumpTo={onNavigate}
      />
      <div className="q-steps">
        <button type="button" className="q-btn" onClick={onPrev} disabled={!canPrev} aria-label="Previous question" title="Previous question"><ChevronLeft size={20} aria-hidden /></button>
        <button type="button" className="q-btn" onClick={onNext} disabled={!canNext} aria-label="Next question" title="Next question"><ChevronRight size={20} aria-hidden /></button>
      </div>
    </div>
  );
}
