import * as React from "react";
import { ArrowLeft, ArrowRight, Check, Flag, X } from "lucide-react";
import { Link } from "react-router-dom";
import SectionReviewWalk from "@/components/drill/SectionReviewWalk";
import { sectionHistoryToWalkSession, type SavedWalkData } from "@/components/section-report/sectionWalkAdapter";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useQuestionBank } from "@/contexts/QuestionBankContext";
import { UNANSWERED } from "@/lib/sectionHistorySave";
import type { SittingPart, SittingQuestion } from "@/lib/sittingReview";
import { cn } from "@/lib/utils";
import { RcReviewBody, usePassageAhead } from "@/pages/teacher/students/AnalyticsQuestionReview";
import { fmtTime, sameItem, type ReviewItem } from "./reviewQueue";
import "./review.css";

/**
 * One question of a finished sitting, full screen. The header, the step
 * buttons and the question strip stay put. Only the middle changes between
 * Logical Reasoning and Reading Comprehension. Nothing here is ever saved.
 */

const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

/**
 * The exam panes' choice controls, toned for review. Two notes start open, so
 * their toggles stay quiet: Next is the one dark button. They are full size on
 * phones too. A cross-out that cannot be used is not shown. RC notes line up
 * under their choice.
 */
const QUIET_CHOICES = "[&_.choice-note-toggle]:!-my-1.5 [&_.choice-note-toggle]:!h-11 [&_.choice-note-toggle]:!w-11 [&_.choice-note-toggle]:!border-transparent [&_.choice-note-toggle]:!bg-transparent [&_.choice-note-toggle]:!text-slate-700 [&_.choice-note-toggle:hover]:!bg-black/5 [&_button[aria-label*='ross']:disabled]:!invisible [&_.rc-disclosure]:!ml-0 [&_.rc-choice-text_p]:!mb-0";

/** Keys typed into these belong to them, not to the viewer. */
const OWN_ARROWS = "input,textarea,select,[contenteditable='true'],[role='slider'],[role='tab'],[role='radio'],[role='menu'],[role='listbox']";

export default function ReviewViewer({ items, current, title, self, backLabel, onlyMissed, showPracticeLinks, onStep, onClose, returnFocus }: {
  items: ReviewItem[];
  current: ReviewItem;
  title: string;
  /** The student reading their own work. */
  self: boolean;
  backLabel: string;
  onlyMissed: boolean;
  showPracticeLinks: boolean;
  onStep: (item: ReviewItem) => void;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const content = React.useRef<HTMLDivElement>(null);
  const index = items.findIndex((item) => sameItem(item, current));
  const previous = items[index - 1];
  const next = items[index + 1];
  const { part, q } = current;
  const pickLabel = self ? "Your answer" : "Student's answer";
  const outcome = q.correct ? "Correct" : q.answer ? "Missed" : "Left blank";

  // Try again hides the answer in the question, so the header must not give it away.
  const [hiddenFor, setHiddenFor] = React.useState<string | null>(null);
  const answerHidden = hiddenFor === q.key;

  usePassageAhead(next?.q.rc?.passageId);

  const step = React.useRef<(direction: -1 | 1) => void>(() => {});
  step.current = (direction) => {
    const target = direction === 1 ? next : previous;
    if (target) onStep(target);
  };
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.(OWN_ARROWS)) return;
      // Directions and text size open their own window on top of this one.
      if (target && target !== document.body && !content.current?.contains(target)) return;
      event.preventDefault();
      step.current(event.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent ref={content} tabIndex={-1} aria-describedby={undefined} data-fullscreen-review=""
        onOpenAutoFocus={(event) => { event.preventDefault(); content.current?.focus(); }}
        onCloseAutoFocus={(event) => { event.preventDefault(); returnFocus(); }}
        className="review-viewer light inset-0 flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden border-0 bg-white p-0 text-foreground outline-none motion-reduce:animate-none sm:rounded-none [&>button]:hidden">
        <DialogTitle className="sr-only">Review {title}</DialogTitle>
        <p className="sr-only" aria-live="polite">
          {`${q.label}. ${outcome}.${q.correctAnswer && !answerHidden ? ` Correct answer ${q.correctAnswer}.` : ""}`}
        </p>

        <header className="flex shrink-0 flex-wrap items-center gap-x-5 px-4 py-1.5 sm:px-6 review-topbar">
          <button type="button" onClick={onClose}
            className={cn("-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold hover:underline", focusRing)}>
            <ArrowLeft className="h-4 w-4" aria-hidden />{backLabel}
          </button>
          <span className="review-serif ml-auto text-lg font-medium sm:ml-0 sm:border-l sm:border-white/20 sm:pl-5">{q.label}</span>
          {/* On phones the list already gave type and time, and the question needs the room. */}
          <span className="review-quiet hidden items-center gap-3 text-sm sm:flex">
            {q.qtype && <span>{q.qtype}</span>}
            {q.timeMs != null && <span className="tabular-nums">{fmtTime(q.timeMs)}</span>}
            {q.flagged && <span className="inline-flex items-center gap-1"><Flag className="h-3.5 w-3.5" aria-hidden />Flagged</span>}
          </span>
          <span className="flex min-h-11 items-center gap-2 text-sm sm:ml-auto">
            <span className="font-semibold">{outcome}</span>
            {!answerHidden && !q.correct && q.answer && <span className="review-quiet ml-2 inline-flex items-center gap-2">Picked <span className="review-letter review-letter-wrong">{q.answer}</span></span>}
            {!answerHidden && (q.correctAnswer ?? (q.correct ? q.answer : null)) && <span className="review-quiet ml-2 inline-flex items-center gap-2">Answer <span className="review-letter review-letter-right">{q.correctAnswer ?? q.answer}</span></span>}
          </span>
          {showPracticeLinks && q.href && (
            <Link to={q.href} aria-label={q.rc ? "Review in RC player" : "Practice this question"}
              className={cn("ml-auto inline-flex min-h-11 items-center rounded-lg text-sm font-semibold underline underline-offset-4 hover:no-underline sm:ml-0", focusRing)}>
              {q.rc ? <><span className="hidden sm:inline">Review in&nbsp;</span>RC player</> : <>Practice<span className="hidden sm:inline">&nbsp;this question</span></>}
            </Link>
          )}
        </header>

        <div className={cn("flex min-h-0 flex-1 flex-col", QUIET_CHOICES)}>
          {q.rc
            ? <RcReviewBody quiet pickLabel={pickLabel}
                target={{ kind: "rc", label: q.label, questionId: q.rc.questionId, passageId: q.rc.passageId, selectedAnswer: q.answer, flagged: q.flagged === true }} />
            : <LrBody part={part} q={q} pickLabel={pickLabel} onClose={onClose} onAnswerShownChange={(shown) => setHiddenFor(shown ? null : q.key)} />}
        </div>

        <footer className="flex shrink-0 items-center gap-4 border-t border-border bg-white px-4 py-2.5 sm:px-6">
          <QuestionStrip items={items.filter((item) => item.leg === current.leg)} current={current} onStep={onStep} />
          <p className="shrink-0 flex-1 text-sm tabular-nums text-muted-foreground sm:flex-none">
            {index + 1} of {items.length}{onlyMissed ? " missed" : ""}
          </p>
          <div className="flex shrink-0 gap-2">
            {/* aria-disabled, not disabled: a disabled button drops the focus it holds. */}
            <button type="button" aria-disabled={!previous} onClick={() => { if (previous) onStep(previous); }}
              className={cn("inline-flex min-h-11 items-center gap-2 rounded-lg border border-[color:var(--rv-line-2)] px-3 text-sm font-semibold sm:px-4",
                previous ? "hover:bg-muted" : "cursor-default opacity-40", focusRing)}>
              <ArrowLeft className="h-4 w-4" aria-hidden /><span className="sr-only sm:not-sr-only">Previous</span>
            </button>
            <button type="button" onClick={() => { if (next) onStep(next); else onClose(); }}
              className={cn("inline-flex min-h-11 min-w-24 items-center justify-center gap-2 rounded-lg bg-foreground px-4 text-sm font-semibold text-background hover:bg-foreground/90", focusRing)}>
              {next ? <>Next<ArrowRight className="h-4 w-4" aria-hidden /></> : <>Finish<Check className="h-4 w-4" aria-hidden /></>}
            </button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

/** This section's questions at a glance: number, and a tick or a cross. */
function QuestionStrip({ items, current, onStep }: { items: ReviewItem[]; current: ReviewItem; onStep: (item: ReviewItem) => void }) {
  const strip = React.useRef<HTMLOListElement>(null);
  React.useLayoutEffect(() => {
    const list = strip.current;
    const active = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !active) return;
    const bounds = list.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    if (box.left < bounds.left || box.right > bounds.right) list.scrollLeft += box.left - bounds.left - bounds.width / 2;
  }, [current]);
  return (
    <ol ref={strip} aria-label="Questions in this section"
      className="hidden min-w-0 flex-1 gap-0.5 overflow-x-auto [scrollbar-width:none] sm:flex [&::-webkit-scrollbar]:hidden">
      {items.map((item) => {
        const active = sameItem(item, current);
        const Mark = item.q.correct ? Check : X;
        return (
          <li key={item.q.key} className="shrink-0">
            <button type="button" aria-current={active ? "true" : undefined} onClick={() => { if (!active) onStep(item); }}
              aria-label={`Question ${item.q.qnum}, ${item.q.correct ? "correct" : "missed"}`}
              className={cn("flex h-11 w-8 flex-col items-center justify-center gap-0.5 rounded-md text-[13px] font-medium tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2",
                active ? "bg-foreground text-background" : "hover:bg-muted")}>
              {item.q.qnum || "–"}
              <Mark className={cn("h-3 w-3", active ? "text-background" : item.q.correct ? "text-[#788486]" : "review-wrong")} strokeWidth={2.5} aria-hidden />
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Saved answers in the shape the review walk reads, one section at a time. */
function walkData(part: SittingPart): SavedWalkData {
  const questionQueue = part.questions.map((q) => q.key);
  const reviewed = part.questions.filter((q) => q.blindReviewAnswer);
  if (part.row) {
    const saved = sectionHistoryToWalkSession(part.row);
    // Only answers the list also shows: a question nobody revisited has no blind review.
    const brResults = saved.brResults?.filter((r) => reviewed.some((q) => q.key === r.qid)) ?? null;
    return { ...saved, brResults, session: { ...saved.session, questionQueue } };
  }
  return {
    session: { questionQueue, attempts: new Map(part.questions.map((q) => [q.key, { selectedAnswer: q.answer }])) },
    savedCorrectAnswers: Object.fromEntries(part.questions.flatMap((q) => (q.correctAnswer ? [[q.key, q.correctAnswer]] : []))),
    savedStatsByQid: Object.fromEntries(part.questions.map((q) => [q.key, {
      qid: q.key, qnum: q.qnum, qtype: q.qtype ?? "", difficulty: q.difficulty ?? 0,
      initialAnswer: q.answer ?? UNANSWERED, correctAnswer: q.correctAnswer ?? "", initialCorrect: q.correct === true,
      timeMs: q.timeMs ?? 0, switchCount: 0, flagged: q.flagged === true,
    }])),
    brResults: reviewed.length ? reviewed.map((q) => ({
      qid: q.key, preAnswer: q.answer ?? UNANSWERED, preCorrect: q.correct === true, brAnswer: q.blindReviewAnswer!,
      brRationale: "", brTimeMs: 0, brTouched: true, brChanged: q.blindReviewAnswer !== q.answer,
      correct: q.blindReviewAnswer === q.correctAnswer,
    })) : null,
  };
}

function LrBody({ part, q, pickLabel, onClose, onAnswerShownChange }: {
  part: SittingPart;
  q: SittingQuestion;
  pickLabel: string;
  onClose: () => void;
  onAnswerShownChange: (shown: boolean) => void;
}) {
  const { isLoading, error } = useQuestionBank();
  const data = React.useMemo(() => walkData(part), [part]);
  if (isLoading) return <p role="status" className="p-6 text-sm text-muted-foreground">Loading question…</p>;
  if (error) return <p role="alert" className="p-6 text-sm">This question could not be loaded. Reload the page to try again.</p>;
  return (
    <SectionReviewWalk bare session={data.session} brResults={data.brResults} savedCorrectAnswers={data.savedCorrectAnswers}
      savedStatsByQid={data.savedStatsByQid} variant="drill" initialTab="actual" useQuestionNumbers
      initialIndex={Math.max(0, part.questions.indexOf(q))} pickLabel={pickLabel} onBack={onClose} onAnswerShownChange={onAnswerShownChange} />
  );
}
