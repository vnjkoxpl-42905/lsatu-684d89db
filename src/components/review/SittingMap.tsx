import * as React from "react";
import { partScore, partTitle, type SittingPart, type SittingQuestion } from "@/lib/sittingReview";
import { fmtTime, legOf, rowKey, sealedNotice, type ReviewItem } from "./reviewQueue";

/**
 * The whole sitting at once: one bar per question, in the order sat. Height is
 * the time spent and colour is the outcome, so a slow miss stands out. Every
 * bar opens its question. The list below says the same thing in words.
 */

const CAP_MS = 360_000;
const FLOOR_MS = 120_000;

const outcome = (q: SittingQuestion) => (q.correct ? "right" : q.answer ? "missed" : "blank");
const inWords = (q: SittingQuestion) => {
  const credited = q.correctAnswer ? `, answer ${q.correctAnswer}` : "";
  if (q.correct) return q.answer ? `${q.answer}, right` : "Right";
  return q.answer ? `Picked ${q.answer}${credited}` : `Left blank${credited}`;
};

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
  const top = Math.max(FLOOR_MS, Math.min(CAP_MS, longest));
  return (
    <section aria-label="Every question at a glance" className="review-card px-5 py-5 sm:px-7 sm:py-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 sm:flex-1">
          <p aria-hidden className="review-serif text-2xl font-medium">Every question</p>
          <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">
            {longest > 0 ? "Taller bars took longer. Select one to open it." : "Select a bar to open the question."}
            {longest > CAP_MS && ` Bars stop at ${fmtTime(CAP_MS)}.`}
            {/* The clock runs while the passage is read, so a passage's first bar is not a slow question. */}
            {readingTimed && " A passage's first question includes the time spent reading it."}
          </p>
        </div>
        {action}
      </div>
      <ul aria-hidden className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted-foreground">
        {([["right", "Right"], ["missed", "Missed"], ["blank", "Left blank"]] as const)
          .filter(([kind]) => open.some((q) => outcome(q) === kind))
          .map(([kind, label]) => (
            <li key={kind} className="flex items-center gap-2"><span className="review-key" data-outcome={kind} />{label}</li>
          ))}
      </ul>
      <div className="mt-6 space-y-6">
        {parts.map((part, index) => (
          <Strip key={part.id} part={part} leg={legOf(part, index)} top={top} jump={parts.length > 1 ? onJump : undefined} {...shared} />
        ))}
      </div>
    </section>
  );
}

function Strip({ part, leg, top, self, jump, matches, markRef, onOpen }: Shared & {
  part: SittingPart;
  leg: number;
  top: number;
  jump?: (leg: number) => void;
}) {
  const { questions } = part;
  const [tabStop, setTabStop] = React.useState(0);
  const [shown, setShown] = React.useState<number | null>(null);
  const strip = React.useRef<HTMLDivElement>(null);
  const notice = sealedNotice(part, self);
  const { correct, total } = partScore(part);
  // Per answer, as everywhere else: blanks would make the pace look faster than it was.
  const answered = questions.filter((q) => q.answer && (q.timeMs ?? 0) > 0);
  const average = answered.length ? answered.reduce((sum, q) => sum + (q.timeMs ?? 0), 0) / answered.length : null;
  const timed = questions.some((q) => (q.timeMs ?? 0) > 0);
  const height = (ms: number | null) => (!timed ? 45 : Math.max(7, Math.min(100, ((ms ?? 0) / top) * 100)));
  const name = partTitle(part);

  // One Tab stop for the strip, then arrows along it. 26 stops a section would bury the list.
  const onKeyDown = (event: React.KeyboardEvent) => {
    const to = { ArrowRight: tabStop + 1, ArrowLeft: tabStop - 1, Home: 0, End: questions.length - 1 }[event.key];
    if (to === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    strip.current?.querySelectorAll<HTMLButtonElement>("button")[Math.max(0, Math.min(questions.length - 1, to))]?.focus();
  };
  const q = shown === null ? null : questions[shown];
  const at = shown === null ? 0 : ((shown + 0.5) / questions.length) * 100;

  return (
    <div className="review-strip-row">
      <div className="min-w-0">
        {jump
          ? <button type="button" onClick={() => jump(leg)} className="review-strip-name">{name}</button>
          : <p className="text-sm font-semibold">{name}</p>}
        {!notice && (
          <p className="mt-0.5 text-[13px] tabular-nums text-muted-foreground">
            <span className="whitespace-nowrap">{correct} of {total} right</span>
            {average !== null && <span className="whitespace-nowrap"> · {fmtTime(average)} per answer</span>}
          </p>
        )}
      </div>
      {notice ? <p className="self-center text-sm text-muted-foreground">{notice}</p> : (
        <div className="relative min-w-0" onMouseLeave={() => setShown(null)}>
          <div ref={strip} role="group" aria-label={`${name}, question by question`} onKeyDown={onKeyDown}
            onBlur={() => setShown(null)} className="review-strip">
            {average !== null && <span aria-hidden className="review-strip-average" style={{ bottom: `${height(average)}%` }} />}
            {questions.map((question, i) => (
              <button key={question.key} type="button" tabIndex={i === tabStop ? 0 : -1} className="review-mark"
                ref={(node) => markRef(rowKey(leg, question), node)}
                data-outcome={outcome(question)} data-dim={matches(question) ? undefined : "true"}
                aria-label={`Question ${question.qnum || i + 1}, ${question.qtype ? `${question.qtype}, ` : ""}${inWords(question)}${question.timeMs ? `, ${fmtTime(question.timeMs)}` : ""}`}
                onMouseEnter={() => setShown(i)} onFocus={() => { setTabStop(i); setShown(i); }}
                onClick={() => onOpen({ leg, part, q: question })}>
                <span style={{ height: `${height(question.timeMs)}%` }} />
              </button>
            ))}
          </div>
          <div aria-hidden className="review-strip-axis">
            {questions.map((question, i) => <span key={question.key}>{i === 0 || (i + 1) % 5 === 0 ? question.qnum || i + 1 : ""}</span>)}
          </div>
          {q && (
            <div aria-hidden className="review-tip" style={{ left: `${at}%`, transform: `translateX(-${at}%)` }}>
              <strong>Question {q.qnum || shown! + 1}{q.qtype ? ` · ${q.qtype}` : ""}</strong>
              <span>{inWords(q)}{q.timeMs ? ` · ${fmtTime(q.timeMs)}` : ""}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
