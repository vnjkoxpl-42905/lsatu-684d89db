import * as React from "react";
import QuestionPane from "@/components/drill/question/QuestionPane";
import type { InlineChoiceNotes } from "@/components/drill/official/InlineChoiceExplanation";
import { captureSelectionAcross, type HighlightMode } from "@/lib/highlightUtils";
import type { LRQuestion } from "@/lib/questionLoader";
import type { Action, Item, Side } from "./model";

/** Both laptops draw the question at this width and scale it to fit, so the lines break in the same places. */
const PAGE = 1280;
/** Any narrower and it would be too small to read, so it becomes an ordinary page. */
const NARROW = 1000;
const TEXT = 17;
const nothing = () => {};

interface Props {
  question: LRQuestion; number: number; item: Item; side: Side; name: string; send: (e: Action) => void;
  mode: HighlightMode; size: number; search: string; locked: boolean; notes: InlineChoiceNotes | null;
  /** The card, over the choices. */
  children?: React.ReactNode;
}

/** The ordinary question page, the same on both laptops. */
export function LiveQuestion({ question: q, number, item, side, name, send, mode, size, search, locked, notes, children }: Props) {
  const box = React.useRef<HTMLDivElement>(null);
  const [fit, setFit] = React.useState({ w: 0, h: 0 });
  React.useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setFit({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const wide = fit.w >= NARROW;
  const k = wide ? fit.w / PAGE : 1;
  const student = side === "s";
  const theirs = (e: Action) => { if (student && !locked) send(e); };

  return (
    <div className="live-box" ref={box}>
      <div className="live-sheet" data-wide={wide} style={{ width: wide ? PAGE : "100%", height: fit.h ? fit.h / k : "100%", transform: k === 1 ? undefined : `scale(${k})`, ["--live-text" as string]: `${TEXT * size}px` }}>
        <div className="live-work">
          {fit.w > 0 && (
            <QuestionPane
              question={{ qid: q.qid, stimulus: q.stimulus ?? "", questionStem: q.questionStem, answerChoices: q.answerChoices }}
              displayNumber={number}
              selectedAnswer={item.pick}
              eliminatedAnswers={new Set(item.out)}
              isFlagged={item.flagged}
              flagReadOnly={!student}
              answerRevealed={item.shown}
              correctAnswer={item.shown ? q.correctAnswer : undefined}
              inlineNotes={item.why ? notes : null}
              interactionLocked={locked}
              highlights={item.marks}
              highlightMode={mode}
              searchTerm={search}
              fontScale={size}
              pickLabel={student ? "Your answer" : name}
              choicesGate={item.hidden ? <p className="live-gate">{student ? "Say what the answer should be before you see the choices." : "Answer choices are hidden."}</p> : undefined}
              onAnswerSelect={(l) => theirs({ k: "pick", l })}
              onEliminate={(l) => theirs({ k: "out", l })}
              onToggleFlag={student ? () => send({ k: "flag" }) : nothing}
              onHighlightClick={(id) => { if (mode === "erase") send({ k: "ink", op: "remove", id }); }}
              onTextSelection={(regions) => {
                if (mode === "none") return false;
                const got = captureSelectionAcross(regions);
                for (const g of got) {
                  send(mode === "erase"
                    ? { k: "ink", op: "erase", section: g.section, start: g.start, end: g.end }
                    : { k: "ink", op: "add", h: { id: crypto.randomUUID(), start: g.start, end: g.end, text: g.text, color: mode, section: g.section } });
                }
                if (got.length) window.getSelection()?.removeAllRanges();
                return got.length > 0;
              }}
            />
          )}
        </div>
      </div>
      {children}
    </div>
  );
}
