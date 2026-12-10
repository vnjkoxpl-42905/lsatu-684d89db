import * as React from "react";
import { Check, ChevronRight, Flag, X } from "lucide-react";
import { partScore, partTitle, type SittingPart, type SittingQuestion } from "@/lib/sittingReview";
import { cn } from "@/lib/utils";
import { reveal } from "./reveal";
import ReviewViewer from "./ReviewViewer";
import "./review.css";
import { fmtTime, legOf, reviewQueue, sameItem, type ReviewItem } from "./reviewQueue";
import { useReviewRoute } from "./useReviewRoute";

/**
 * A finished PrepTest or section, question by question. The student's exam
 * results and the Analytics review both render this, so they always agree.
 * Read-only: opening, filtering and stepping never write anything.
 */

const rowKey = (leg: number, q: SittingQuestion) => `${leg}:${q.key}`;
const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

export default function SittingQuestions({ parts, title, self, backLabel, headingLevel = 4, showPracticeLinks = false }: {
  parts: SittingPart[];
  title: string;
  /** The student reading their own work. */
  self: boolean;
  backLabel: string;
  /** Level of the section headings, one below the page's own. */
  headingLevel?: 2 | 4;
  showPracticeLinks?: boolean;
}) {
  const { open, onlyMissed, setOnlyMissed, openItem, stepTo, close } = useReviewRoute(parts);
  const rows = React.useRef(new Map<string, HTMLButtonElement>());
  const sections = React.useRef(new Map<number, HTMLElement>());
  const lastViewed = React.useRef<ReviewItem | null>(null);
  React.useEffect(() => { if (open) lastViewed.current = open; }, [open]);

  const all = React.useMemo(() => reviewQueue(parts, false), [parts]);
  const missed = React.useMemo(() => reviewQueue(parts, true), [parts]);
  // A link can open a question the Missed filter would hide. Then walk them all.
  // Settled when a question opens and kept until it closes, so a step never changes the list underfoot.
  const walk = React.useRef<boolean | null>(null);
  if (!open) walk.current = null;
  else walk.current ??= onlyMissed && missed.some((item) => sameItem(item, open));
  const walkMissed = walk.current === true;

  const returnFocus = () => {
    const last = lastViewed.current;
    if (!last) return;
    // The Missed filter can hide the last question viewed; its section is still there.
    const row = rows.current.get(rowKey(last.leg, last.q));
    reveal(row ?? sections.current.get(last.leg), !row);
  };

  return (
    <div className="grid gap-8 xl:grid-cols-[16rem_minmax(0,1fr)] xl:gap-10">
      <div className="flex flex-wrap items-center justify-between gap-4 xl:sticky xl:top-6 xl:flex-col xl:items-stretch xl:self-start">
        {all.length > 0 && (
          <button type="button" onClick={() => openItem((missed.length ? missed : all)[0], missed.length > 0)}
            className={cn("review-cta min-h-12 w-full rounded-xl px-6 text-sm font-semibold transition-colors sm:w-auto xl:w-full", focusRing)}>
            {missed.length ? "Review missed questions" : "Review questions"}
          </button>
        )}
        {parts.length > 1 && (
          <nav aria-label="Sections" className="order-first w-full xl:order-none">
            <ul className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] xl:grid-cols-1">
              {parts.map((part, index) => {
                const leg = legOf(part, index);
                const { correct, total } = partScore(part);
                return (
                  <li key={part.id}>
                    <button type="button"
                      onClick={() => reveal(sections.current.get(leg), true)}
                      className={cn("review-section-link flex h-full min-h-11 w-full flex-col justify-between gap-3 px-4 py-3.5 text-left text-sm text-foreground", focusRing)}>
                      <span className="flex w-full items-baseline justify-between gap-3">
                        <span className="font-medium">{partTitle(part)}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {part.unfinished ? "Not finished" : part.status === "released" ? `${correct}/${total}` : "–"}
                        </span>
                      </span>
                      <span aria-hidden className="review-meter w-full">
                        {!part.unfinished && part.status === "released" && total > 0 && <span style={{ width: `${(correct / total) * 100}%` }} />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
        {all.length > 0 && (
          <div className={"flex w-full rounded-xl border border-border bg-card p-1 text-sm sm:w-72 xl:w-full"} role="group" aria-label="Show">
            {([[false, "All"], [true, `Missed (${missed.length})`]] as const).map(([value, label]) => (
              <button key={String(value)} type="button" aria-pressed={onlyMissed === value} onClick={() => setOnlyMissed(value)}
                className={cn("min-h-11 flex-1 rounded-lg px-3 font-semibold transition-colors", focusRing,
                  onlyMissed === value ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="min-w-0 space-y-12">
        {parts.map((part, index) => {
          const leg = legOf(part, index);
          return (
            <PartTable key={part.id} part={part} onlyMissed={onlyMissed} self={self} headingLevel={headingLevel}
              sectionRef={(node) => { if (node) sections.current.set(leg, node); else sections.current.delete(leg); }}
              rowRef={(q, node) => { if (node) rows.current.set(rowKey(leg, q), node); else rows.current.delete(rowKey(leg, q)); }}
              onOpen={(q) => openItem({ leg, part, q })} />
          );
        })}
      </div>

      {open && (
        <ReviewViewer items={walkMissed ? missed : all} current={open} title={title} self={self} backLabel={backLabel}
          onlyMissed={walkMissed} showPracticeLinks={showPracticeLinks} onStep={stepTo} onClose={close} returnFocus={returnFocus} />
      )}
    </div>
  );
}

function PartTable({ part, onlyMissed, self, headingLevel, sectionRef, rowRef, onOpen }: {
  part: SittingPart;
  onlyMissed: boolean;
  self: boolean;
  headingLevel: 2 | 4;
  sectionRef: (node: HTMLElement | null) => void;
  rowRef: (q: SittingQuestion, node: HTMLButtonElement | null) => void;
  onOpen: (q: SittingQuestion) => void;
}) {
  const Heading = `h${headingLevel}` as "h2" | "h4";
  const { correct, total } = partScore(part);
  const shown = onlyMissed ? part.questions.filter((q) => !q.correct) : part.questions;
  const notice = part.status === "sealed"
    ? part.sealedReason === "practice-test"
      ? "Answers open once the whole PrepTest is finished."
      : `Answers open once ${self ? "your" : "the"} blind review of this section is done.`
    : part.unfinished ? "This section was not finished."
    : part.status === "missing" || total === 0 ? "This section has no saved answers to show."
    : null;
  return (
    <section ref={sectionRef} tabIndex={-1} aria-label={partTitle(part)} className="scroll-mt-20 outline-none lg:scroll-mt-6">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <Heading className="review-serif text-2xl font-medium text-foreground">{partTitle(part)}</Heading>
        {!notice && <p className="text-sm text-muted-foreground">{correct} of {total} right on first answer</p>}
      </div>
      {notice ? <p className="review-card px-5 py-6 text-sm text-muted-foreground">{notice}</p> : (
        <div className="review-card overflow-x-auto overflow-y-hidden">
          <table className="w-full text-sm text-card-foreground">
            <thead>
              <tr className="border-b border-border text-left text-[13px] font-medium text-muted-foreground [&>th]:font-medium">
                <th scope="col" className="w-10 py-3 pl-3 pr-1 sm:w-16 sm:px-4"><span aria-hidden>Q</span><span className="sr-only">Question</span></th>
                <th scope="col" className="px-2 py-3 sm:px-3">Question type</th>
                <th scope="col" className="px-2 py-3 sm:w-36 sm:px-3">{self ? "Your answer" : "First answer"}</th>
                <th scope="col" className="hidden w-32 px-3 py-3 sm:table-cell">Correct answer</th>
                <th scope="col" className="hidden w-20 px-3 py-3 text-right sm:table-cell">Time</th>
                <th scope="col" className="w-12 py-3"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">No missed questions in this section.</td></tr>}
              {shown.map((q) => (
                // The whole row opens the question. The button is the keyboard and screen reader way in.
                <tr key={q.key} className="cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-foreground/[0.04]"
                  onClick={() => { if (!window.getSelection()?.toString()) onOpen(q); }}>
                  <td className="py-2.5 pl-3 pr-1 font-semibold tabular-nums sm:px-4">
                    <span className="inline-flex items-center gap-1.5">{q.qnum || "–"}
                      {q.flagged && <><Flag className="h-3.5 w-3.5 text-muted-foreground" aria-hidden /><span className="sr-only">, flagged</span></>}
                    </span>
                  </td>
                  <td className="px-2 py-2.5 break-words sm:px-3">{q.qtype ?? "–"}</td>
                  <td className="px-2 py-2.5 sm:px-3"><AnswerCell q={q} /></td>
                  <td className="hidden px-3 py-2.5 font-semibold sm:table-cell">{q.correctAnswer ?? "–"}</td>
                  <td className="hidden px-3 py-2.5 text-right tabular-nums text-muted-foreground sm:table-cell">{fmtTime(q.timeMs)}</td>
                  <td className="py-0.5 pr-1 text-right">
                    <button type="button" ref={(node) => rowRef(q, node)} aria-label={`Review ${q.label}`}
                      onClick={(event) => { event.stopPropagation(); onOpen(q); }}
                      className="inline-flex h-11 w-11 scroll-mt-20 items-center justify-center rounded-lg text-muted-foreground focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2">
                      <ChevronRight className="h-4 w-4" aria-hidden />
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
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle">
        {q.correct
          ? <Check className="h-4 w-4 shrink-0 review-right" aria-hidden />
          : <X className="h-4 w-4 shrink-0 review-wrong" aria-hidden />}
        <span className={q.answer ? "font-semibold" : "text-muted-foreground"}>{q.answer ?? "Blank"}</span>
        {!q.correct && q.correctAnswer && <span aria-hidden className="text-muted-foreground sm:hidden">→ {q.correctAnswer}</span>}
        <span className="sr-only">{q.correct ? ", correct" : `, missed${q.correctAnswer ? `; correct answer ${q.correctAnswer}` : ""}`}</span>
      </span>
      {q.timeMs != null && <span className="block text-xs tabular-nums text-muted-foreground sm:hidden">{fmtTime(q.timeMs)}</span>}
      {q.blindReviewAnswer && <span className="block text-xs text-muted-foreground">Blind review: {q.blindReviewAnswer}</span>}
    </>
  );
}
