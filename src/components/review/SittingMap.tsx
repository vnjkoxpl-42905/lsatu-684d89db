import * as React from "react";
import { partScore, partTitle, type SittingPart, type SittingQuestion } from "@/lib/sittingReview";
import { fmtTime, legOf, rowKey, sealedNotice, type ReviewItem } from "./reviewQueue";

/**
 * The whole sitting as its answer sheet: a column of bubbles per question, in
 * the order sat, with its time standing on top. What was picked is filled in,
 * and a miss shows the correct answer beside it. Every column opens its
 * question. The list below says the same thing in words.
 */

const LETTERS = ["A", "B", "C", "D", "E"];
const CAP_MS = 360_000;
const FLOOR_MS = 120_000;

const outcome = (q: SittingQuestion) => (q.correct ? "right" : q.answer ? "missed" : "blank");
const inWords = (q: SittingQuestion) => {
  const credited = q.correctAnswer ? `, answer ${q.correctAnswer}` : "";
  if (q.correct) return q.answer ? `${q.answer}, right` : "Right";
  return q.answer ? `Picked ${q.answer}${credited}` : `Left blank${credited}`;
};

/** What blind review changed the answer to, if it did. */
const reviewedTo = (q: SittingQuestion) => (q.blindReviewAnswer && q.blindReviewAnswer !== q.answer ? q.blindReviewAnswer : null);

type Bubble = "right" | "missed" | "key" | "won" | "again" | "blank";

/** How one bubble is drawn. Undefined is an empty one. */
function bubble(q: SittingQuestion, letter: string): Bubble | undefined {
  if (letter === q.answer) return q.correct ? "right" : "missed";
  const credited = letter === q.correctAnswer;
  if (letter === reviewedTo(q)) return credited ? "won" : "again";
  if (!credited) return undefined;
  if (q.correct) return q.answer ? undefined : "right";
  return q.answer ? "key" : "blank";
}

const KEY: [Bubble, string][] = [
  ["right", "Right"], ["missed", "Missed"], ["key", "Correct answer"], ["blank", "Left blank, correct answer"],
  ["won", "Won back in blind review"], ["again", "Missed in blind review"],
];

/** Per answer, as everywhere else: blanks would make the pace look faster than it was. */
function pace(questions: SittingQuestion[]) {
  const answered = questions.filter((q) => q.answer && (q.timeMs ?? 0) > 0);
  const average = answered.length ? answered.reduce((sum, q) => sum + (q.timeMs ?? 0), 0) / answered.length : null;
  // One or two answers have an average but no pace to compare with.
  return { average, line: answered.length >= 3 };
}

interface Shared {
  self: boolean;
  /** False dims a bar the current filters leave out. */
  matches: (q: SittingQuestion) => boolean;
  markRef: (key: string, node: HTMLButtonElement | null) => void;
  onOpen: (item: ReviewItem) => void;
}

export default function SittingMap({ parts, onJump, action, ...shared }: Shared & {
  parts: SittingPart[];
  onJump: (leg: number) => void;
  action?: React.ReactNode;
}) {
  const open = parts.filter((part) => !sealedNotice(part, shared.self)).flatMap((part) => part.questions);
  const longest = Math.max(0, ...open.map((q) => q.timeMs ?? 0));
  const readingTimed = open.some((q) => q.rc && (q.timeMs ?? 0) > 0);
  const lines = parts.some((part) => !sealedNotice(part, shared.self) && pace(part.questions).line);
  const top = Math.max(FLOOR_MS, Math.min(CAP_MS, longest));
  return (
    <section aria-label="Every question at a glance" className="review-card px-5 py-5 sm:px-7 sm:py-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 sm:flex-1">
          <p aria-hidden className="review-serif text-2xl font-medium">{shared.self ? "Your answer sheet" : "Answer sheet"}</p>
          <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">
            {longest > 0 && `The bar above each question is its time${lines ? ", and the line is the average" : ""}. `}Select a question to open it.
            {longest > CAP_MS && ` Bars stop at ${fmtTime(CAP_MS)}.`}
            {/* The clock runs while the passage is read, so a passage's first bar is not a slow question. */}
            {readingTimed && " A passage's first question includes the time spent reading it."}
          </p>
        </div>
        {action}
      </div>
      <ul aria-hidden className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-muted-foreground">
        {KEY.filter(([kind]) => open.some((q) => LETTERS.some((l) => bubble(q, l) === kind))).map(([kind, label]) => (
          <li key={kind} className="flex items-center gap-2"><span className="sheet-bubble sheet-key" data-state={kind} />{label}</li>
        ))}
      </ul>
      <div className="sheet mt-6"><div className="sheet-parts">
        {parts.map((part, index) => (
          <Sheet key={part.id} part={part} leg={legOf(part, index)} top={top} timed={longest > 0} only={parts.length === 1} jump={onJump} {...shared} />
        ))}
      </div></div>
    </section>
  );
}

function Sheet({ part, leg, top, timed, only, self, jump, matches, markRef, onOpen }: Shared & {
  part: SittingPart;
  leg: number;
  top: number;
  /** Any time saved in the whole sitting. Without it there are no bars. */
  timed: boolean;
  /** The only section, so the page title has already named it. */
  only: boolean;
  jump: (leg: number) => void;
}) {
  const { questions } = part;
  const [tabStop, setTabStop] = React.useState(0);
  const [shown, setShown] = React.useState<{ index: number; x: number; y: number } | null>(null);
  const strip = React.useRef<HTMLDivElement>(null);
  const notice = sealedNotice(part, self);
  const { correct, total } = partScore(part);
  const { average, line } = pace(questions);
  const height = (ms: number | null) => Math.min(100, ((ms ?? 0) / top) * 100);
  const name = partTitle(part);

  // One Tab stop for the strip, then arrows along it. 26 stops a section would bury the list.
  const onKeyDown = (event: React.KeyboardEvent) => {
    const to = { ArrowRight: tabStop + 1, ArrowLeft: tabStop - 1, Home: 0, End: questions.length - 1 }[event.key];
    if (to === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    strip.current?.querySelectorAll<HTMLButtonElement>("button")[Math.max(0, Math.min(questions.length - 1, to))]?.focus();
  };
  // Measured from the column itself, because a phone wraps the sheet onto two lines.
  const show = (index: number, column: HTMLElement) => setShown({
    index, y: column.offsetTop, x: ((column.offsetLeft + column.offsetWidth / 2) / (strip.current?.offsetWidth || 1)) * 100,
  });
  const q = shown && questions[shown.index];

  return (
    <div className="sheet-part" data-few={(!only && !notice && questions.length < 4) || undefined} data-untimed={!questions.some((q) => (q.timeMs ?? 0) > 0) || undefined} style={{ "--n": Math.max(questions.length, notice ? 12 : 1) } as React.CSSProperties}>
      {(!only || notice) && (
        <div className="sheet-part-name">
          {only
            ? <p className="text-sm font-semibold">{name}</p>
            : <button type="button" onClick={() => jump(leg)} className="review-strip-name">{name}</button>}
          {!notice && (
            <p className="text-[13px] tabular-nums text-muted-foreground">
              <span className="whitespace-nowrap">{correct} of {total} right</span>
              {average !== null && <span className="whitespace-nowrap"> · {fmtTime(average)} per answer</span>}
            </p>
          )}
        </div>
      )}
      {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : (
        <div ref={strip} role="group" aria-label={`${name}, question by question`} onKeyDown={onKeyDown}
          onBlur={() => setShown(null)} onMouseLeave={() => setShown(null)} className="sheet-columns">
          {questions.map((question, i) => (
            <button key={question.key} type="button" tabIndex={i === tabStop ? 0 : -1} className="sheet-column"
              ref={(node) => markRef(rowKey(leg, question), node)} style={{ "--i": i } as React.CSSProperties}
              data-outcome={outcome(question)} data-dim={matches(question) ? undefined : "true"}
              aria-label={`Question ${question.qnum || i + 1}, ${question.qtype ? `${question.qtype}, ` : ""}${inWords(question)}${reviewedTo(question) ? `, blind review ${reviewedTo(question)}` : ""}${question.timeMs ? `, ${fmtTime(question.timeMs)}` : ""}`}
              onMouseEnter={(event) => show(i, event.currentTarget)}
              onFocus={(event) => { setTabStop(i); show(i, event.currentTarget); }}
              onClick={() => onOpen({ leg, part, q: question })}>
              {timed && (
                <span className="sheet-time">
                  {line && average !== null && <i style={{ bottom: `${height(average)}%` }} />}
                  {(question.timeMs ?? 0) > 0 && <span style={{ height: `max(3px, ${height(question.timeMs)}%)` }} />}
                </span>
              )}
              {LETTERS.map((letter) => {
                const state = bubble(question, letter);
                return <span key={letter} aria-hidden className="sheet-bubble" data-state={state}>{state && letter}</span>;
              })}
              <span aria-hidden className="sheet-number">{question.qnum || i + 1}</span>
            </button>
          ))}
          {q && (
            <div aria-hidden className="review-tip" style={{ top: shown.y, left: `${shown.x}%`, transform: `translate(-${shown.x}%, calc(-100% - 6px))` }}>
              <strong>Question {q.qnum || shown.index + 1}{q.qtype ? ` · ${q.qtype}` : ""}</strong>
              <span>{inWords(q)}{q.timeMs ? ` · ${fmtTime(q.timeMs)}` : ""}</span>
              {reviewedTo(q) && <span>Blind review: {reviewedTo(q)}, {reviewedTo(q) === q.correctAnswer ? "right" : "missed"}</span>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
