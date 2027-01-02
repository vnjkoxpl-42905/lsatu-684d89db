import { merge, type El } from "./board";
import { UNMARKED, ink, turnTo, type InkAction, type Marked } from "./marks";
import { passageOf } from "./rc";
import type { RcExplanationBlock } from "../rc/lib/rcTypes";

/** t is the teacher, s the student. */
export type Side = "t" | "s";

/** Render-time identity. Optional on old events so existing records still replay. */
export interface Binding { qid?: string; instanceId?: string; attemptId?: string; cardId?: string; cardInstanceId?: string }
export interface Piece { t: string; p?: string; not?: boolean }
export interface Explanation { verdict: "correct" | "incorrect"; whyCorrect?: string; whyIncorrect?: string }

/** One thing somebody did. Both laptops replay the same numbered list of these through `step`. */
type ActionShape =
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
  | { k: "open"; qid: string; instanceId?: string; attemptId?: string }
  /** `whole`: one clock for every question on the passage. */
  | { k: "limit"; ms: number | null; whole?: true }
  | { k: "more"; ms: number }
  | { k: "hold"; on: boolean }
  | { k: "hide"; on: boolean }
  | { k: "said"; l: string }
  | { k: "again"; nextAttemptId?: string }
  | { k: "show"; on: boolean; answer?: string }
  | { k: "why"; on: boolean; explanations?: Partial<Record<"A" | "B" | "C" | "D" | "E", Explanation>>; explanationBlocks?: RcExplanationBlock[] }
  | { k: "card"; id: string | null }
  | { k: "row"; i: number; on: boolean; answer?: Piece[] }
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
export type Action = ActionShape & Binding;

export interface Item extends Marked {
  qid: string;
  instanceId?: string;
  attemptId?: string;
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
  answer?: string;
  why: boolean;
  explanations?: Partial<Record<"A" | "B" | "C" | "D" | "E", Explanation>>;
  explanationBlocks?: RcExplanationBlock[];
  hidden: boolean;
  note: string;
}

export interface CardContent { rows: number[]; answers: Record<number, Piece[]>; lit: string | null; reply: string; text: string }
export interface CardState extends CardContent { instanceId?: string; history: Record<string, CardContent> }

export interface State {
  phase: "waiting" | "live" | "ended";
  /** Questions in the order they were opened. */
  order: string[];
  /** The question each passage was last open on. */
  read: Record<number, string>;
  /** Lined up and not sent yet: a question id, or `card:` and a card id. */
  queue: string[];
  cur: string | null;
  instanceId?: string;
  attemptId?: string;
  items: Record<string, Item>;
  held: boolean;
  /** Opening a card or the whiteboard stopped the clock, so closing it starts the clock again. */
  auto: boolean;
  card: string | null;
  cardInstanceId?: string;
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
  const questionEvents = new Set<Action["k"]>(["pick", "out", "flag", "send", "said", "again", "show", "why", "hide", "limit", "more", "hold", "ink", "board"]);
  const hasQuestionBinding = questionEvents.has(e.k) && !!(e.qid || e.instanceId || e.attemptId);
  const targeted = hasQuestionBinding && e.qid ? s.items[e.qid] : null;
  const targetMatches = !hasQuestionBinding || (!!targeted && (!e.instanceId || targeted.instanceId === e.instanceId) && (!e.attemptId || targeted.attemptId === e.attemptId));
  const sensitive = by === "t" && ["open", "show", "why", "hide", "limit", "more", "hold", "again", "card", "board"].includes(e.k);
  if (hasQuestionBinding && !targetMatches) return s;
  if (sensitive && hasQuestionBinding && e.qid !== s.cur) return s;
  const cur = hasQuestionBinding ? targeted : (s.cur ? s.items[s.cur] : null);
  const put = (patch: Partial<Item>, rest: Partial<State> = {}): State =>
    cur ? { ...s, ...rest, items: { ...s.items, [cur.qid]: { ...cur, ...patch } } } : { ...s, ...rest };
  const stopped = (item: Item) => ({ acc: spent(item, at), since: null });
  const onCard = (patch: Partial<CardContent>, id = s.card, instance = s.cardInstanceId): State => {
    if (!id || !s.cards[id]) return s;
    const current = s.cards[id];
    if (instance && current.instanceId && instance !== current.instanceId) {
      const old = current.history[instance] ?? { rows: [], answers: {}, lit: null, reply: "", text: "" };
      return { ...s, cards: { ...s.cards, [id]: { ...current, history: { ...current.history, [instance]: { ...old, ...patch } } } } };
    }
    return { ...s, cards: { ...s.cards, [id]: { ...current, ...patch, ...(instance ? { instanceId: instance } : {}) } } };
  };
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
      items[e.qid] = { ...next, instanceId: e.instanceId, attemptId: e.attemptId, since: s.phase === "live" && !next.sent ? at : null };
      return { ...s, items, cur: e.qid, instanceId: e.instanceId, attemptId: e.attemptId, read: passage ? { ...s.read, [passage]: e.qid } : s.read, order: s.order.includes(e.qid) ? s.order : [...s.order, e.qid], held: false, auto: false, card: null, cardInstanceId: undefined, board: false, wide: false };
    }
    case "limit":
      return cur ? put({ rest: null, limit: e.ms ? { ms: e.ms, from: spent(cur, at), ...(e.whole && { of: e.ms }) } : null }) : s;
    case "more":
      // Added after time ran out, it counts from now, not from when it ran out.
      return cur?.limit ? put({ limit: { ...cur.limit, ms: Math.max(cur.limit.ms, spent(cur, at) - cur.limit.from) + e.ms } }) : s;
    case "hold":
      return cur ? put(e.on ? stopped(cur) : { since: running ? cur.since ?? at : null }, { held: e.on, auto: false }) : s;
    case "hide":
      return put(e.on ? { hidden: true, why: false, explanations: undefined, explanationBlocks: undefined } : { hidden: false });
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
      return cur?.sent && (!e.qid || e.qid === cur.qid) && (!e.instanceId || e.instanceId === cur.instanceId) && (!e.attemptId || e.attemptId === cur.attemptId)
        ? put({ sent: false, shown: false, answer: undefined, why: false, explanations: undefined, explanationBlocks: undefined, pick: "", limit: null, rest: whole(cur, at), since: s.held || s.phase !== "live" ? null : at, attemptId: e.nextAttemptId ?? cur.attemptId }, { attemptId: e.nextAttemptId ?? s.attemptId }) : s;
    case "show":
      return cur && (!hasQuestionBinding || e.qid === s.cur) ? put({ shown: e.on, answer: e.on ? e.answer : undefined, why: false, explanations: undefined, hidden: e.on ? false : !!cur.hidden }) : s;
    case "why":
      return cur?.shown && (!hasQuestionBinding || e.qid === s.cur) ? put({ why: e.on, explanations: e.on ? e.explanations : undefined, explanationBlocks: e.on ? e.explanationBlocks : undefined }) : s;
    case "card": {
      if (e.qid && (e.qid !== s.cur || e.instanceId !== s.instanceId || e.attemptId !== s.attemptId)) return s;
      if (!e.id) return s.card && (!e.cardId || e.cardId === s.card) && (!e.cardInstanceId || e.cardInstanceId === s.cardInstanceId) ? cover(false, { card: null, cardInstanceId: undefined, wide: false }) : s;
      const oldCard = s.cards[e.id] ?? { rows: [], answers: {}, lit: null, reply: "", text: "", history: {} };
      const card = e.cardInstanceId && oldCard.instanceId && e.cardInstanceId !== oldCard.instanceId
        ? { ...oldCard, history: { ...oldCard.history, [oldCard.instanceId]: { rows: oldCard.rows, answers: oldCard.answers, lit: oldCard.lit, reply: oldCard.reply, text: oldCard.text } }, instanceId: e.cardInstanceId }
        : { ...oldCard, instanceId: e.cardInstanceId ?? oldCard.instanceId };
      return cover(true, { card: e.id, cardInstanceId: e.cardInstanceId, board: false, cards: { ...s.cards, [e.id]: card } });
    }
    case "board":
      if (!e.on) return s.board ? cover(false, { board: false, wide: false }) : s;
      return cover(true, { board: true, card: null, cardInstanceId: undefined });
    case "els":
      return { ...s, els: merge(s.els, e.els) };
    case "row":
      return onCard({ rows: [...(s.cards[e.cardId ?? s.card ?? ""]?.rows ?? []).filter((i) => i !== e.i), ...(e.on ? [e.i] : [])], answers: e.on && e.answer ? { ...(s.cards[e.cardId ?? s.card ?? ""]?.answers ?? {}), [e.i]: e.answer } : s.cards[e.cardId ?? s.card ?? ""]?.answers ?? {} }, e.cardId ?? s.card, e.cardInstanceId ?? s.cardInstanceId);
    case "lit":
      return onCard({ lit: e.p }, e.cardId ?? s.card, e.cardInstanceId ?? s.cardInstanceId);
    case "reply":
      return onCard({ reply: e.text }, e.cardId ?? s.card, e.cardInstanceId ?? s.cardInstanceId);
    case "own":
      return onCard({ text: e.text }, e.cardId ?? s.card, e.cardInstanceId ?? s.cardInstanceId);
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
