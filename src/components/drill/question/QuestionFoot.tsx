import * as React from "react";
import { Check, Flag, X } from "lucide-react";
import { Switch } from "@/components/ui/switch";

interface FootAction {
  label: string;
  /** Only where the visible word needs more context. */
  ariaLabel?: string;
  onClick: () => void;
  disabled?: boolean;
  /** Why it is off, or what it does. */
  title?: string;
  main?: boolean;
}

interface NumbersProps {
  questionQueue: string[];
  currentIndex: number;
  answeredQids: ReadonlySet<string>;
  /** The student's own marker. It never says whether an answer was right. */
  flaggedQids?: ReadonlySet<string>;
  /** Blind review: questions worth a second look. It never says why, or how they went. */
  recommendedQids?: ReadonlySet<string>;
  jumpEnabled: boolean;
  jumpDisabledReason?: string;
  /** A full section uses the printed number, which can have gaps. */
  useOfficialQuestionNumbers?: boolean;
  onJumpTo: (index: number) => void;
  /** Reading Comprehension: how the numbers divide into passages, in order. */
  passages?: { label: string; size: number }[];
  /** The whole accessible name, where "Question 4" does not say enough. */
  nameFor?: (index: number) => string;
  /** Only once the answers to a question are out. Never while it is being worked. */
  verdictFor?: (index: number) => "correct" | "incorrect" | undefined;
}

/**
 * One button per question. A number is a place to go, never a verdict: it says
 * where you are, what you answered and what you flagged (ADR 0011). The Reading
 * Comprehension drill is the one exception, and only after it reveals answers.
 */
export function QuestionNumbers({ questionQueue, currentIndex, answeredQids, flaggedQids, recommendedQids, jumpEnabled, jumpDisabledReason, useOfficialQuestionNumbers, onJumpTo, passages, nameFor, verdictFor }: NumbersProps) {
  const strip = React.useRef<HTMLElement>(null);
  React.useLayoutEffect(() => {
    const row = strip.current;
    const now = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !now) return;
    const rowBox = row.getBoundingClientRect();
    const nowBox = now.getBoundingClientRect();
    row.scrollLeft += nowBox.left + nowBox.width / 2 - (rowBox.left + rowBox.width / 2);
  }, [currentIndex, questionQueue.length]);

  const buttons = questionQueue.map((qid, index) => {
    const printed = Number(/-Q(\d+)$/.exec(qid)?.[1]);
    const number = useOfficialQuestionNumbers && Number.isFinite(printed) ? printed : index + 1;
    const current = index === currentIndex;
    const answered = answeredQids.has(qid);
    const flagged = flaggedQids?.has(qid) ?? false;
    const recommended = recommendedQids?.has(qid) ?? false;
    const blocked = !jumpEnabled && !current;
    const verdict = verdictFor?.(index);
    return (
      <li key={qid}>
        <button
          type="button"
          onClick={() => { if (!current) onJumpTo(index); }}
          disabled={blocked}
          aria-current={current ? "true" : undefined}
          data-done={answered}
          data-recommended={recommended || undefined}
          data-verdict={verdict}
          title={blocked ? jumpDisabledReason : undefined}
          aria-label={nameFor?.(index) ?? `Question ${number}${flagged ? ", flagged" : ""}${answered ? ", answered" : ""}${recommended ? ", recommended" : ""}${current ? ", current" : ""}${blocked && jumpDisabledReason ? `, ${jumpDisabledReason}` : ""}`}
        >
          {number}
          {flagged && <Flag size={13} aria-hidden />}
          {verdict && <i aria-hidden>{verdict === "correct" ? <Check size={11} strokeWidth={3.4} /> : <X size={11} strokeWidth={3.4} />}</i>}
        </button>
      </li>
    );
  });

  if (!passages) return <ol className="q-nums" ref={strip as React.Ref<HTMLOListElement>} aria-label="Questions">{buttons}</ol>;
  let start = 0;
  return (
    <div className="q-nums" ref={strip as React.Ref<HTMLDivElement>} role="group" aria-label="Questions">
      {passages.map(({ label, size }) => {
        const own = buttons.slice(start, start += size);
        return <ol key={label} className="q-set" aria-label={label} title={label}>{own}</ol>;
      })}
    </div>
  );
}

interface Props {
  /** Leaves the drill. A timed section ends from the top bar instead. */
  end?: FootAction;
  /** Smart Drill picks each question as it goes, so it has no numbers to show. */
  numbers?: NumbersProps;
  /** A surface's own numbers and steps, in place of `numbers`. */
  pager?: React.ReactNode;
  progress?: React.ReactNode;
  /** A section's opt-in reveal while working. */
  reveal?: { on: boolean; onChange: (next: boolean) => void };
  actions: FootAction[];
}

export default function QuestionFoot({ end, numbers, pager, progress, reveal, actions }: Props) {
  const button = ({ label, ariaLabel, onClick, disabled, title, main }: FootAction, className = "") => (
    <button key={label} type="button" className={`q-pill ${className}`} data-main={main} onClick={onClick} disabled={disabled} aria-label={ariaLabel} title={title}>{label}</button>
  );
  return (
    <footer className="q-foot">
      {end && button(end, "q-quiet")}
      {pager ?? (numbers ? <QuestionNumbers {...numbers} /> : !progress && <span className="q-gap" />)}
      {progress && !numbers && <div className="q-progress" data-beside={!!pager}>{progress}</div>}
      {reveal && (
        <label className="q-reveal" title="Shows the answer and explanation as you work. Off by default, and how a real section behaves.">
          <Switch checked={reveal.on} onCheckedChange={reveal.onChange} aria-label="Reveal answers and explanations while working" />
          Reveal answers
        </label>
      )}
      <div className="q-moves">{actions.map((action) => button(action))}</div>
    </footer>
  );
}
