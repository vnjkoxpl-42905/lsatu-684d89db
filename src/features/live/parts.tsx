import * as React from "react";
import { Check, ChevronUp, Plus, Search, X } from "lucide-react";
import { useQuestionSurface } from "@/components/drill/question/QuestionScreen";
import type { InlineChoiceNotes } from "@/components/drill/official/InlineChoiceExplanation";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useQuestionBank } from "@/contexts/QuestionBankContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useLrExplanation } from "@/hooks/useLrExplanation";
import { questionBank, type LRQuestion } from "@/lib/questionLoader";
import { cn } from "@/lib/utils";
import { CARDS, OWN, cardById, words } from "./cards";
import type { State } from "./model";

export const titleOf = (q: Pick<LRQuestion, "pt" | "section" | "qnum">) => `PrepTest ${q.pt} · Section ${q.section} · Question ${q.qnum}`;
const CARD = "card:";
export const cardKey = (id: string) => CARD + id;
export const cardIn = (key: string) => (key.startsWith(CARD) ? key.slice(CARD.length) : null);
/** What a lined-up question or card is called. */
export function nameOf(key: string) {
  const id = cardIn(key);
  if (id) { const c = cardById(id); return c ? (c.set ? `${c.set}: ${c.title}` : c.title) : "Card"; }
  const q = questionBank.getQuestion(key);
  return q ? titleOf(q) : "Question";
}

/** A page around the question screen: before, after, and nothing on it yet. */
export function LivePage({ children, className }: { children: React.ReactNode; className?: string }) {
  return <main className={cn("live-page", useTheme().theme === "dark" && "dark", className)}><div className="live-page-body">{children}</div></main>;
}

export function Menu({ label, title, open, set, main, align = "start", wide, children }: { label: React.ReactNode; title: string; open: boolean; set: (on: boolean) => void; main?: boolean; align?: "start" | "end"; wide?: boolean; children: React.ReactNode }) {
  const skin = useQuestionSurface();
  return (
    <Popover open={open} onOpenChange={set}>
      <PopoverTrigger asChild><button type="button" className="q-pill live-pill" data-main={main} aria-label={title}>{label}<ChevronUp size={15} aria-hidden /></button></PopoverTrigger>
      <PopoverContent
        side="top" align={align} sideOffset={12} aria-label={title} className={cn(skin, "q-menu", wide ? "live-pick" : "w-56")}
        // Choosing the blank card puts him straight into typing on it.
        onCloseAutoFocus={(e) => { const own = document.querySelector<HTMLElement>(".live-own"); if (own) { e.preventDefault(); own.focus(); } }}
      >{children}</PopoverContent>
    </Popover>
  );
}

export function Verdict({ pick, right }: { pick: string; right: boolean }) {
  return (
    <span className="live-verdict" data-right={right}>
      {right ? <Check size={15} strokeWidth={2.8} aria-hidden /> : <X size={15} strokeWidth={2.8} aria-hidden />}{pick}
      <span className="sr-only">{right ? ", correct" : ", incorrect"}</span>
    </span>
  );
}

interface Chooser { state?: State; queue: string[]; onSend: (key: string) => void; onQueue: (list: string[]) => void }

function Line({ id, title, sub, note, disabled, queue, onSend, onQueue }: { id: string; title: string; sub?: string; note?: string; disabled?: boolean } & Omit<Chooser, "state">) {
  const lined = queue.includes(id);
  return (
    <li className="live-line">
      <button type="button" disabled={disabled} onClick={() => onSend(id)}><span><b>{title}</b>{sub && <small>{sub}</small>}</span>{note && <em>{note}</em>}</button>
      <button type="button" className="live-add" disabled={disabled} aria-pressed={lined} onClick={() => onQueue(lined ? queue.filter((x) => x !== id) : [...queue, id])} aria-label={`${lined ? "Take out of the line-up" : "Line up"}: ${title}`} title={lined ? "Take out of the line-up" : "Line up for later"}>
        {lined ? <Check size={17} aria-hidden /> : <Plus size={17} aria-hidden />}
      </button>
    </li>
  );
}
function Find({ value, set, label, hint }: { value: string; set: (v: string) => void; label: string; hint: string }) {
  return <label className="live-find"><Search size={16} aria-hidden /><input value={value} onChange={(e) => set(e.target.value)} placeholder={hint} aria-label={label} /></label>;
}
function LinedUp({ queue, onSend, onQueue }: Omit<Chooser, "state">) {
  if (!queue.length) return null;
  return <><li className="live-set">Lined up</li>{queue.map((key) => (
    <li key={key} className="live-line"><button type="button" onClick={() => onSend(key)}><span><b>{nameOf(key)}</b></span></button>
      <button type="button" className="live-add" onClick={() => onQueue(queue.filter((x) => x !== key))} aria-label={`Take out of the line-up: ${nameOf(key)}`} title="Take out of the line-up"><X size={16} aria-hidden /></button></li>))}</>;
}

const SHOWN = 40;
/** Every Logical Reasoning question, found by number, type or its own words. */
export function QuestionList({ state, queue, onSend, onQueue }: Chooser) {
  const [find, setFind] = React.useState("");
  const typed = React.useDeferredValue(find);
  const { isLoading } = useQuestionBank();
  const all = React.useMemo(() => questionBank.getAllQuestions().map((q) => ({
    q, hay: ` pt${q.pt} s${q.section} q${q.qnum} ${q.pt}.${q.section}.${q.qnum} pt${q.pt}.s${q.section}.q${q.qnum} ${q.qtype} level${q.difficulty} ${q.stimulus ?? ""} ${q.questionStem}`.toLowerCase(),
    // The bank fills in after the page opens, so read it again once it has.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [isLoading]);
  const { list, total } = React.useMemo(() => {
    // "PT 101 S 2 Q 14" and "level 4" are typed with and without the space.
    const want = typed.toLowerCase().replace(/\b(pt|s|q|level)\s+(?=\d)/g, "$1").split(/[\s,]+/).filter(Boolean);
    const hits = want.length ? all.filter(({ hay }) => want.every((w) => (/^(pt|s|q)\d+$/.test(w) ? hay.includes(` ${w} `) : hay.includes(w)))) : all;
    return { list: hits.slice(0, SHOWN).map((h) => h.q), total: hits.length };
  }, [all, typed]);
  return (
    <>
      <Find value={find} set={setFind} label="Find a question" hint="PT101 S2 Q14, Flaw, level4, or words from it" />
      <ul className="live-list">
        {!find && <LinedUp queue={queue} onSend={onSend} onQueue={onQueue} />}
        {!find && queue.length > 0 && <li className="live-set">All questions</li>}
        {list.map((q) => {
          const item = state?.items[q.qid];
          return <Line key={q.qid} id={q.qid} title={titleOf(q)} sub={`${q.qtype} · Level ${q.difficulty}`} disabled={state?.cur === q.qid}
            note={state?.cur === q.qid ? "On screen" : item?.tries[0] ? `Picked ${item.tries[0].pick}` : item ? "Opened" : ""} queue={queue} onSend={onSend} onQueue={onQueue} />;
        })}
        {!list.length && <li className="live-none">{isLoading ? "Loading questions…" : "No question matches that."}</li>}
        {total > SHOWN && <li className="live-none">{(total - SHOWN).toLocaleString()} more. Type to narrow it down.</li>}
      </ul>
    </>
  );
}
export function CardList({ state, queue, onSend, onQueue }: Chooser) {
  const [find, setFind] = React.useState("");
  const list = CARDS.filter((c) => `${c.set} ${c.title} ${words(c.text)} ${c.rows.map((r) => words(r.label)).join(" ")}`.toLowerCase().includes(find.toLowerCase()));
  return (
    <>
      <Find value={find} set={setFind} label="Find a card" hint="Unless, negation, flaw" />
      <ul className="live-list">
        {list.map((c, i) => (
          <React.Fragment key={c.id}>
            {c.set && c.set !== list[i - 1]?.set && <li className="live-set">{c.set}</li>}
            <Line id={cardKey(c.id)} title={c.title} sub={c.id === OWN ? "Type it live" : words(c.text)} disabled={state?.card === c.id}
              note={state?.card === c.id ? "On screen" : state?.cards[c.id] ? "Used today" : ""} queue={queue} onSend={onSend} onQueue={onQueue} />
          </React.Fragment>
        ))}
        {!list.length && <li className="live-none">No card matches that.</li>}
      </ul>
    </>
  );
}

/** The written explanation of each choice, or null when this question has none. */
export function useChoiceNotes(q: LRQuestion | undefined, on: boolean): InlineChoiceNotes | null {
  const { data } = useLrExplanation({ pt: q?.pt, section: q?.section, questionNumber: q?.qnum }, on && !!q);
  return React.useMemo(() => {
    const notes = data?.styles[0]?.notesByLetter;
    if (!notes || !Object.keys(notes).length) return null;
    return Object.fromEntries("ABCDE".split("").map((l) => {
      const c = data.choices.find((x) => x.letter === l);
      return [l, { tag: c?.tag ?? null, studentPercent: c?.studentPercent ?? null, note: notes[l] || null }];
    }));
  }, [data]);
}
