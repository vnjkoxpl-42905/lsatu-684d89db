import { beforeEach, describe, expect, it } from "vitest";
import type { Drawing, InkAction } from "./marks";
import { START, left, step, type Action, type Side, type State } from "./model";
import { passageOf, rcIn, rcKey } from "./rc";
import { blocks, sentenceIn, textOf } from "./words";

const key = (position: number, passageId = 1188) => rcKey({ preptest: 101, section: 1, position, passageId });
const q1 = key(1), q2 = key(2), other = key(8, 1190);
const run = (...list: [number, Action, Side?][]): State => list.reduce((s, [at, e, by = "t"]) => step(s, e, at, by), START);
const live: [number, Action][] = [[0, { k: "open", qid: q1 }], [0, { k: "join" }]];
const pen = (id: string, sec: "stimulus" | "stem" = "stimulus"): InkAction => ({ k: "ink", op: "draw", d: { id, kind: "pen", a: { sec, off: 1 }, pts: [0, 0, 1, 1, 2, 2] } });
const ids = (s: State, qid = s.cur!) => s.items[qid].drawn.map((d: Drawing) => d.id).sort();

describe("a Reading Comprehension question's id", () => {
  it("says where the question is, and is never mistaken for another kind", () => {
    expect(rcIn(q2)).toEqual({ pt: 101, section: 1, qnum: 2, passageId: 1188 });
    expect([passageOf(q1) === passageOf(q2), passageOf(q1) === passageOf(other)]).toEqual([true, false]);
    for (const x of ["card:unless", "q1a2b3", "", null, undefined]) expect(passageOf(x)).toBeNull();
  });
});

describe("marks on a passage", () => {
  const arrow: InkAction = { k: "ink", op: "draw", d: { id: "to-choice", kind: "arrow", a: { sec: "stimulus", off: 1 }, p: [0, 0], b: { sec: "choice:B", off: 0 }, q: [0, 0] } };
  const marked = run(...live, [1, pen("his")], [2, pen("hers"), "s"], [3, pen("on the question", "stem")], [4, arrow]);
  it("stay for its next question, and marks on the question do not", () => {
    const s = step(marked, { k: "open", qid: q2 }, 5, "t");
    expect(ids(s)).toEqual(["hers", "his"]);
    expect(ids(s, q1)).toHaveLength(4);
  });
  it("come back as they were last left, with that question's own marks", () => {
    const s = [{ k: "open", qid: q2 }, { k: "ink", op: "remove", id: "his" }, pen("later"), { k: "open", qid: q1 }].reduce((a, e, i) => step(a, e as Action, 5 + i, "t"), marked);
    expect(ids(s)).toEqual(["hers", "later", "on the question", "to-choice"]);
    // Undo only reaches what was done since the page turned, so nothing rubbed out comes back.
    expect(step(s, { k: "ink", op: "undo" }, 20, "t")).toMatchObject({ items: { [q1]: { drawn: s.items[q1].drawn } } });
  });
  it("do not follow to another passage, and are there on the way back", () => {
    const s = step(marked, { k: "open", qid: other }, 5, "t");
    expect(ids(s)).toEqual([]);
    expect(ids(step(s, { k: "open", qid: q2 }, 6, "t"))).toEqual(["hers", "his"]);
  });
  it("stay put away when he had put his away", () => {
    expect(step(step(marked, { k: "ink", op: "veil", on: true }, 5, "t"), { k: "open", qid: q2 }, 6, "t").items[q2].veil).toBe(true);
  });
  it("leave Logical Reasoning questions apart", () => {
    expect(ids(run([0, { k: "open", qid: "a" }], [1, pen("x")], [2, { k: "open", qid: "b" }]))).toEqual([]);
  });
});

describe("one clock for the whole passage", () => {
  const limit: Action = { k: "limit", ms: 60_000, whole: true };
  const on = (s: State, at: number) => left(s.items[s.cur!], at);
  it("carries on with each question, and waits while an answer is talked through", () => {
    const s = run(...live, [0, limit], [10_000, { k: "pick", l: "A" }, "s"], [20_000, { k: "send" }, "s"], [50_000, { k: "open", qid: q2 }]);
    expect(on(s, 60_000)).toBe(30_000);
    expect(on(step(s, { k: "open", qid: q1 }, 60_000, "t"), 99_000)).toBe(30_000);
  });
  it("goes past zero the same way, and time can be added", () => {
    const s = run(...live, [0, limit], [70_000, { k: "open", qid: q2 }]);
    expect(on(s, 75_000)).toBe(-15_000);
    expect(on(step(s, { k: "more", ms: 30_000 }, 75_000, "t"), 75_000)).toBe(30_000);
  });
  it("is not used up by a second try", () => {
    const s = run(...live, [0, limit], [20_000, { k: "said", l: "A" }], [30_000, { k: "again" }], [80_000, { k: "said", l: "B" }], [90_000, { k: "open", qid: q2 }]);
    expect(s.items[q1].limit).toBeNull();
    expect(on(s, 90_000)).toBe(40_000);
  });
  it("stops for good once he turns it off, and a clock for one question stays with it", () => {
    expect(on(run(...live, [0, limit], [1, { k: "open", qid: q2 }], [2, { k: "limit", ms: null }], [3, { k: "open", qid: q1 }]), 4)).toBeNull();
    expect(on(run(...live, [0, { k: "limit", ms: 60_000 }], [1, { k: "open", qid: q2 }]), 2)).toBeNull();
  });
});

describe("the words of a passage", () => {
  beforeEach(() => {
    document.body.innerHTML = `<div class="rc-passage-text"><div><p data-heading="strong"><strong>Passage A</strong></p>\n<p>One is <em>here</em>. Two is<mark> h</mark>ere</p>\n<p>Three.</p></div></div><div class="q-row"><button class="q-letter">A</button><div class="q-text"><div><p>A <em>choice</em></p></div></div></div>`;
  });
  it("are counted as they are printed, and a sentence ends with its paragraph", () => {
    const [stim, choice] = blocks(document.body), text = stim.el.textContent!;
    expect([stim.sec, choice.sec, textOf(choice.el)]).toEqual(["stimulus", "choice:A", "A choice"]);
    const at = (word: string) => text.slice(...sentenceIn(stim.el, text.indexOf(word)));
    expect([at("age A"), at("here"), at("wo is"), at("ree")]).toEqual(["Passage A", "One is here.", "Two is here", "Three."]);
  });
});
