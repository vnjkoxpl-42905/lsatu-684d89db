import * as React from "react";
import { QuestionSurfaceContext } from "@/components/drill/question/questionSurface";
import { RcPassagePane } from "@/features/rc/components/RcPassagePane";
import { RcQuestionPane } from "@/features/rc/components/RcQuestionPane";
import { captureRenderedSelection } from "@/features/rc/lib/rcHighlightPaint";
import { questionTarget, type RcAnnotationKind, type RcHighlight, type RcHighlightColor, type RcLetter, type RcPassage, type RcQuestion } from "@/features/rc/lib/rcTypes";
import { choiceSection, type Highlight, type HighlightMode, type HighlightSection } from "@/lib/highlightUtils";
import type { Action, Item } from "./model";
import { blocks } from "./words";
import "@/features/rc/rcQuestion.css";
import "@/features/rc/rc.css";
import "@/features/rc/player.css";

/** Sized by the session, not by each window, so both laptops break the same lines. */
const TYPE = {
  passage: { fontSize: "calc(var(--live-text) * 1.1)", lineHeight: 1.58 },
  question: { fontSize: "calc(var(--live-text) * .97)", lineHeight: 1.45 },
  choiceText: {}, choiceBadge: {},
};
const nothing = () => {};

interface Props {
  passage: RcPassage; question: RcQuestion; item: Item; /** The student's own marks. */ own: Highlight[];
  student: boolean; name: string; mode: HighlightMode; search: string; locked: boolean;
  /** What only the student can do. */
  theirs: (e: Action) => void; send: (e: Action) => void;
}

/** The ordinary Reading Comprehension page, with its marks kept by the session. */
export function RcPanes({ passage, question, item, own, student, name, mode, search, locked, theirs, send }: Props) {
  const box = React.useRef<HTMLDivElement>(null);
  const id = question.questionId;
  const highlights = React.useMemo(() => own.map((m): RcHighlight => ({
    target: m.section === "stimulus" ? "passage" : questionTarget(id, m.section === "stem" ? "stem" : m.section.slice("choice:".length) as RcLetter),
    start: m.start, end: m.end, ...(m.color === "underline" ? { color: "yellow", kind: "underline" } : { color: m.color }),
  })), [own, id]);
  const where = (target: string): HighlightSection => { const part = target.split(":")[1]; return !part ? "stimulus" : part === "stem" ? "stem" : choiceSection(part); };
  // The first text a drag touched calls this and then drops the selection, so everything the drag crossed is taken here, and undone as one.
  const swept = (each: (section: HighlightSection, start: number, end: number, text: string) => Action) => {
    const got = blocks(box.current!).flatMap(({ sec, el }) => { const x = captureRenderedSelection(el); return x ? [each(sec, x.start, x.end, x.text)] : []; });
    got.forEach(send);
  };
  const marks = {
    highlights, color: "yellow" as RcHighlightColor, onColorChange: nothing, highlightMode: mode,
    // With no marker in hand, choosing words does nothing, as on a Logical Reasoning question here.
    annotationsDisabled: mode === "none",
  };
  const add = (color: RcHighlightColor, kind: RcAnnotationKind) => { const g = crypto.randomUUID(); swept((section, start, end, text) => ({ k: "ink", g, op: "add", h: { id: crypto.randomUUID(), section, start, end, text, color: kind === "underline" ? "underline" : color } })); };
  const erase = () => { const g = crypto.randomUUID(); swept((section, start, end) => ({ k: "ink", g, op: "erase", section, start, end })); };
  const remove = (target: string, off: number) => {
    const hit = student && own.find((m) => m.section === where(target) && m.start <= off && off < m.end);
    if (hit) send({ k: "ink", op: "remove", id: hit.id });
  };
  return (
    <QuestionSurfaceContext.Provider value={true}>
    <div className="rc-exam" ref={box}>
      <div className="q-split q-rc">
        <RcPassagePane
          passage={passage} textStyle={TYPE.passage} numbered={item.shown} together {...marks}
          onAddHighlight={(_a, _b, color, kind) => add(color, kind)} onRemoveHighlight={(off) => remove("passage", off)} onRemoveRange={erase}
          findQuery={search} findIndex={0} onFindCount={nothing} scrollTop={0} onScroll={nothing}
        />
        <RcQuestionPane
          item={{ passage, question, number: question.position, passageIndex: 0 }} type={TYPE} {...marks}
          onAddHighlight={(_target, _a, _b, color, kind) => add(color, kind)} onRemoveHighlight={remove} onRemoveRange={erase}
          selected={(item.pick || null) as RcLetter | null} eliminations={item.out as RcLetter[]} flagged={item.flagged} flagReadOnly={!student} flagDisabled={false}
          revealed={item.shown} explained={item.why} showTutorPrompt={false} reattemptMode={false} reattemptPick={null} onSkipToAnswer={nothing}
          pickLabel={student ? "Your answer" : name} interactionDisabled={locked}
          choicesHidden={item.hidden} choicesHiddenMessage={student ? "Say what the answer should be before you see the choices." : "Answer choices are hidden."}
          onSelect={(l) => theirs({ k: "pick", l })} onToggleElimination={(l) => theirs({ k: "out", l })} onToggleFlag={() => { if (student) send({ k: "flag" }); }}
        />
      </div>
    </div>
    </QuestionSurfaceContext.Provider>
  );
}
