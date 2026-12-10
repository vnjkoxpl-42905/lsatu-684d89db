import * as React from "react";
import { Check, Flag, X } from "lucide-react";
import SectionReviewWalk from "@/components/drill/SectionReviewWalk";
import { sectionHistoryToWalkSession, type SavedWalkData } from "@/components/section-report/sectionWalkAdapter";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useQuestionBank } from "@/contexts/QuestionBankContext";
import { UNANSWERED } from "@/lib/sectionHistorySave";
import { partScore, partTitle, type SittingPart, type SittingQuestion } from "@/lib/sittingReview";
import { cn } from "@/lib/utils";
import AnalyticsQuestionReview from "@/pages/teacher/students/AnalyticsQuestionReview";

/**
 * A finished PrepTest or section, question by question. The student's exam
 * results and the Analytics review both render this, so they always agree.
 * Read-only: opening, filtering and stepping never write anything.
 */

const rowKey = (part: SittingPart, q: SittingQuestion) => `${part.id}:${q.key}`;

const fmtTime = (ms: number | null) => {
  if (ms == null) return "–";
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/**
 * Focuses a row or section and scrolls only the pane it lives in. The native
 * scrollIntoView also moves overflow-hidden ancestors, which pushed the whole
 * teacher workspace up and left the bottom half of the screen blank.
 */
function reveal(node: HTMLElement | undefined, toTop: boolean) {
  if (!node) return;
  node.focus({ preventScroll: true });
  let pane = node.parentElement;
  while (pane && !(/auto|scroll/.test(getComputedStyle(pane).overflowY) && pane.scrollHeight > pane.clientHeight)) pane = pane.parentElement;
  const scroller = pane ?? document.scrollingElement;
  if (!scroller) return;
  const isPage = scroller === document.scrollingElement;
  const top = isPage ? 0 : scroller.getBoundingClientRect().top;
  const height = isPage ? window.innerHeight : scroller.clientHeight;
  const box = node.getBoundingClientRect();
  const margin = parseFloat(getComputedStyle(node).scrollMarginTop) || 0;
  if (toTop) scroller.scrollTop += box.top - top - margin;
  else if (box.top < top + margin || box.bottom > top + height) scroller.scrollTop += box.top - top - height / 2;
}

export interface SittingTarget {
  legIndex: number;
  /** A question key, or the bare RC question id the Review queue links with. */
  question: string;
}

export default function SittingQuestions({ parts, title, self, backLabel, initialTarget, showPracticeLinks = false }: {
  parts: SittingPart[];
  title: string;
  /** The student reading their own work. */
  self: boolean;
  backLabel: string;
  initialTarget?: SittingTarget | null;
  showPracticeLinks?: boolean;
}) {
  const [onlyMissed, setOnlyMissed] = React.useState(false);
  const [open, setOpen] = React.useState<{ partId: string; index: number } | null>(null);
  const rows = React.useRef(new Map<string, HTMLButtonElement>());
  const sections = React.useRef(new Map<string, HTMLElement>());
  const lastViewed = React.useRef<{ partId: string; row: string } | null>(null);
  const handledTarget = React.useRef<string | null>(null);

  // A Review queue link opens its question once. Without the ref, closing the
  // question would open it again for as long as the link stays in the URL.
  React.useEffect(() => {
    if (!initialTarget) return;
    const token = `${initialTarget.legIndex}:${initialTarget.question}`;
    if (handledTarget.current === token) return;
    const part = parts.find((p) => p.legIndex === initialTarget.legIndex);
    const index = part?.questions.findIndex((q) =>
      q.key === initialTarget.question || (q.rc && String(q.rc.questionId) === initialTarget.question)) ?? -1;
    if (!part || index < 0) return;
    handledTarget.current = token;
    setOpen({ partId: part.id, index });
  }, [initialTarget, parts]);

  const openPart = open ? parts.find((p) => p.id === open.partId) : undefined;
  const openQuestion = open ? openPart?.questions[open.index] : undefined;
  React.useEffect(() => {
    if (openPart && openQuestion) lastViewed.current = { partId: openPart.id, row: rowKey(openPart, openQuestion) };
  }, [openPart, openQuestion]);

  const close = () => setOpen(null);
  const returnFocus = () => {
    if (!lastViewed.current) return;
    // The Missed filter can hide the last question viewed; its section is still there.
    const row = rows.current.get(lastViewed.current.row);
    reveal(row ?? sections.current.get(lastViewed.current.partId), !row);
  };

  const missed = parts.reduce((n, p) => n + p.questions.filter((q) => !q.correct).length, 0);
  const practiceLink = (q: SittingQuestion | undefined) => (showPracticeLinks && q?.href
    ? <a href={q.href} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-sky-800 hover:underline">
        {q.rc ? "Review in RC player" : "Practice this question"}
      </a>
    : null);

  return (
    <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label="Sections" className="lg:sticky lg:top-6 lg:self-start">
        <ul className="divide-y divide-border border-y border-border">
          {parts.map((part) => {
            const { correct, total } = partScore(part);
            return (
              <li key={part.id}>
                <button type="button"
                  onClick={() => reveal(sections.current.get(part.id), true)}
                  className="flex min-h-11 w-full items-baseline justify-between gap-3 py-3 text-left text-sm text-foreground hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                  <span className="font-medium">{partTitle(part)}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{part.status === "released" ? `${correct}/${total}` : "–"}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 inline-flex rounded-lg border border-border p-0.5 text-sm" role="group" aria-label="Show">
          {([[false, "All"], [true, `Missed (${missed})`]] as const).map(([value, label]) => (
            <button key={String(value)} type="button" aria-pressed={onlyMissed === value} onClick={() => setOnlyMissed(value)}
              className={cn("min-h-10 rounded-md px-3 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2",
                onlyMissed === value ? "bg-foreground text-background" : "text-foreground hover:bg-muted")}>
              {label}
            </button>
          ))}
        </div>
      </nav>

      <div className="min-w-0 space-y-10">
        {parts.map((part) => (
          <PartTable key={part.id} part={part} onlyMissed={onlyMissed} self={self}
            sectionRef={(node) => { if (node) sections.current.set(part.id, node); else sections.current.delete(part.id); }}
            rowRef={(q, node) => { if (node) rows.current.set(rowKey(part, q), node); else rows.current.delete(rowKey(part, q)); }}
            onOpen={(q) => setOpen({ partId: part.id, index: part.questions.indexOf(q) })} />
        ))}
      </div>

      {open && openPart && openQuestion && (openQuestion.rc
        ? <AnalyticsQuestionReview
            target={{
              kind: "rc", label: openQuestion.label, questionId: openQuestion.rc.questionId, passageId: openQuestion.rc.passageId,
              selectedAnswer: openQuestion.answer, flagged: openQuestion.flagged === true,
            }}
            backLabel={backLabel} position={`Question ${open.index + 1} of ${openPart.questions.length}`} actions={practiceLink(openQuestion)}
            onPrevious={open.index > 0 ? () => setOpen({ ...open, index: open.index - 1 }) : undefined}
            onNext={open.index < openPart.questions.length - 1 ? () => setOpen({ ...open, index: open.index + 1 }) : undefined}
            onClose={close} returnFocus={returnFocus} />
        : <LrWalk key={openPart.id} part={openPart} startIndex={open.index} title={`${title}, ${partTitle(openPart)}`} backLabel={backLabel}
            actions={practiceLink} onViewed={(q) => { lastViewed.current = { partId: openPart.id, row: rowKey(openPart, q) }; }}
            onClose={close} returnFocus={returnFocus} />)}
    </div>
  );
}

/** Saved answers in the shape the review walk reads, one section at a time. */
function walkData(part: SittingPart): SavedWalkData {
  const questionQueue = part.questions.map((q) => q.key);
  if (part.row) {
    const saved = sectionHistoryToWalkSession(part.row);
    return { ...saved, session: { ...saved.session, questionQueue } };
  }
  const reviewed = part.questions.filter((q) => q.blindReviewAnswer);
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

function LrWalk({ part, startIndex, title, backLabel, actions, onViewed, onClose, returnFocus }: {
  part: SittingPart;
  startIndex: number;
  title: string;
  backLabel: string;
  actions: (q: SittingQuestion | undefined) => React.ReactNode;
  onViewed: (q: SittingQuestion) => void;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const { isLoading } = useQuestionBank();
  const data = React.useMemo(() => walkData(part), [part]);
  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent aria-describedby={undefined}
        onCloseAutoFocus={(event) => { event.preventDefault(); returnFocus(); }}
        className="inset-0 block h-dvh w-full max-w-none translate-x-0 translate-y-0 overflow-y-auto border-0 p-0 sm:rounded-none [&>button]:hidden">
        <DialogTitle className="sr-only">Review {title}</DialogTitle>
        {isLoading
          ? <div className="min-h-dvh bg-white p-4 text-slate-900">
              <button type="button" onClick={onClose} className="min-h-11 font-semibold text-sky-800 hover:underline">{backLabel}</button>
              <p role="status" className="py-4">Loading questions…</p>
            </div>
          : <SectionReviewWalk session={data.session} brResults={data.brResults} savedCorrectAnswers={data.savedCorrectAnswers}
              savedStatsByQid={data.savedStatsByQid} variant="drill" initialTab="actual" initialShowAnswers useQuestionNumbers
              initialIndex={startIndex} notepadEnabled={false} backLabel={backLabel} onBack={onClose}
              onIndexChange={(index) => { const q = part.questions[index]; if (q) onViewed(q); }}
              headerExtras={(qid) => {
                const q = part.questions.find((item) => item.key === qid);
                return <>{actions(q)}<span className="text-sm font-semibold text-slate-800">{q?.label}</span></>;
              }} />}
      </DialogContent>
    </Dialog>
  );
}

function PartTable({ part, onlyMissed, self, sectionRef, rowRef, onOpen }: {
  part: SittingPart;
  onlyMissed: boolean;
  self: boolean;
  sectionRef: (node: HTMLElement | null) => void;
  rowRef: (q: SittingQuestion, node: HTMLButtonElement | null) => void;
  onOpen: (q: SittingQuestion) => void;
}) {
  const { correct, total } = partScore(part);
  const shown = onlyMissed ? part.questions.filter((q) => !q.correct) : part.questions;
  const notice = part.status === "sealed"
    ? part.sealedReason === "practice-test"
      ? "Answers open once the whole PrepTest is finished."
      : `Answers open once ${self ? "your" : "the"} blind review of this section is done.`
    : part.unfinished ? "This section was not finished."
    : part.status === "missing" ? "This section has no saved answers to show."
    : null;
  return (
    <section ref={sectionRef} tabIndex={-1} aria-label={partTitle(part)} className="scroll-mt-20 outline-none lg:scroll-mt-6">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-serif text-2xl font-semibold text-foreground">{partTitle(part)}</h4>
        {!notice && <p className="text-sm text-muted-foreground">{correct} of {total} right on first answer</p>}
      </div>
      {notice ? <p className="rounded-xl border border-border bg-card px-5 py-6 text-sm text-muted-foreground">{notice}</p> : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm text-card-foreground">
            <thead>
              <tr className="border-b border-border text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <th scope="col" className="w-10 py-3 pl-3 pr-1 sm:w-16 sm:px-4">Q</th>
                <th scope="col" className="px-2 py-3 sm:px-3">Question type</th>
                <th scope="col" className="px-2 py-3 sm:w-44 sm:px-3">{self ? "Your answer" : "Answer"}</th>
                <th scope="col" className="hidden w-20 px-3 py-3 sm:table-cell">Time</th>
                <th scope="col" className="py-3 sm:w-24 sm:px-4"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">No missed questions in this section.</td></tr>}
              {shown.map((q) => (
                <tr key={q.key} className="border-b border-border last:border-0">
                  <td className="py-2.5 pl-3 pr-1 font-semibold tabular-nums sm:px-4">
                    <span className="inline-flex items-center gap-1.5">{q.qnum || "–"}
                      {q.flagged && <><Flag className="h-3.5 w-3.5 text-muted-foreground" aria-hidden /><span className="sr-only">, flagged</span></>}
                    </span>
                  </td>
                  <td className="px-2 py-2.5 [overflow-wrap:anywhere] sm:px-3">{q.qtype ?? "–"}</td>
                  <td className="px-2 py-2.5 sm:px-3"><AnswerCell q={q} /></td>
                  <td className="hidden px-3 py-2.5 font-mono text-muted-foreground sm:table-cell">{fmtTime(q.timeMs)}</td>
                  <td className="py-1 pr-1 text-right sm:px-4">
                    <button type="button" ref={(node) => rowRef(q, node)} aria-label={`Review ${q.label}`} onClick={() => onOpen(q)}
                      className="min-h-11 scroll-mt-20 rounded-lg px-2 font-semibold underline-offset-4 sm:px-3 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Letters stay in the text colour. The icon and hidden text carry the outcome. */
function AnswerCell({ q }: { q: SittingQuestion }) {
  return (
    <>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        {q.correct
          ? <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
          : <X className="h-4 w-4 shrink-0 text-red-600" aria-hidden />}
        <span className="font-semibold">{q.answer ?? "Blank"}</span>
        {!q.correct && q.correctAnswer && <span aria-hidden className="text-muted-foreground">→ {q.correctAnswer}</span>}
        <span className="sr-only">{q.correct ? ", correct" : `, missed${q.correctAnswer ? `; correct answer ${q.correctAnswer}` : ""}`}</span>
      </span>
      {q.timeMs != null && <span className="block font-mono text-xs text-muted-foreground sm:hidden">{fmtTime(q.timeMs)}</span>}
      {q.blindReviewAnswer && <span className="block text-xs text-muted-foreground">Blind review: {q.blindReviewAnswer}</span>}
    </>
  );
}
