import * as React from "react";
import { ArrowRight, Check, ChevronDown, Flag } from "lucide-react";
import { cn } from "@/lib/utils";
import "./review.css";

/** One question in a student's own report. The row opens it; the arrow shows what else was saved about it. */
export default function ReviewRow({ number, flagged, type, notes, bar, clock, picked, correct, credited, details, expanded, onToggle, onOpen }: {
  number: number;
  flagged?: boolean;
  type: string;
  /** Short facts under the type: level, after time, changed. */
  notes: string[];
  /** The time, drawn. Wide screens only. */
  bar?: React.ReactNode;
  /** Null for a question never reached. */
  clock: string | null;
  /** Null when it was left blank. */
  picked: string | null;
  correct: boolean;
  credited: string;
  /** Null when nothing more was saved. */
  details: React.ReactNode;
  expanded: boolean;
  onToggle: () => void;
  onOpen?: (trigger: HTMLElement) => void;
}) {
  const panel = React.useId();
  return (
    <li>
      <div className="flex items-stretch">
        <button type="button" className="review-row"
          aria-expanded={onOpen ? undefined : expanded}
          onClick={(event) => (onOpen ? onOpen(event.currentTarget) : onToggle())}>
          <span className="review-row-number">
            Q{number}
            {flagged && <><Flag className="ml-1.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden /><span className="sr-only">, flagged</span></>}
          </span>{" "}
          <span className="review-row-type">
            <span className="font-medium">{type}</span>{" "}
            <span className="mt-0.5 flex flex-wrap gap-x-2.5 text-[13px] text-muted-foreground">
              {notes.map((note) => <span key={note}>{note}</span>)}
            </span>
          </span>{" "}
          <span aria-hidden className="review-row-time">{bar}</span>
          <span className="review-row-clock">{clock ?? <span className="review-row-none">–</span>}</span>{" "}
          <span className="review-row-answer">
            {correct
              ? <><Check className="h-4 w-4 review-right" aria-hidden /><span className="text-muted-foreground">{picked}</span><span className="sr-only">, correct</span></>
              : <>
                {picked
                  ? <span className="review-letter review-letter-wrong">{picked}</span>
                  : <span className="text-muted-foreground">Blank</span>}
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                <span className="sr-only">, missed; correct answer </span>
                <span className="font-semibold">{credited}</span>
              </>}
          </span>
        </button>
        {details ? (
          <button type="button" className="review-row-more" aria-expanded={expanded} aria-controls={panel}
            aria-label={`More about question ${number}`} onClick={onToggle}>
            <ChevronDown className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", expanded && "rotate-180")} aria-hidden />
          </button>
        ) : <span aria-hidden className="w-12 shrink-0" />}
      </div>
      {details && <div id={panel} hidden={!expanded} className="space-y-4 px-4 pb-5 pt-1 text-sm sm:pl-[5.5rem] sm:pr-14">{details}</div>}
    </li>
  );
}

export interface ChoiceShare { letter: string; percent: number }

export function TestTakers({ choices, credited }: { choices: ChoiceShare[]; credited: string }) {
  return (
    <div role="group" aria-label="Test takers">
      <p aria-hidden="true" className="text-muted-foreground">What test takers picked</p>
      <ul className="mt-2 grid max-w-lg grid-cols-5 gap-2 sm:gap-4">
        {choices.map(({ letter, percent }) => (
          <li key={letter} className={cn("tabular-nums", letter === credited ? "font-semibold" : "text-muted-foreground")}>
            <span className="flex justify-between gap-1 text-[13px]">
              <span>{letter}</span>{" "}
              <span>{percent}%</span>
            </span>
            <span aria-hidden="true" className="review-share" data-credited={letter === credited || undefined}>
              <i style={{ width: `${percent}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
