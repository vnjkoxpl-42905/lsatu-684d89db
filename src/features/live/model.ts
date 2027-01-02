import { merge, type El } from "./board";
import { UNMARKED, ink, turnTo, type InkAction, type Marked } from "./marks";
import { passageOf } from "./rc";

/** t is the teacher, s the student. */
export type Side = "t" | "s";

/** One thing somebody did. Both laptops replay the same numbered list of these through `step`. */
export type Action =
  // The student's
  | { k: "join" }
  | { k: "pick"; l: string }
  | { k: "out"; l: string }
  | { k: "flag" }
  | { k: "send" }
  | { k: "reply"; text: string }
  // Either
  | InkAction
  /** What was drawn, changed or erased on the whiteboard. */
  | { k: "els"; els: El[] }
  // The teacher's
  | { k: "open"; qid: string }
  /** `whole`: one clock for every question on the passage. */
  | { k: "limit"; ms: number | null; whole?: true }
  | { k: "more"; ms: number }
  | { k: "hold"; on: boolean }
  | { k: "hide"; on: boolean }
  | { k: "said"; l: string }
  | { k: "again" }
  | { k: "show"; on: boolean }
  | { k: "why"; on: boolean }
  | { k: "card"; id: string | null }
  | { k: "row"; i: number; on: boolean }
  | { k: "lit"; p: string | null }
  | { k: "own"; text: string }
  | { k: "wide"; on: boolean }
  | { k: "board"; on: boolean }
  | { k: "end" }
  // The teacher's, and never sent to the student
  | { k: "queue"; list: string[] }
  | { k: "note"; qid: string; text: string }
  /** What the student gets in place of one of those. */
  | { k: "private" };

export interface Item extends Marked {
  qid: string;
  pick: string;
  /** Every letter picked, in order. */
  log: string[];
  out: string[];
  flagged: boolean;
  /** Time worked before the clock last started, and when it did. */
  acc: number;
  since: number | null;
  /** `of` is the whole passage's time, when the limit is for all of its questions. */
  limit: { ms: number; from: number; of?: number } | null;
  /** The whole passage's clock, waiting for the next question while this one is tried again. */
  rest: { ms: number; of: number } | null;
  sent: boolean;
  tries: { pick: string; ms: number; said: boolean }[];
  shown: boolean;
  why: boolean;
  hidden: boolean;
  note: string;
}

export interface CardState { rows: number[]; lit: string | null; reply: string; text: string }

export interface State {
  phase: "waiting" | "live" | "ended";
  /** Questions in the order they were opened. */
  order: string[];
  /** The question each passage was last open on. */
  read: Record<number, string>;
  /** Lined up and not sent yet: a question id, or `card:` and a card id. */
  queue: string[];
  cur: string | null;
  items: Record<string, Item>;
  held: boolean;
  /** Opening a card or the whiteboard stopped the clock, so closing it starts the clock again. */
  auto: boolean;
  card: string | null;
  cards: Record<string, CardState>;
  /** The card or the whiteboard fills the page. */
  wide: boolean;
  /** The whiteboard is open. Only one of it and a card is. */
  board: boolean;
  /** The whiteboard, by id. It stays when the board is closed. */
  els: Record<string, El>;
}

export const START: State = { phase: "waiting", order: [], read: {}, queue: [], cur: null, items: {}, held: false, auto: false, card: null, cards: {}, wide: false, board: false, els: {} };

export const freshItem = (qid: string): Item => ({ qid, pick: "", log: [], out: [], flagged: false, ...UNMARKED, acc: 0, since: null, limit: null, rest: null, sent: false, tries: [], shown: false, why: false, hidden: false, note: "" });

export const spent = (item: Item, now: number) => item.acc + (item.since === null ? 0 : Math.max(0, now - item.since));
/** Below zero once time is up. The clock never locks anything. */
export const left = (item: Item, now: number) => (item.limit ? item.limit.ms - (spent(item, now) - item.limit.from) : null);
/** What is left of the clock for the whole passage. */
const whole = (item: Item, now: number) => (item.limit?.of ? { ms: left(item, now)!, of: item.limit.of } : item.rest);
export const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function step(s: State, e: Action, at: number, by: Side): State {
  const cur = s.cur ? s.items[s.cur] : null;
  const put = (patch: Partial<Item>, rest: Partial<State> = {}): State =>
    cur ? { ...s, ...rest, items: { ...s.items, [cur.qid]: { ...cur, ...patch } } } : { ...s, ...rest };
  const stopped = (item: Item) => ({ acc: spent(item, at), since: null });
  const onCard = (patch: Partial<CardState>): State =>
    s.card ? { ...s, cards: { ...s.cards, [s.card]: { ...s.cards[s.card], ...patch } } } : s;
  /** What covers the choices, or nothing. The clock waits for it. */
  const cover = (on: boolean, rest: Partial<State>): State => {
    if (on) return cur && cur.since !== null ? put(stopped(cur), { ...rest, held: true, auto: true }) : { ...s, ...rest };
    return s.auto ? put(running ? { since: at } : {}, { ...rest, held: false, auto: false }) : { ...s, ...rest };
  };
  const running = s.phase === "live" && !!cur && !cur.sent;
  const submit = (pick: string, said: boolean, more: Partial<Item> = {}) =>
    put({ ...stopped(cur!), ...more, pick, sent: true, tries: [...cur!.tries, { pick, ms: spent(cur!, at), said }] });

  switch (e.k) {
    case "join":
      if (s.phase !== "waiting") return s;
      if (s.card || s.board) return { ...s, phase: "live", held: !!cur && !cur.sent, auto: !!cur && !cur.sent };
      return { ...put(cur && !cur.sent && !s.held ? { since: at } : {}), phase: "live" };
    case "end":
      return { ...put(cur ? stopped(cur) : {}), phase: "ended", card: null, board: false, wide: false, held: false, auto: false };
    case "open": {
      const items = { ...s.items };
      if (cur) items[cur.qid] = { ...cur, ...stopped(cur), lit: [] };
      let next = items[e.qid] ?? freshItem(e.qid);
      const passage = passageOf(e.qid), was = passage && s.read[passage] !== e.qid ? items[s.read[passage]] : undefined;
      if (was) {
        const clock = whole(was, at);
        next = { ...next, ...turnTo(next, was), limit: clock ? { ...clock, from: next.acc } : next.limit?.of ? null : next.limit, rest: null };
      }
      items[e.qid] = { ...next, since: s.phase === "live" && !next.sent ? at : null };
      return { ...s, items, cur: e.qid, read: passage ? { ...s.read, [passage]: e.qid } : s.read, order: s.order.includes(e.qid) ? s.order : [...s.order, e.qid], held: false, auto: false, card: null, board: false, wide: false };
    }
    case "limit":
      return cur ? put({ rest: null, limit: e.ms ? { ms: e.ms, from: spent(cur, at), ...(e.whole && { of: e.ms }) } : null }) : s;
    case "more":
      // Added after time ran out, it counts from now, not from when it ran out.
      return cur?.limit ? put({ limit: { ...cur.limit, ms: Math.max(cur.limit.ms, spent(cur, at) - cur.limit.from) + e.ms } }) : s;
    case "hold":
      return cur ? put(e.on ? stopped(cur) : { since: running ? cur.since ?? at : null }, { held: e.on, auto: false }) : s;
    case "hide":
      return put({ hidden: e.on });
    case "pick":
      // The chosen letter is never left crossed out.
      return cur && !cur.sent && cur.pick !== e.l ? put({ pick: e.l, log: [...cur.log, e.l], out: cur.out.filter((l) => l !== e.l) }) : s;
    case "out":
      if (!cur || cur.sent || cur.pick === e.l) return s;
      return put({ out: cur.out.includes(e.l) ? cur.out.filter((l) => l !== e.l) : [...cur.out, e.l] });
    case "flag":
      return cur ? put({ flagged: !cur.flagged }) : s;
    case "ink":
      return cur ? put(ink(cur, e, by)) : s;
    case "send":
      return cur && cur.pick && !cur.sent ? submit(cur.pick, false) : s;
    case "said":
      return cur && !cur.sent ? submit(e.l, true, { log: cur.pick === e.l ? cur.log : [...cur.log, e.l], out: cur.out.filter((l) => l !== e.l) }) : s;
    case "again":
      return cur?.sent ? put({ sent: false, shown: false, why: false, pick: "", limit: null, rest: whole(cur, at), since: s.held || s.phase !== "live" ? null : at }) : s;
    case "show":
      return put({ shown: e.on, why: e.on && !!cur?.why, hidden: e.on ? false : !!cur?.hidden });
    case "why":
      return put({ why: e.on, shown: e.on || !!cur?.shown });
    case "card":
      if (!e.id) return s.card ? cover(false, { card: null, wide: false }) : s;
      return cover(true, { card: e.id, board: false, cards: { ...s.cards, [e.id]: s.cards[e.id] ?? { rows: [], lit: null, reply: "", text: "" } } });
    case "board":
      if (!e.on) return s.board ? cover(false, { board: false, wide: false }) : s;
      return cover(true, { board: true, card: null });
    case "els":
      return { ...s, els: merge(s.els, e.els) };
    case "row":
      return s.card ? onCard({ rows: [...s.cards[s.card].rows.filter((i) => i !== e.i), ...(e.on ? [e.i] : [])] }) : s;
    case "lit":
      return onCard({ lit: e.p });
    case "reply":
      return onCard({ reply: e.text });
    case "own":
      return onCard({ text: e.text });
    case "wide":
      return { ...s, wide: e.on };
    case "queue":
      return { ...s, queue: e.list };
    case "note":
      return s.items[e.qid] ? { ...s, items: { ...s.items, [e.qid]: { ...s.items[e.qid], note: e.text } } } : s;
    default:
      return s;
  }
}
