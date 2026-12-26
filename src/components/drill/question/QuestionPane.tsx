import * as React from "react";
import { Check, ChevronDown, Flag, Strikethrough, Undo2, X } from "lucide-react";
import { HighlightedText } from "@/components/drill/HighlightedText";
import InlineChoiceExplanation, { ChoiceNoteToggle } from "@/components/drill/official/InlineChoiceExplanation";
import { useHasMoreBelow } from "@/components/drill/official/ScrollMoreCue";
import { useQuestionPane, type QuestionPaneProps } from "@/components/drill/official/useQuestionPane";
import { SentenceRevealBar } from "@/components/drill/TrainingReveal";

type Props = Omit<QuestionPaneProps, "stackedScroll" | "stimulusSurfaceClassName" | "choiceNotesHiddenUntilOpen">;

function MoreBelow({ scrollRef }: { scrollRef: React.RefObject<HTMLElement> }) {
  if (!useHasMoreBelow(scrollRef)) return null;
  return (
    <div className="q-more">
      <button type="button" onClick={() => scrollRef.current?.scrollBy({ top: scrollRef.current.clientHeight * 0.8, behavior: "smooth" })}>
        More below <ChevronDown size={15} aria-hidden />
      </button>
    </div>
  );
}

/**
 * The Logical Reasoning question as a student works it: argument on one side,
 * stem and choices on the other, one scrolling page when the space is narrow.
 *
 * Only the look lives here. Picking, crossing out, highlighting and the Choice
 * Notes come from `useQuestionPane`, which the review screens' panel shares.
 */
export default function QuestionPane(props: Props) {
  const {
    question, displayNumber, reviewReason, selectedAnswer, isFlagged, highlightMode, searchTerm, onAnswerSelect, onEliminate,
    onToggleFlag, onHighlightClick, aboveChoices, interactionLocked = false, onResetResponse, belowStimulus, stimulusSentences,
    choicesGate, pickLabel = "Your answer", flagReadOnly = false,
  } = props;
  const pane = useQuestionPane(props);
  const { stimulusReveal, stimulusColumnRef, questionColumnRef, baseSize } = pane;
  const splitRef = React.useRef<HTMLDivElement>(null);

  // A new question starts at its top, not where the last one was left.
  React.useLayoutEffect(() => {
    for (const ref of [splitRef, stimulusColumnRef, questionColumnRef]) if (ref.current) ref.current.scrollTop = 0;
  }, [question.qid, stimulusColumnRef, questionColumnRef]);

  const text = { onHighlightClick, eraserMode: highlightMode === "erase", searchTerm };
  const tight = { margin: 0, lineHeight: "inherit" };

  return (
    <div ref={splitRef} className="q-split" onMouseUp={pane.handleMouseUp}>
      <section ref={stimulusColumnRef} className="q-left" data-review-pane="passage" aria-label="Argument">
        {/* Newsreader draws small for its size, so it is set 8% larger to match the choices. */}
        <div ref={pane.stimulusRef} className="q-stim" style={{ fontSize: `calc(${baseSize} * 1.08)` }}>
          <HighlightedText text={pane.stimulusText} highlights={pane.stimulusHighlights} {...text} />
        </div>
        {stimulusSentences && stimulusReveal.total > 0 && (
          <div className="q-under" aria-live="polite">
            <SentenceRevealBar shown={stimulusReveal.shown} total={stimulusReveal.total} onReveal={stimulusSentences.onReveal} />
          </div>
        )}
        {belowStimulus && <div className="q-under">{belowStimulus}</div>}
        <MoreBelow scrollRef={stimulusColumnRef} />
      </section>
      <section ref={questionColumnRef} className="q-right" data-review-pane="question" aria-label="Question">
        <div className="q-ask" style={{ fontSize: `calc(${baseSize} * 0.97)` }}>
          <div className="q-head">
            <span className="q-num">{displayNumber}</span>
            <div ref={pane.stemRef} className="q-stem">
              <HighlightedText text={pane.stemText} highlights={pane.stemHighlights} {...text} paragraphStyle={tight} />
            </div>
            {flagReadOnly ? isFlagged && <Flag size={18} fill="currentColor" aria-label="Flagged" /> : (
              <button type="button" className="q-btn q-flag" onClick={onToggleFlag} aria-pressed={isFlagged} aria-label={isFlagged ? "Remove flag" : "Flag question"} title={isFlagged ? "Remove flag" : "Flag question"}>
                <Flag size={18} strokeWidth={1.8} />
              </button>
            )}
          </div>
          {reviewReason && <p className="q-reason">{reviewReason}</p>}
          {aboveChoices}
          {choicesGate ?? (
            <ul className="q-list">
              {pane.answerEntries.map(([key, choiceText]) => {
                const c = pane.choice(key);
                const state = c.showCorrectColour ? "right" : c.isWrongPick ? "wrong" : c.isSelected ? "picked" : c.isEliminated ? "out" : "idle";
                const restore = (
                  <button type="button" className="q-btn q-cross" onClick={(event) => { event.stopPropagation(); onEliminate(key); }} disabled={interactionLocked} aria-label={`Restore choice ${key}`} title="Restore">
                    <Undo2 size={16} aria-hidden />
                  </button>
                );
                return (
                  <li key={key} className="q-row" data-state={state} data-picked={c.isSelected} data-locked={c.locked}>
                    <button type="button" className="q-letter" onClick={() => !c.locked && onAnswerSelect(key)} disabled={c.locked} aria-pressed={c.isSelected} aria-describedby={c.choiceTextId}>
                      {key}
                    </button>
                    {/* Not a button, so the highlighter can select inside it. */}
                    <div
                      id={c.choiceTextId}
                      className="q-text"
                      ref={(el) => {
                        if (el) pane.choiceRefs.current.set(key, el);
                        else pane.choiceRefs.current.delete(key);
                      }}
                      onClick={(event) => pane.clickChoiceText(key, c.locked, event.target)}
                      onDoubleClick={pane.cancelPendingPick}
                    >
                      <HighlightedText text={choiceText} highlights={pane.highlightsForChoice(key)} {...text} paragraphStyle={tight} />
                    </div>
                    {c.showVerdict ? (
                      // Colour alone never carries the verdict (ADR 0001).
                      <span className="q-verdict">
                        {c.showCorrectColour ? <Check size={16} strokeWidth={2.4} aria-hidden /> : <X size={16} strokeWidth={2.4} aria-hidden />}
                        {c.showCorrectColour ? (c.isSelected ? `${pickLabel}, correct` : "Correct") : <>{pickLabel}<span className="sr-only">, incorrect</span></>}
                      </span>
                    ) : c.crossOutBlocked ? (
                      // The chosen letter cannot be crossed out, so it offers no control for it.
                      <span aria-hidden />
                    ) : c.isEliminated && !c.revealLocks ? restore : (
                      <button type="button" className="q-btn q-cross" onClick={(event) => { event.stopPropagation(); onEliminate(key); }} disabled={c.revealLocks || interactionLocked} aria-label={`Cross out choice ${key}`} title="Cross out">
                        <Strikethrough size={16} aria-hidden />
                      </button>
                    )}
                    <span className="q-extra">
                      {c.showRestoreBeside && restore}
                      {c.showNoteToggle && <ChoiceNoteToggle letter={key} open={pane.openLetters.has(key)} onToggle={() => pane.toggleLetter(key)} disabled={interactionLocked} />}
                    </span>
                    {c.inline && (
                      <div className="q-note">
                        <InlineChoiceExplanation letter={key} isCorrect={c.isCorrectFact} isSelected={c.isSelected && !c.showVerdict} content={c.inline} open={c.noteOpen} pickLabel={pickLabel} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {onResetResponse && (
            <div className="q-reset">
              <button type="button" className="q-btn" onClick={onResetResponse} disabled={!selectedAnswer || interactionLocked}>Reset Response</button>
            </div>
          )}
        </div>
        <MoreBelow scrollRef={questionColumnRef} />
      </section>
    </div>
  );
}
