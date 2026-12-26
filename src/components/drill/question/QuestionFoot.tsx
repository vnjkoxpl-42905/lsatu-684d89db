import * as React from "react";
import { Flag } from "lucide-react";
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
  jumpEnabled: boolean;
  jumpDisabledReason?: string;
  /** A full section uses the printed number, which can have gaps. */
  useOfficialQuestionNumbers?: boolean;
  onJumpTo: (index: number) => void;
}

/**
 * One button per question. A number is a place to go, never a verdict: it says
 * where you are, what you answered and what you flagged (ADR 0011).
 */
export function QuestionNumbers({ questionQueue, currentIndex, answeredQids, flaggedQids, jumpEnabled, jumpDisabledReason, useOfficialQuestionNumbers, onJumpTo }: NumbersProps) {
  const strip = React.useRef<HTMLOListElement>(null);
  React.useLayoutEffect(() => {
    const row = strip.current;
    const now = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !now) return;
    const rowBox = row.getBoundingClientRect();
    const nowBox = now.getBoundingClientRect();
    row.scrollLeft += nowBox.left + nowBox.width / 2 - (rowBox.left + rowBox.width / 2);
  }, [currentIndex, questionQueue.length]);

  return (
    <ol className="q-nums" ref={strip} aria-label="Questions">
      {questionQueue.map((qid, index) => {
        const printed = Number(/-Q(\d+)$/.exec(qid)?.[1]);
        const number = useOfficialQuestionNumbers && Number.isFinite(printed) ? printed : index + 1;
        const current = index === currentIndex;
        const answered = answeredQids.has(qid);
        const flagged = flaggedQids?.has(qid) ?? false;
        const blocked = !jumpEnabled && !current;
        return (
          <li key={qid}>
            <button
              type="button"
              onClick={() => { if (!current) onJumpTo(index); }}
              disabled={blocked}
              aria-current={current ? "true" : undefined}
              data-done={answered}
              title={blocked ? jumpDisabledReason : undefined}
              aria-label={`Question ${number}${flagged ? ", flagged" : ""}${answered ? ", answered" : ""}${current ? ", current" : ""}${blocked && jumpDisabledReason ? `, ${jumpDisabledReason}` : ""}`}
            >
              {number}
              {flagged && <Flag size={13} aria-hidden />}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

interface Props {
  /** Leaves the drill. A timed section ends from the top bar instead. */
  end?: FootAction;
  /** Smart Drill picks each question as it goes, so it has no numbers to show. */
  numbers?: NumbersProps;
  progress?: React.ReactNode;
  /** A section's opt-in reveal while working. */
  reveal?: { on: boolean; onChange: (next: boolean) => void };
  actions: FootAction[];
}

export default function QuestionFoot({ end, numbers, progress, reveal, actions }: Props) {
  const button = ({ label, ariaLabel, onClick, disabled, title, main }: FootAction, className = "") => (
    <button key={label} type="button" className={`q-pill ${className}`} data-main={main} onClick={onClick} disabled={disabled} aria-label={ariaLabel} title={title}>{label}</button>
  );
  return (
    <footer className="q-foot">
      {end && button(end, "q-quiet")}
      {numbers ? <QuestionNumbers {...numbers} /> : progress ? <div className="q-progress">{progress}</div> : <span className="q-gap" />}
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
