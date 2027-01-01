import { eraseRange, replaceOverlappingHighlights, type Highlight, type HighlightSection } from "@/lib/highlightUtils";
import type { Side } from "./model";

export type Pt = [number, number];
/** A character in one block of the question. Offsets are the ones highlights use. */
export interface Anchor { sec: HighlightSection; off: number }
/**
 * Something drawn on the page. Every distance is in ems from the character it
 * was drawn on, so it stays on its words at any text size or window width.
 */
export type Drawing = { id: string } & (
  | { kind: "pen"; a: Anchor; pts: number[] }
  | { kind: "arrow"; a: Anchor; p: Pt; b: Anchor; q: Pt }
  | { kind: "text"; a: Anchor; p: Pt; text: string });
/** A lit sentence or choice. The rest of the page dims. */
export interface Spot { sec: HighlightSection; start: number; end: number }

/** `g` names one gesture. Everything in it is undone together. */
export type InkAction = { k: "ink"; g?: string } & (
  | { op: "add"; h: Highlight }
  | { op: "erase"; section: HighlightSection; start: number; end: number }
  | { op: "remove"; id: string }
  | { op: "draw"; d: Drawing }
  | { op: "clear" }
  | { op: "undo" }
  | { op: "redo" }
  // The teacher's
  | { op: "light"; list: Spot[] }
  | { op: "veil"; on: boolean });

type By<T> = T & { by: Side };
interface Page { marks: By<Highlight>[]; drawn: By<Drawing>[] }
export interface Marked extends Page {
  lit: Spot[];
  /** The teacher's marks are put away for now. */
  veil: boolean;
  /** Each person's own marks before each thing they did, and after each one they took back. */
  past: Record<Side, Page[]>;
  next: Record<Side, Page[]>;
  gesture: Record<Side, string>;
}
export const UNMARKED: Marked = { marks: [], drawn: [], lit: [], veil: false, past: { t: [], s: [] }, next: { t: [], s: [] }, gesture: { t: "", s: "" } };

const pageOf = (m: Page, by: Side): Page => ({ marks: m.marks.filter((x) => x.by === by), drawn: m.drawn.filter((x) => x.by === by) });
const same = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** One mark made, rubbed out or taken back. Nobody can change the other person's. */
export function ink(m: Marked, e: InkAction, by: Side): Marked {
  const mine = pageOf(m, by);
  const put = (page: Page): Marked => ({
    ...m,
    marks: [...m.marks.filter((x) => x.by !== by), ...page.marks],
    drawn: [...m.drawn.filter((x) => x.by !== by), ...page.drawn],
  });
  const change = (page: Page, more: Partial<Marked> = {}): Marked => {
    if (same(page.marks, mine.marks) && same(page.drawn, mine.drawn)) return m;
    const going = !!e.g && m.gesture[by] === e.g;
    return {
      ...put(page),
      ...more,
      past: going ? m.past : { ...m.past, [by]: [...m.past[by], mine] },
      next: { ...m.next, [by]: [] },
      gesture: { ...m.gesture, [by]: e.g ?? "" },
    };
  };
  // Marking again brings his put-away marks back.
  const show = by === "t" ? { veil: false } : {};
  switch (e.op) {
    case "add":
      return change({ ...mine, marks: replaceOverlappingHighlights(mine.marks, { ...e.h, by } as Highlight) as By<Highlight>[] }, show);
    case "erase":
      return change({ ...mine, marks: eraseRange(mine.marks, e.section, e.start, e.end) as By<Highlight>[] });
    case "remove":
      return change({ marks: mine.marks.filter((x) => x.id !== e.id), drawn: mine.drawn.filter((x) => x.id !== e.id) });
    case "draw":
      return change({ ...mine, drawn: [...mine.drawn.filter((x) => x.id !== e.d.id), { ...e.d, by }] }, show);
    case "clear":
      return change({ marks: [], drawn: [] });
    case "undo":
    case "redo": {
      const from = e.op === "undo" ? "past" : "next", to = e.op === "undo" ? "next" : "past";
      const page = m[from][by][m[from][by].length - 1];
      if (!page) return m;
      return { ...put(page), [from]: { ...m[from], [by]: m[from][by].slice(0, -1) }, [to]: { ...m[to], [by]: [...m[to][by], mine] }, gesture: { ...m.gesture, [by]: "" } };
    }
    case "light":
      return by === "t" ? { ...m, lit: e.list } : m;
    case "veil":
      return by === "t" ? { ...m, veil: e.on } : m;
    default:
      return m;
  }
}

const onPassage = (x: Highlight | Drawing) => ("section" in x ? x.section === "stimulus" : x.a.sec === "stimulus" && (x.kind !== "arrow" || x.b.sec === "stimulus"));
/** Another question on the same passage. The passage stays on the page, so the marks on it do too. Undo starts again from here. */
export function turnTo(next: Marked, was: Marked): Marked {
  const keep = <T extends By<Highlight> | By<Drawing>>(mine: T[], from: T[]) => [...mine.filter((x) => !onPassage(x)), ...from.filter(onPassage)];
  return { ...next, marks: keep(next.marks, was.marks), drawn: keep(next.drawn, was.drawn), veil: was.veil, past: UNMARKED.past, next: UNMARKED.next, gesture: UNMARKED.gesture };
}
