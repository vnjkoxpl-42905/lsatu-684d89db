import * as React from "react";
import { PICKED_BADGE, PICKED_ROW } from "@/lib/answerChoiceStyles";
import { DrillSplit } from '@/components/drill/DrillSplit';
import { Check, Eye, EyeOff, Flag, X } from "lucide-react";
import { HighlightedText } from "@/components/drill/HighlightedText";
import InlineChoiceExplanation, { ChoiceNoteToggle } from "@/components/drill/official/InlineChoiceExplanation";
import { cn } from "@/lib/utils";
import { ScrollMoreCue } from "./ScrollMoreCue";
import { useQuestionPane, type QuestionPaneProps } from "./useQuestionPane";
import { SentenceRevealBar } from "@/components/drill/TrainingReveal";

export default function OfficialQuestionPane(props: QuestionPaneProps) {
  const {
    question,
    displayNumber,
    reviewReason,
    selectedAnswer,
    isFlagged,
    choiceNotesHiddenUntilOpen = false,
    highlightMode,
    searchTerm,
    onAnswerSelect,
    onEliminate,
    onToggleFlag,
    onHighlightClick,
    aboveChoices,
    interactionLocked = false,
    onResetResponse,
    belowStimulus,
    stimulusSurfaceClassName,
    stimulusSentences,
    choicesGate,
    pickLabel = "Your answer",
    flagReadOnly = false,
    stackedScroll = false,
  } = props;
  // Picking, crossing out, highlighting and the Choice Notes: shared with the
  // question screen (`question/QuestionPane`), which only looks different.
  const pane = useQuestionPane(props);
  const {
    openLetters, toggleLetter, stimulusReveal, stimulusText, stemText, stimulusHighlights, stemHighlights, answerEntries,
    highlightsForChoice, stimulusRef, stemRef, stimulusColumnRef, questionColumnRef, choiceRefs, handleMouseUp, baseSize,
  } = pane;
  const officialContentTextStyle: React.CSSProperties = {
    color: "#111827",
    fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    fontSize: baseSize,
    fontWeight: 400,
    lineHeight: 1.5,
  };
  const stimStyle: React.CSSProperties = {
    ...officialContentTextStyle,
    fontFamily: "Fraunces, ui-serif, Georgia, serif",
    fontSize: baseSize,
    lineHeight: 1.6,
    // Fraunces is a variable font with an optical-size axis. Left on `auto` the
    // browser picks the cut from the rendered px size, which drifts as the
    // student changes fontScale. Pin it to the text-optimised end so hairlines
    // stay the same weight at every scale.
    fontOpticalSizing: "none",
    fontVariationSettings: '"opsz" 14',
  };
  const stemStyle: React.CSSProperties = officialContentTextStyle;
  // The answer-choice text and letter badges used Tailwind's `text-sm`/`text-xs`,
  // which are hard px values and silently overrode the inherited scaled size —
  // so fontScale grew the stimulus and stem while the answers stayed at 14px.
  const choiceTextStyle: React.CSSProperties = { fontSize: baseSize };
  const choiceBadgeStyle: React.CSSProperties = { fontSize: `calc(${baseSize} * 0.78)` };

  return (
    <div
      className="relative flex flex-col flex-1 min-h-0 bg-white text-slate-950"
      onMouseUp={handleMouseUp}
    >
      <DrillSplit
        ratio="question-weighted"
        maxWidthClassName={null}
        className={stackedScroll ? "[@media(max-width:1023px)]:block [@media(max-width:1023px)]:overflow-y-auto" : undefined}
        left={
          // Stimulus column. The wrapper scrolls; the stimulus block keeps its
          // own padding, face and measure, and the Argument Breakdown sits
          // under it as a sibling rather than inside its serif/pre-wrap box.
          <div
            ref={stimulusColumnRef}
            data-review-pane="passage"
            className={cn("flex min-h-0 flex-col overflow-y-auto lg:border-r border-slate-200", stackedScroll && "[@media(max-width:1023px)]:overflow-visible [@media(max-width:1023px)]:border-b", stimulusSurfaceClassName)}
          >
          <div
            className={cn(
              "min-w-0 px-6 pt-3 pb-6 sm:pl-9 sm:pr-8 whitespace-pre-wrap",
              // Cap the reading measure. The frame is max-w-[1400px] and this column
              // takes 53fr of it, which ran ~100 characters per line — well past the
              // 45-75 readable band. `ch` is the width of "0", which is narrow in
              // Fraunces, so 52ch measures out to ~68 real characters.
              "[&>*]:max-w-[52ch]",
              // Fraunces is high-contrast; grayscale smoothing thins its hairlines.
              "subpixel-antialiased",
              "selection:bg-blue-100 selection:text-slate-950",
              "[&_p]:mb-4 [&_p:last-child]:mb-0",
              stimulusSurfaceClassName ? "bg-transparent" : "bg-white",
            )}
            style={stimStyle}
            ref={stimulusRef}
          >
            <HighlightedText
              text={stimulusText}
              highlights={stimulusHighlights}
              onHighlightClick={onHighlightClick}
              eraserMode={highlightMode === "erase"}
              searchTerm={searchTerm}
            />
          </div>
          {stimulusSentences && stimulusReveal.total > 0 && (
            <div className="px-6 sm:pl-9 sm:pr-8 font-sans" aria-live="polite">
              <SentenceRevealBar shown={stimulusReveal.shown} total={stimulusReveal.total} onReveal={stimulusSentences.onReveal} />
            </div>
          )}
          {belowStimulus && (
            <div className="mt-6 max-w-[60ch] whitespace-normal px-6 pb-7 font-sans sm:pl-9 sm:pr-8">
              {belowStimulus}
            </div>
          )}
          <ScrollMoreCue scrollRef={stimulusColumnRef} />
          </div>
        }
        right={
          // Question column
          <div
            ref={questionColumnRef}
            data-review-pane="question"
            className={cn(
              'min-w-0 px-6 pt-3 pb-3 sm:pl-10 sm:pr-8 bg-white overflow-y-auto',
              stackedScroll && '[@media(max-width:1023px)]:overflow-visible [@media(max-width:1023px)]:pt-5',
              reviewReason && 'ring-1 ring-inset ring-[#8a6f3e]',
            )}
            style={stemStyle}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1 flex items-start gap-2">
                <span className="font-bold tabular-nums shrink-0 min-w-[20px] text-slate-950">
                  {displayNumber}.
                </span>
                <div className="flex-1 text-slate-950" ref={stemRef}>
                  <HighlightedText
                    text={stemText}
                    highlights={stemHighlights}
                    onHighlightClick={onHighlightClick}
                    eraserMode={highlightMode === "erase"}
                    searchTerm={searchTerm}
                  />
                </div>
              </div>
              {flagReadOnly ? isFlagged && (
                <span className="shrink-0 p-1.5" title="Flagged">
                  <Flag className="h-5 w-5 fill-amber-400 text-slate-950" strokeWidth={2} aria-hidden />
                  <span className="sr-only">Flagged</span>
                </span>
              ) : <button
                type="button"
                onClick={onToggleFlag}
                aria-pressed={isFlagged}
                aria-label={isFlagged ? "Remove flag" : "Flag question"}
                title={isFlagged ? "Remove flag" : "Flag question"}
                className={cn(
                  "shrink-0 p-1.5 rounded transition-colors",
                  isFlagged ? "bg-amber-100" : "hover:bg-slate-100",
                )}
              >
                <Flag
                  className={cn(
                    "w-[24px] h-[24px] transition-colors text-slate-950",
                    isFlagged && "fill-amber-400",
                  )}
                  strokeWidth={2}
                />
              </button>}
            </div>

            {reviewReason && <p className="mt-2 text-[13px] font-medium text-[#71582e]">{reviewReason}</p>}
            {aboveChoices && <div className="mt-4">{aboveChoices}</div>}

            {choicesGate ? <div className="mt-3">{choicesGate}</div> : (
            <ul className="mt-3 space-y-1">
              {answerEntries.map(([key, text]) => {
                const {
                  isSelected, isEliminated, isCorrectFact, showCorrectColour, isWrongPick, inline, noteOpen, showNoteToggle,
                  revealLocks, locked, showVerdict, showRestoreBeside, choiceTextId, crossOutBlocked,
                } = pane.choice(key);

                return (
                  <li
                    key={key}
                    // Plain hooks for a page that restyles the choices. No styling of their own.
                    data-choice-row={showCorrectColour ? "right" : isWrongPick ? "wrong" : isSelected ? "picked" : ""}
                    className={cn(
                      "group relative rounded-lg border transition-all duration-200",
                      "grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-start gap-3 px-3 py-1.5",
                      showCorrectColour
                        ? "border-green-500 bg-green-50"
                        : isWrongPick
                        ? "border-red-500 bg-red-50"
                        : isSelected
                        ? PICKED_ROW
                        : isEliminated
                        ? "border-transparent bg-white opacity-55 grayscale-[0.5]"
                        : "border-transparent bg-white hover:border-slate-200 hover:bg-slate-50",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => !locked && onAnswerSelect(key)}
                      disabled={locked}
                      data-choice-badge=""
                      aria-describedby={choiceTextId}
                      className={cn(
                        "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border font-semibold transition-all",
                        showCorrectColour
                          ? "border-green-600 bg-green-500 text-white"
                          : isWrongPick
                          ? "border-red-600 bg-red-500 text-white"
                          : isSelected
                          ? PICKED_BADGE
                          : "border-transparent text-slate-950 group-hover:border-slate-300",
                      )}
                      style={choiceBadgeStyle}
                    >
                      {key}
                    </button>
                    {/* The text is not a button: a browser will not start a
                        drag-selection inside one, which is what kept the
                        highlighter off the answer choices. A plain click here
                        still picks the choice; a drag that produced a
                        selection never does. The letter badge stays the
                        keyboard control and describes itself with this text. */}
                    <div
                      id={choiceTextId}
                      data-choice-text=""
                      ref={(el) => {
                        if (el) choiceRefs.current.set(key, el);
                        else choiceRefs.current.delete(key);
                      }}
                      onClick={(event) => pane.clickChoiceText(key, locked, event.target)}
                      onDoubleClick={pane.cancelPendingPick}
                      className={cn(
                        "min-w-0 [overflow-wrap:anywhere] text-left leading-normal transition-colors",
                        !locked && "cursor-pointer",
                        showCorrectColour
                          ? "text-green-900"
                          : isWrongPick
                          ? "text-red-900"
                          : isSelected
                          ? "text-slate-950"
                          : "text-slate-950 group-hover:text-slate-950",
                      )}
                      style={choiceTextStyle}
                    >
                      <HighlightedText
                        text={text}
                        highlights={highlightsForChoice(key)}
                        onHighlightClick={onHighlightClick}
                        eraserMode={highlightMode === "erase"}
                        searchTerm={searchTerm}
                        paragraphStyle={{ margin: 0, lineHeight: "inherit" }}
                      />
                    </div>
                    {showVerdict ? (
                      // Colour alone must never carry the verdict (ADR 0001), so
                      // the cross-out corner becomes the icon and the label.
                      <span
                        role="img"
                        aria-label={showCorrectColour ? "Correct answer" : `${pickLabel}, incorrect`}
                        title={showCorrectColour ? "Correct answer" : `${pickLabel}, incorrect`}
                        className={cn(
                          "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center",
                          showCorrectColour ? "text-green-700" : "text-red-700",
                        )}
                      >
                        {showCorrectColour ? <Check size={18} /> : <X size={18} />}
                      </span>
                    ) : (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        if (!revealLocks && !interactionLocked && !crossOutBlocked) onEliminate(key);
                      }}
                      disabled={revealLocks || interactionLocked || crossOutBlocked}
                      // A screen reader announced this as an unlabelled button.
                      // RC's equivalent has carried both of these since it was
                      // written; this is LR catching up to it.
                      aria-label={
                        isEliminated
                          ? `Restore choice ${key}`
                          : crossOutBlocked
                          ? `Choice ${key} is ${pickLabel.startsWith("Your") ? pickLabel.toLowerCase() : `the ${pickLabel.toLowerCase()}`} and cannot be crossed out`
                          : `Cross out choice ${key}`
                      }
                      title={isEliminated ? "Restore" : crossOutBlocked ? pickLabel : "Cross out"}
                      className={cn(
                        "mt-0.5 p-1 transition-opacity",
                        isEliminated
                          ? "text-slate-700"
                          : "text-slate-400 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 hover:text-slate-800 disabled:hover:text-slate-400",
                      )}
                    >
                      {isEliminated ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                    )}
                    {/* Fourth column: the Choice Note expander and, when a
                        verdict choice is also crossed out, a real Restore. */}
                    {(showRestoreBeside || showNoteToggle) ? (
                      <div className="flex items-start gap-3 sm:gap-1">
                        {showRestoreBeside && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              onEliminate(key);
                            }}
                            disabled={interactionLocked}
                            aria-label={`Restore choice ${key}`}
                            title="Restore"
                            className="mt-0.5 p-1 text-slate-700 transition-opacity hover:text-slate-900 disabled:opacity-40"
                          >
                            <EyeOff size={16} />
                          </button>
                        )}
                        {showNoteToggle && (
                          <ChoiceNoteToggle
                            letter={key}
                            open={openLetters.has(key)}
                            onToggle={() => toggleLetter(key)}
                            disabled={interactionLocked}
                            icon={choiceNotesHiddenUntilOpen ? "lightbulb" : "chevron"}
                          />
                        )}
                      </div>
                    ) : (
                      <span aria-hidden className="w-0" />
                    )}
                    {inline && (!choiceNotesHiddenUntilOpen || openLetters.has(key)) && (
                      <div className="col-span-full min-w-0 sm:col-start-2 sm:col-end-5">
                        <InlineChoiceExplanation
                          letter={key}
                          isCorrect={isCorrectFact}
                          isSelected={isSelected}
                          content={inline}
                          open={noteOpen}
                          pickLabel={pickLabel}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            )}
            {onResetResponse && (
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={onResetResponse}
                  disabled={!selectedAnswer || interactionLocked}
                  className="rounded border border-slate-300 bg-white px-3 py-1.5 text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Reset Response
                </button>
              </div>
            )}
            <ScrollMoreCue scrollRef={questionColumnRef} />
          </div>
        }
      />
    </div>
  );
}
