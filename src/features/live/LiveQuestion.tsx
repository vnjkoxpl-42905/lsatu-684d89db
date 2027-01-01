import * as React from "react";
import QuestionPane from "@/components/drill/question/QuestionPane";
import type { InlineChoiceNotes } from "@/components/drill/official/InlineChoiceExplanation";
import { captureSelectionAcross } from "@/lib/highlightUtils";
import { Ink, isDraw, type Tool } from "./Ink";
import type { Action, Item, Side } from "./model";
import { RcPanes } from "./RcPanes";
import type { Asked } from "./useAsked";
import type { Wire } from "./wire";

/** Both laptops draw the question at this width and scale it to fit, so the lines break in the same places. */
const PAGE = 1280;
/** Any narrower and it would be too small to read, so it becomes an ordinary page. */
const NARROW = 1000;
const TEXT = 17;
const nothing = () => {};

interface Props {
  asked: Asked; item: Item; side: Side; name: string; send: (e: Action) => void;
  tool: Tool; setTool?: (t: Tool) => void; wire?: Wire; size: number; search: string; locked: boolean; notes: InlineChoiceNotes | null;
  /** The card, over the choices. */
  children?: React.ReactNode;
}

/** The ordinary question page, the same on both laptops. */
export function LiveQuestion({ asked, item, side, name, send, tool, setTool = nothing, wire, size, search, locked, notes, children }: Props) {
  const box = React.useRef<HTMLDivElement>(null);
  const [host, setHost] = React.useState<HTMLDivElement | null>(null);
  const [fit, setFit] = React.useState({ w: 0, h: 0 });
  React.useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setFit({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // A new question fades in where the last one was. Only its opacity changes, so the words are in place from the first frame.
  const was = React.useRef<number | undefined>();
  const passage = asked.rc?.passage.passageId;
  React.useLayoutEffect(() => {
    if (!host) return;
    const page = passage && passage === was.current ? host.querySelector(".q-right") : host.parentElement;
    was.current = passage;
    if (page?.animate && !matchMedia("(prefers-reduced-motion:reduce)").matches) page.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
  }, [host, item.qid, passage]);
  const wide = fit.w >= NARROW;
  const k = wide ? fit.w / PAGE : 1;
  const student = side === "s";
  const mode = isDraw(tool) ? "none" : tool;
  const own = React.useMemo(() => item.marks.filter((m) => m.by === "s"), [item.marks]);
  const stamp = [fit.w, fit.h, size, item.hidden, item.shown, item.why, !!notes, item.sent, item.pick, item.out.join("")].join();
  const q = asked.lr;
  const theirs = (e: Action) => { if (student && !locked) send(e); };

  return (
    <div className="live-box" ref={box} data-rc={!!asked.rc} data-side={side}>
      <div className="live-sheet" data-wide={wide} style={{ width: wide ? PAGE : "100%", height: fit.h ? fit.h / k : "100%", transform: k === 1 ? undefined : `scale(${k})`, ["--live-text" as string]: `${TEXT * size}px` }}>
        <div className="live-work" ref={setHost} data-tool={tool}>
          {fit.w > 0 && asked.rc && <RcPanes {...asked.rc} item={item} own={own} student={student} name={name} mode={mode} search={search} locked={locked} theirs={theirs} send={send} />}
          {fit.w > 0 && q && (
            <QuestionPane
              question={{ qid: q.qid, stimulus: q.stimulus ?? "", questionStem: q.questionStem, answerChoices: q.answerChoices }}
              displayNumber={q.qnum}
              selectedAnswer={item.pick}
              eliminatedAnswers={new Set(item.out)}
              isFlagged={item.flagged}
              flagReadOnly={!student}
              answerRevealed={item.shown}
              correctAnswer={item.shown ? q.correctAnswer : undefined}
              inlineNotes={item.why ? notes : null}
              interactionLocked={locked}
              highlights={own}
              highlightMode={mode}
              searchTerm={search}
              fontScale={size}
              pickLabel={student ? "Your answer" : name}
              choicesGate={item.hidden ? <p className="live-gate">{student ? "Say what the answer should be before you see the choices." : "Answer choices are hidden."}</p> : undefined}
              onAnswerSelect={(l) => theirs({ k: "pick", l })}
              onEliminate={(l) => theirs({ k: "out", l })}
              onToggleFlag={student ? () => send({ k: "flag" }) : nothing}
              onHighlightClick={(id) => { if (student && mode === "erase") send({ k: "ink", op: "remove", id }); }}
              onTextSelection={(regions) => {
                if (mode === "none") return false;
                const got = captureSelectionAcross(regions), g = crypto.randomUUID();
                for (const x of got) {
                  send(mode === "erase"
                    ? { k: "ink", g, op: "erase", section: x.section, start: x.start, end: x.end }
                    : { k: "ink", g, op: "add", h: { id: crypto.randomUUID(), start: x.start, end: x.end, text: x.text, color: mode, section: x.section } });
                }
                if (got.length) window.getSelection()?.removeAllRanges();
                return got.length > 0;
              }}
            />
          )}
        </div>
        <Ink key={item.qid} host={host} item={item} side={side} tool={tool} setTool={setTool} send={send} wire={wire} stamp={stamp} follow={item.sent || locked} />
      </div>
      {children}
    </div>
  );
}
