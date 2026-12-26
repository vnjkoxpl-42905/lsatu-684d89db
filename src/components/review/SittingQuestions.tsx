import * as React from "react";
import { Check, ChevronRight, Flag, X } from "lucide-react";
import { partScore, partTitle, type SittingPart, type SittingQuestion } from "@/lib/sittingReview";
import { cn } from "@/lib/utils";
import { reveal } from "./reveal";
import MissedTypes from "./MissedTypes";
import ReviewViewer from "./ReviewViewer";
import SittingMap from "./SittingMap";
import "./review.css";
import { fmtTime, legOf, missedTypes, reviewQueue, rowKey, sealedNotice, type ReviewItem } from "./reviewQueue";
import { useReviewRoute } from "./useReviewRoute";

/**
 * A finished PrepTest or section, question by question. The student's exam
 * results and the Analytics review both render this, so they always agree.
 * Read-only: opening, filtering and stepping never write anything.
 */

/** A question never reached has no time to give. */
const spent = (q: SittingQuestion) => (q.answer || q.timeMs ? q.timeMs : null);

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
  const { open, onlyMissed, setOnlyMissed, type, setType, openItem, stepTo, close } = useReviewRoute(parts);
  const rows = React.useRef(new Map<string, HTMLButtonElement>());
  const marks = React.useRef(new Map<string, HTMLButtonElement>());
  const sections = React.useRef(new Map<number, HTMLElement>());
  const lastViewed = React.useRef<ReviewItem | null>(null);
  const fromMap = React.useRef(false);
  React.useEffect(() => { if (open) lastViewed.current = open; }, [open]);

  const all = React.useMemo(() => reviewQueue(parts, false), [parts]);
  const missed = React.useMemo(() => reviewQueue(parts, true), [parts]);
  const types = React.useMemo(() => missedTypes(all), [all]);
  // A type from an old or edited link that this sitting never had narrows nothing.
  const onlyType = type && all.some((item) => item.q.qtype === type) ? type : null;
  const listed = (q: SittingQuestion) => (!onlyMissed || !q.correct)
    && (!onlyType || (q.qtype === onlyType && (!onlyMissed || Boolean(q.answer))));

  // A link, or the map, can open a question the filters would hide. Then walk them all.
  // Settled when a question opens and kept until it closes, so a step never changes the list underfoot.
  const walk = React.useRef<boolean | null>(null);
  if (!open) walk.current = null;
  else walk.current ??= listed(open.q);
  const walkListed = walk.current === true;

  const returnFocus = () => {
    const last = lastViewed.current;
    if (!last) return;
    // The filters can hide the last question viewed; its section, or the map, is still there.
    const key = rowKey(last.leg, last.q);
    const place = fromMap.current ? marks.current.get(key) : rows.current.get(key);
    const section = sections.current.get(last.leg);
    reveal(place ?? section ?? marks.current.get(key), !place && !!section);
  };
  const openFrom = (map: boolean, item: ReviewItem) => { fromMap.current = map; openItem(item); };
  const showTypes = types.length > 1;
  const missedHere = onlyType ? missed.filter((item) => item.q.qtype === onlyType && item.q.answer).length : missed.length;

  return (
    <div className="space-y-10">
      {all.length > 0 && (
        <SittingMap parts={parts} self={self} matches={listed}
          markRef={(key, node) => { if (node) marks.current.set(key, node); else marks.current.delete(key); }}
          onOpen={(item) => openFrom(true, item)} onJump={(leg) => reveal(sections.current.get(leg), true)}
          action={(
            <button type="button" onClick={() => { fromMap.current = false; openItem((missed.length ? missed : all)[0], missed.length > 0, true); }}
              className={cn("review-cta min-h-12 w-full rounded-xl px-6 text-sm font-semibold transition-colors sm:w-auto", focusRing)}>
              {missed.length ? "Review missed questions" : "Review questions"}
            </button>
          )} />
      )}

      <div className={cn("grid gap-10", showTypes && "xl:grid-cols-[17rem_minmax(0,1fr)] xl:gap-12")}>
        {showTypes && (
          <div className="xl:sticky xl:top-6 xl:self-start"><MissedTypes types={types} selected={onlyType} onSelect={setType} /></div>
        )}
        <div className="min-w-0 space-y-10">
          {all.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex w-full rounded-xl border border-border bg-card p-1 text-sm sm:w-72" role="group" aria-label="Show">
                {([[false, "All"], [true, `Missed (${missedHere})`]] as const).map(([value, label]) => (
                  <button key={String(value)} type="button" aria-pressed={onlyMissed === value} onClick={() => setOnlyMissed(value)}
                    className={cn("min-h-11 flex-1 rounded-lg px-3 font-semibold transition-colors", focusRing,
                      onlyMissed === value ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}>
                    {label}
                  </button>
                ))}
              </div>
              {onlyType && (
                <button type="button" onClick={() => setType(null)} aria-label={`Stop showing only ${onlyType}`}
                  className={cn("inline-flex min-h-11 items-center gap-2 rounded-xl border border-foreground bg-card px-4 text-sm font-semibold", focusRing)}>
                  {onlyType}<X className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
          )}
          {parts.map((part, index) => {
            const leg = legOf(part, index);
            const shown = part.questions.filter(listed);
            // Looking for one type: a section without it has nothing to say.
            if (onlyType && !shown.length) return null;
            return (
              <PartTable key={part.id} part={part} shown={shown} self={self} headingLevel={headingLevel}
                sectionRef={(node) => { if (node) sections.current.set(leg, node); else sections.current.delete(leg); }}
                rowRef={(q, node) => { if (node) rows.current.set(rowKey(leg, q), node); else rows.current.delete(rowKey(leg, q)); }}
                onOpen={(q) => openFrom(false, { leg, part, q })} />
            );
          })}
        </div>
      </div>

      {open && (
        <ReviewViewer items={walkListed ? all.filter((item) => listed(item.q)) : all} current={open} title={title} self={self} backLabel={backLabel}
          onlyMissed={walkListed && onlyMissed} showPracticeLinks={showPracticeLinks} onStep={stepTo} onClose={close} returnFocus={returnFocus} />
      )}
    </div>
  );
}

function PartTable({ part, shown, self, headingLevel, sectionRef, rowRef, onOpen }: {
  part: SittingPart;
  /** The questions the filters let through. */
  shown: SittingQuestion[];
  self: boolean;
  headingLevel: 2 | 4;
  sectionRef: (node: HTMLElement | null) => void;
  rowRef: (q: SittingQuestion, node: HTMLButtonElement | null) => void;
  onOpen: (q: SittingQuestion) => void;
}) {
  const Heading = `h${headingLevel}` as "h2" | "h4";
  const { correct, total } = partScore(part);
  const notice = sealedNotice(part, self);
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
                  <td className={cn("hidden px-3 py-2.5 sm:table-cell", q.correct ? "text-muted-foreground" : "font-semibold")}>{q.correctAnswer ?? "–"}</td>
                  <td className="hidden px-3 py-2.5 text-right tabular-nums text-muted-foreground sm:table-cell">{fmtTime(spent(q))}</td>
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

/** A miss is a filled letter; a right answer stays quiet. Hidden text says both. */
function AnswerCell({ q }: { q: SittingQuestion }) {
  return (
    <>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle">
        {!q.correct && q.answer
          ? <span className="review-letter review-letter-wrong">{q.answer}</span>
          : <>
            <span className="inline-flex w-6 shrink-0 justify-center">
              {q.correct ? <Check className="h-4 w-4 review-right" aria-hidden /> : <X className="h-4 w-4 review-wrong" aria-hidden />}
            </span>
            <span className="text-muted-foreground">{q.answer ?? "Blank"}</span>
          </>}
        {!q.correct && q.correctAnswer && <span aria-hidden className="font-semibold sm:hidden">→ {q.correctAnswer}</span>}
        <span className="sr-only">{q.correct ? ", correct" : `, missed${q.correctAnswer ? `; correct answer ${q.correctAnswer}` : ""}`}</span>
      </span>
      {spent(q) != null && <span className="block text-xs tabular-nums text-muted-foreground sm:hidden">{fmtTime(spent(q))}</span>}
      {q.blindReviewAnswer && <span className="block text-xs text-muted-foreground">Blind review: {q.blindReviewAnswer}</span>}
    </>
  );
}
