import * as React from "react";
import { revealStimulus } from "@/components/drill/TrainingReveal";
import {
  hasChoiceNoteProse,
  isInlineChoiceEmpty,
  type InlineChoiceNotes,
} from "@/components/drill/official/InlineChoiceExplanation";
import {
  choiceSection,
  type Highlight,
  type HighlightMode,
  type HighlightRegion,
} from "@/lib/highlightUtils";
import { useDeferredPick } from "@/hooks/useDeferredPick";

export interface PaneQuestion {
  qid: string;
  qnum?: number | string;
  stimulus: string;
  questionStem: string;
  answerChoices: Record<string, string>;
}

export interface QuestionPaneProps {
  question: PaneQuestion;
  displayNumber: number;
  reviewReason?: string;
  selectedAnswer: string;
  eliminatedAnswers: Set<string>;
  isFlagged: boolean;
  answerRevealed?: boolean;
  correctAnswer?: string;
  /**
   * Per-choice explanation content (the Choice Notes), rendered inline beneath
   * each choice whenever it is present. Omit it entirely (section mode, or
   * while Explanation is off) and no inline layer renders at all. Independent
   * of `answerRevealed`: colour is the Answer pill's job, notes are
   * Explanation's.
   */
  inlineNotes?: InlineChoiceNotes | null;
  /**
   * Choice Notes as expanders (LSAT Lab's shape): every note starts closed
   * behind a chevron at the right edge of its card, and the student opens
   * them one at a time. Off (default), the prose shows outright, which is
   * what the review walk and the classroom modal still expect.
   */
  choiceNoteExpanders?: boolean;
  /**
   * With choiceNoteExpanders: the whole note (tag, percentage and prose) stays
   * hidden until its lightbulb is pressed, so nothing gives the answer away.
   * The finished-drill review uses this, as 7Sage's tester does.
   */
  choiceNotesHiddenUntilOpen?: boolean;
  /**
   * Choices stay clickable after the answer is revealed. Off (default), a
   * reveal locks the choices, which is the legacy one-way behaviour.
   */
  choicesStayLive?: boolean;
  /**
   * Everything is disabled while the runner persists a pick and moves on, so
   * the committed pick can never differ from the one on screen.
   */
  interactionLocked?: boolean;
  /**
   * Reset Response: clears the pick. Rendered only when present, as a ghost
   * button under the choices, disabled with nothing picked.
   */
  onResetResponse?: () => void;
  /**
   * Rendered under the stimulus, in the same column. The Argument Breakdown
   * goes here while Explanation is on. The stimulus block itself keeps every
   * class and style it has; this slot is a sibling below it.
   */
  belowStimulus?: React.ReactNode;
  /**
   * Tailwind classes for the stimulus column's surface (background and divider).
   * Omit it and the column is white, as the exam screens have it.
   */
  stimulusSurfaceClassName?: string;
  highlights: Highlight[];
  highlightMode: HighlightMode;
  searchTerm?: string;
  fontScale?: number;
  onAnswerSelect: (key: string) => void;
  onEliminate: (key: string) => void;
  onToggleFlag: () => void;
  /**
   * Called on every mouse-up in the pane with every highlightable block on
   * screen: the stimulus, the stem, and each answer choice. The handler
   * clips the live selection to each block, so one drag can mark several.
   * Returns true when it consumed the selection as a highlight.
   */
  onTextSelection: (regions: HighlightRegion[]) => boolean | void;
  onHighlightClick: (highlightId: string) => void;
  /**
   * Rendered between the stem and the choices. Blind review puts its Actual/BR
   * tabs here so it can run inside this exact pane rather than reimplementing
   * the exam screen a second time in a different visual language.
   */
  aboveChoices?: React.ReactNode;
  /**
   * Training Sitting, one sentence at a time: how many stimulus sentences are
   * on screen, and how to show more. Omitted shows the whole stimulus. An
   * answered question always shows in full.
   */
  stimulusSentences?: { revealed: number | undefined; onReveal: (count: number) => void };
  /** Training Sitting, predict first: rendered in place of the choices. */
  choicesGate?: React.ReactNode;
  /** With choiceNoteExpanders: letters whose notes start open. */
  initialOpenLetters?: string[];
  /** Names the marked pick, for a reader who is not the student who made it. */
  pickLabel?: string;
  /** The flag belongs to the record around this pane, so it is not a control here. */
  flagReadOnly?: boolean;
  /**
   * Narrow screens: one scrolling column instead of two short ones. Written as
   * media queries because the Tailwind config's object screens turn max-lg off.
   */
  stackedScroll?: boolean;
}

function stripDataArtifacts(text: string): string {
  return text
    .replace(/\s*\{#\d+\}\s*/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .trim();
}

function cleanAnswerChoice(key: string, text: string): string {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return stripDataArtifacts(text)
    .replace(new RegExp(`^\\s*[-–—]?\\s*\\[${escapedKey}\\]\\s*`, "i"), "")
    .replace(new RegExp(`^\\s*[-–—]?\\s*\\(${escapedKey}\\)\\s*`, "i"), "")
    .replace(new RegExp(`^\\s*[-–—]?\\s*${escapedKey}[.)]\\s*`, "i"), "")
    .trim();
}

/**
 * Everything a question panel does, apart from how it looks. Two panels use it:
 * `OfficialQuestionPane` (the review screens) and `question/QuestionPane` (the
 * drill and timed section screens). Behaviour changes belong here so the two
 * cannot drift.
 */
export function useQuestionPane({
  question,
  selectedAnswer,
  eliminatedAnswers,
  answerRevealed = false,
  correctAnswer,
  inlineNotes,
  choiceNotesHiddenUntilOpen = false,
  highlights,
  highlightMode,
  fontScale = 1,
  onAnswerSelect,
  onTextSelection,
  choiceNoteExpanders = false,
  choicesStayLive = false,
  interactionLocked = false,
  stimulusSentences,
  initialOpenLetters,
}: QuestionPaneProps) {
  // Which Choice Notes are open. Empty whenever the notes arrive or the
  // question changes: pressing Explanation shows the chevrons, not the prose.
  const [openLetters, setOpenLetters] = React.useState<Set<string>>(() => new Set());
  const notesPresent = inlineNotes != null;
  const initialOpen = (initialOpenLetters ?? []).join("");
  React.useEffect(() => {
    setOpenLetters(new Set(initialOpen));
  }, [notesPresent, question.qid, initialOpen]);
  const toggleLetter = (key: string) =>
    setOpenLetters((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const stemHighlights = highlights.filter((h) => h.section === "stem");
  const fullStimulusText = stripDataArtifacts(question.stimulus);
  const stimulusReveal = revealStimulus(fullStimulusText, !!stimulusSentences, !!selectedAnswer, stimulusSentences?.revealed);
  const stimulusText = stimulusReveal.visibleText;
  const stimulusHighlights = highlights.filter((h) => h.section === "stimulus" && h.end <= stimulusText.length);
  const stemText = stripDataArtifacts(question.questionStem);
  const answerEntries = Object.entries(question.answerChoices).map(([key, text]) => [
    key,
    cleanAnswerChoice(key, text),
  ] as const);
  const highlightsForChoice = (key: string) =>
    highlights.filter((h) => h.section === choiceSection(key));

  const stimulusRef = React.useRef<HTMLDivElement | null>(null);
  const stemRef = React.useRef<HTMLDivElement | null>(null);
  // The two scrolling columns. The screen is pinned to the viewport, so a
  // question longer than its column scrolls inside it, and each column shows a
  // "More below" cue while anything is still out of sight.
  const stimulusColumnRef = React.useRef<HTMLDivElement | null>(null);
  const questionColumnRef = React.useRef<HTMLDivElement | null>(null);
  const choiceRefs = React.useRef(new Map<string, HTMLDivElement>());
  // Set on mouse-up when the drag was a marking gesture, read by the click
  // that follows it. A drag that ends on a choice must not also pick it.
  const markedRef = React.useRef(false);
  // Under a marker tool a pick waits a beat, so the first press of a
  // double-click on a word (which is marking, not answering) can be called
  // off by the second. With no tool active a click picks at once.
  const deferredPick = useDeferredPick();

  const handleMouseUp = () => {
    const selection = window.getSelection();
    const dragged = !!selection && !selection.isCollapsed;
    const regions: HighlightRegion[] = [];
    if (stimulusRef.current) {
      regions.push({ section: "stimulus", container: stimulusRef.current, source: stimulusText });
    }
    if (stemRef.current) {
      regions.push({ section: "stem", container: stemRef.current, source: stemText });
    }
    for (const [key, text] of answerEntries) {
      const el = choiceRefs.current.get(key);
      if (el) regions.push({ section: choiceSection(key), container: el, source: text });
    }
    const marked = onTextSelection(regions);
    // With no tool active the selection is left alone; it still must not
    // read as a click on the choice it happened to end on.
    markedRef.current = dragged || !!marked;
    if (markedRef.current) deferredPick.cancel();
  };

  /** A click on the choice text: a pick, unless it was a mark or an erase. */
  const clickChoiceText = (key: string, locked: boolean, target: EventTarget) => {
    if (markedRef.current) {
      markedRef.current = false;
      return;
    }
    if (locked) return;
    // A click on a highlight is aimed at the highlight (the eraser has just
    // taken it), not at the answer.
    const onHighlight = !!(target as HTMLElement).closest?.("[data-highlight-id]");
    if (onHighlight && highlightMode === "erase") return;
    if (highlightMode === "none" || highlightMode === "erase") {
      onAnswerSelect(key);
      return;
    }
    deferredPick.schedule(() => {
      // The second press of a double-click marked a word in the meantime;
      // that was never a pick.
      if (markedRef.current) return;
      onAnswerSelect(key);
    });
  };

  /** What one choice is right now. Facts and permissions only, no styling. */
  const choice = (key: string) => {
    const isSelected = selectedAnswer === key;
    const isEliminated = !isSelected && eliminatedAnswers.has(key);
    // Correctness is a fact; colouring is a state. The Choice Note
    // needs the fact (its tag chip goes green for the right letter
    // whether or not Answer is on); the card needs the state.
    const isCorrectFact = correctAnswer === key;
    const showCorrectColour = answerRevealed && isCorrectFact;
    // The choice they committed to, once it is known to be wrong.
    // Without this a wrong answer stayed the same neutral grey as an
    // unrevealed selection, so revealing said what was right without
    // ever saying what they did.
    const isWrongPick = answerRevealed && isSelected && !isCorrectFact;
    // The inline layer follows Explanation, not Answer.
    const inline = inlineNotes ? inlineNotes[key] ?? {} : undefined;
    const noteOpen = !choiceNoteExpanders || openLetters.has(key);
    const showNoteToggle = choiceNoteExpanders && !!inline && (choiceNotesHiddenUntilOpen ? !isInlineChoiceEmpty(inline, false) : hasChoiceNoteProse(inline));
    const revealLocks = answerRevealed && !choicesStayLive;
    const locked = isEliminated || revealLocks || interactionLocked;
    const showVerdict = answerRevealed && (showCorrectColour || isWrongPick);
    // A verdict choice that is also crossed out still needs a way
    // back: Restore moves to the extra column as a real button.
    const showRestoreBeside = showVerdict && isEliminated && choicesStayLive;
    const choiceTextId = `choice-${question.qid}-${key}`;
    // Crossing out is a reading aid, never an answer change: the
    // chosen letter cannot be crossed out (and so hidden or
    // cleared) by it. A saved cross-out on the chosen letter is
    // ignored for display; other crossed-out choices can be restored.
    const crossOutBlocked = isSelected;
    return {
      isSelected, isEliminated, isCorrectFact, showCorrectColour, isWrongPick, inline, noteOpen, showNoteToggle,
      revealLocks, locked, showVerdict, showRestoreBeside, choiceTextId, crossOutBlocked,
    };
  };

  // 7Sage sets both the stimulus and the answer choices at 19px and the
  // student reads ours next to theirs, so the two match rather than land a
  // couple of pixels apart. The stimulus carries the extra weight of the serif
  // face; stem and choices stay on the sans stack at the same size.
  //
  // On a short screen 19px pushed choice D and E below the fold, so the size
  // steps down with viewport height and a full question fits without
  // scrolling or zooming. Tall screens still get the 7Sage 19px. The floor is
  // 16px: measured over all 3,965 LR questions, it took the ones that fit with
  // nothing hidden from 54% to 79% on a 1366x625 laptop (90% to 93% at
  // 1536x695). It depends on the window only, so every question on a given
  // screen reads at one size, and the student's own text size multiplies it.
  const baseSize = `calc(${fontScale} * clamp(16px, 2.2vh, 19px))`;

  return {
    openLetters, toggleLetter, stimulusReveal, stimulusText, stemText, stimulusHighlights, stemHighlights, answerEntries,
    highlightsForChoice, stimulusRef, stemRef, stimulusColumnRef, questionColumnRef, choiceRefs, handleMouseUp,
    clickChoiceText, cancelPendingPick: () => deferredPick.cancel(), choice, baseSize,
  };
}
