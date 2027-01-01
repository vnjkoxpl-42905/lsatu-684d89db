import { describe, expect, it } from "vitest";
import { START, clock, left, spent, step, type Action, type State } from "./model";

const run = (...list: [number, Action][]): State => list.reduce((s, [at, e]) => step(s, e, at, "s"), START);
const live: [number, Action][] = [[0, { k: "open", qid: "q1" }], [1000, { k: "join" }]];

describe("a live question", () => {
  it("keeps delayed work on its original question instance and attempt", () => {
    const first = { qid: "q1", instanceId: "open-1", attemptId: "try-1" };
    let s = run([0, { k: "open", qid: "q1", ...first }], [1, { k: "join" }]);
    s = step(s, { k: "open", qid: "q2", instanceId: "open-2", attemptId: "try-2" }, 10, "t");
    s = step(s, { k: "pick", l: "C", ...first }, 20, "s");
    expect(s.items.q1.pick).toBe("C");
    expect(s.items.q2.pick).toBe("");
    s = step(s, { k: "open", qid: "q1", instanceId: "open-3", attemptId: "try-3" }, 30, "t");
    s = step(s, { k: "pick", l: "D", ...first }, 40, "s");
    expect(s.items.q1.pick).toBe("C");
    expect(s.items.q1.instanceId).toBe("open-3");
  });
  it("invalidates callbacks from the prior try and requires Show before why", () => {
    const a = { qid: "q1", instanceId: "open-1", attemptId: "try-1" };
    let s = run([0, { k: "open", qid: "q1", ...a }], [1, { k: "join" }]);
    s = step(s, { k: "said", l: "A", ...a }, 10, "t");
    s = step(s, { k: "again", ...a, nextAttemptId: "try-2" }, 20, "t");
    s = step(s, { k: "pick", l: "B", ...a }, 30, "s");
    s = step(s, { k: "why", on: true, ...a }, 40, "t");
    expect(s.items.q1).toMatchObject({ pick: "", why: false, shown: false });
    s = step(s, { k: "show", on: true, answer: "C", qid: "q1", instanceId: "open-1", attemptId: "try-2" }, 50, "t");
    expect(s.items.q1).toMatchObject({ shown: true, answer: "C", why: false });
  });
  it("starts the clock when the student joins, not when the question is chosen", () => {
    expect(spent(run(...live).items.q1, 11_000)).toBe(10_000);
    expect(spent(run([0, { k: "open", qid: "q1" }]).items.q1, 11_000)).toBe(0);
  });
  it("keeps the first answer after another try", () => {
    const s = run(...live, [5000, { k: "pick", l: "A" }], [6000, { k: "send" }], [20_000, { k: "show", on: true }], [30_000, { k: "again" }], [35_000, { k: "pick", l: "B" }], [36_000, { k: "send" }]);
    expect(s.items.q1.tries).toEqual([{ pick: "A", ms: 5000, said: false }, { pick: "B", ms: 11_000, said: false }]);
    expect(s.items.q1.shown).toBe(false);
  });
  it("never leaves the chosen letter crossed out, and cannot cross it out", () => {
    const s = run(...live, [2000, { k: "out", l: "C" }], [2100, { k: "out", l: "D" }], [3000, { k: "pick", l: "C" }], [3100, { k: "out", l: "C" }]);
    expect(s.items.q1).toMatchObject({ pick: "C", out: ["D"] });
  });
  it("ignores changes after the answer is sent", () => {
    const s = run(...live, [2000, { k: "pick", l: "C" }], [3000, { k: "send" }], [4000, { k: "pick", l: "D" }], [4100, { k: "out", l: "A" }], [4200, { k: "said", l: "E" }]);
    expect(s.items.q1).toMatchObject({ pick: "C", out: [], tries: [{ pick: "C" }] });
  });
  it("cannot be sent with nothing picked, and records an answer said aloud", () => {
    expect(run(...live, [2000, { k: "send" }]).items.q1.sent).toBe(false);
    expect(run(...live, [2000, { k: "out", l: "B" }], [3000, { k: "said", l: "B" }]).items.q1).toMatchObject({ sent: true, pick: "B", out: [], tries: [{ pick: "B", ms: 2000, said: true }] });
  });
  it("counts past zero without stopping, and adds time from now", () => {
    let s = run(...live, [1000, { k: "limit", ms: 60_000 }]);
    expect(left(s.items.q1, 71_000)).toBe(-10_000);
    s = step(s, { k: "more", ms: 30_000 }, 71_000, "t");
    expect(left(s.items.q1, 71_000)).toBe(30_000);
    expect(clock(90_400)).toBe("1:30");
  });
  it("stops and starts without losing time, and starting twice changes nothing", () => {
    const s = run(...live, [11_000, { k: "hold", on: true }], [50_000, { k: "hold", on: false }], [52_000, { k: "hold", on: false }]);
    expect(spent(s.items.q1, 60_000)).toBe(20_000);
  });
  it("comes back to an earlier question as it was", () => {
    const s = run(...live, [2000, { k: "pick", l: "C" }], [5000, { k: "open", qid: "q2" }], [9000, { k: "open", qid: "q1" }]);
    expect(s).toMatchObject({ order: ["q1", "q2"], cur: "q1" });
    expect(s.items.q1.pick).toBe("C");
    expect(spent(s.items.q1, 10_000)).toBe(5000);
  });
});

describe("a card", () => {
  const open: Action = { k: "card", id: "only-if" };
  it("keeps late typing on its closed card instance after the same card is reopened", () => {
    let s = run(...live, [1100, { k: "card", id: "own", cardInstanceId: "card-1" }], [1200, { k: "own", text: "first draft", cardId: "own", cardInstanceId: "card-1" }]);
    s = step(s, { k: "card", id: null, cardId: "own", cardInstanceId: "card-1" }, 1300, "t");
    s = step(s, { k: "card", id: "own", cardInstanceId: "card-2" }, 1400, "t");
    s = step(s, { k: "own", text: "new draft", cardId: "own", cardInstanceId: "card-2" }, 1500, "t");
    s = step(s, { k: "own", text: "late first draft", cardId: "own", cardInstanceId: "card-1" }, 1600, "t");
    expect(s.cards.own.text).toBe("new draft");
    expect(s.cards.own.history["card-1"].text).toBe("late first draft");
  });
  it("stops the clock, and closing it starts the clock again", () => {
    const s = run(...live, [11_000, open], [60_000, { k: "card", id: null }]);
    expect(spent(s.items.q1, 65_000)).toBe(15_000);
    expect(s.held).toBe(false);
  });
  it("leaves a clock the teacher stopped himself stopped", () => {
    const s = run(...live, [11_000, { k: "hold", on: true }], [12_000, open], [60_000, { k: "card", id: null }]);
    expect(s.held).toBe(true);
    expect(spent(s.items.q1, 65_000)).toBe(10_000);
  });
  it("switching cards still starts the clock once at the end, and each card keeps what was shown", () => {
    const s = run(...live, [11_000, open], [12_000, { k: "row", i: 0, on: true }], [13_000, { k: "card", id: "none" }], [14_000, open]);
    expect(s.cards["only-if"].rows).toEqual([0]);
    expect(spent(step(s, { k: "card", id: null }, 20_000, "t").items.q1, 21_000)).toBe(11_000);
  });
  it("works with no question open, and before the student joins", () => {
    expect(run([0, open], [1000, { k: "join" }])).toMatchObject({ phase: "live", card: "only-if", held: false });
    const s = run([0, { k: "open", qid: "q1" }], [1, open], [1000, { k: "join" }], [5000, { k: "card", id: null }]);
    expect(spent(s.items.q1, 7000)).toBe(2000);
  });
  it("does not start the clock on an answered question", () => {
    const s = run(...live, [2000, { k: "said", l: "A" }], [3000, open], [4000, { k: "card", id: null }]);
    expect(spent(s.items.q1, 9000)).toBe(1000);
  });
});

describe("the whiteboard", () => {
  const card: Action = { k: "card", id: "only-if" }, open: Action = { k: "board", on: true }, shut: Action = { k: "board", on: false };
  const el = (id: string, version: number) => ({ id, type: "freedraw", version, versionNonce: 1, x: 0, y: 0 });
  it("stops the clock, and closing it starts the clock again", () => {
    const s = run(...live, [11_000, open], [60_000, shut]);
    expect(s).toMatchObject({ board: false, held: false });
    expect(spent(s.items.q1, 65_000)).toBe(15_000);
  });
  it("leaves a clock the teacher stopped himself stopped", () => {
    const s = run(...live, [11_000, { k: "hold", on: true }], [12_000, open], [60_000, shut]);
    expect(s.held).toBe(true);
    expect(spent(s.items.q1, 65_000)).toBe(10_000);
  });
  it("takes turns with a card, and the clock waits for both", () => {
    const s = run(...live, [11_000, card], [20_000, open]);
    expect(s).toMatchObject({ board: true, card: null, held: true });
    expect(step(s, { k: "card", id: null }, 25_000, "t")).toBe(s);
    const t = step(s, card, 30_000, "t");
    expect(t).toMatchObject({ board: false, card: "only-if" });
    expect(step(t, shut, 35_000, "t")).toBe(t);
    expect(spent(step(t, { k: "card", id: null }, 40_000, "t").items.q1, 45_000)).toBe(15_000);
  });
  it("keeps the drawing when it closes, when the question changes and when the session ends", () => {
    const s = run(...live, [2000, open], [3000, { k: "wide", on: true }], [4000, { k: "els", els: [el("a", 1)] }], [5000, { k: "open", qid: "q2" }], [6000, { k: "els", els: [el("a", 2), el("b", 1)] }], [7000, { k: "end" }]);
    expect(s).toMatchObject({ board: false, wide: false, phase: "ended" });
    expect([s.els.a.version, s.els.b.version]).toEqual([2, 1]);
  });
  it("open before the student joins, the clock starts when it closes", () => {
    const s = run([0, { k: "open", qid: "q1" }], [1, open], [1000, { k: "join" }], [5000, shut]);
    expect(spent(s.items.q1, 7000)).toBe(2000);
  });
});
