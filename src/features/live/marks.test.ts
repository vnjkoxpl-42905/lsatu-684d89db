import { describe, expect, it } from "vitest";
import { UNMARKED, ink, type Drawing, type InkAction, type Marked } from "./marks";
import { START, step, type Side } from "./model";
import { sentenceAt } from "./words";

type Did = [Side, Omit<InkAction, "k"> & Record<string, unknown>];
const run = (...list: Did[]): Marked => list.reduce((m, [by, e]) => ink(m, { k: "ink", ...e } as InkAction, by), UNMARKED);
const h = (id: string, start: number, end: number) => ({ id, section: "stimulus" as const, start, end, text: "0123456789".slice(start, end), color: "yellow" as const });
const pen = (id: string): Drawing => ({ id, kind: "pen", a: { sec: "stimulus", off: 4 }, pts: [0, 0, 1, 1, 2, 2] });
const ids = (m: Marked) => m.drawn.map((d) => d.id);

describe("marks on the page", () => {
  it("leaves the other person's marks alone, whatever is erased, overlapped or cleared", () => {
    const m = run(["t", { op: "add", h: h("his", 0, 10) }], ["t", { op: "draw", d: pen("p") }], ["s", { op: "add", h: h("hers", 3, 6) }],
      ["s", { op: "erase", section: "stimulus", start: 0, end: 10 }], ["s", { op: "remove", id: "p" }], ["s", { op: "remove", id: "his" }], ["s", { op: "clear" }]);
    expect(m.marks).toMatchObject([{ id: "his", by: "t", text: "0123456789" }]);
    expect(ids(m)).toEqual(["p"]);
  });
  it("erases part of your own highlight", () => {
    expect(run(["s", { op: "add", h: h("a", 0, 10) }], ["s", { op: "erase", section: "stimulus", start: 3, end: 6 }]).marks.map((x) => x.text)).toEqual(["012", "6789"]);
  });
  it("undoes and redoes only your own, one gesture at a time", () => {
    let m = run(["t", { op: "draw", g: "1", d: pen("a") }], ["t", { op: "draw", g: "1", d: pen("b") }], ["s", { op: "draw", d: pen("hers") }], ["t", { op: "draw", g: "2", d: pen("c") }]);
    m = ink(m, { k: "ink", op: "undo" }, "t");
    expect(ids(m).sort()).toEqual(["a", "b", "hers"]);
    m = ink(m, { k: "ink", op: "undo" }, "t");
    expect(ids(m)).toEqual(["hers"]);
    expect(ink(m, { k: "ink", op: "undo" }, "t")).toBe(m);
    m = ink(ink(m, { k: "ink", op: "redo" }, "t"), { k: "ink", op: "redo" }, "t");
    expect(ids(m).sort()).toEqual(["a", "b", "c", "hers"]);
  });
  it("brings back what an undo removed by erasing or clearing, and a new mark ends redo", () => {
    let m = run(["s", { op: "draw", d: pen("a") }], ["s", { op: "add", h: h("b", 0, 4) }], ["s", { op: "clear" }], ["s", { op: "undo" }]);
    expect([ids(m), m.marks.length]).toEqual([["a"], 1]);
    m = ink(m, { k: "ink", op: "draw", d: pen("c") }, "s");
    expect(ink(m, { k: "ink", op: "redo" }, "s")).toBe(m);
  });
  it("does not count an erase that touched nothing as something to undo", () => {
    const m = run(["s", { op: "draw", d: pen("a") }], ["s", { op: "erase", section: "stem", start: 0, end: 9 }], ["s", { op: "undo" }]);
    expect(ids(m)).toEqual([]);
  });
  it("lets only the teacher light up words or put his marks away, and marking brings them back", () => {
    const light: InkAction = { k: "ink", op: "light", list: [{ sec: "stem", start: 0, end: 5 }] };
    expect(ink(UNMARKED, light, "s")).toBe(UNMARKED);
    const m = run(["t", { op: "draw", d: pen("a") }], ["t", { op: "veil", on: true }]);
    expect(m.veil).toBe(true);
    expect(ink(m, { k: "ink", op: "draw", d: pen("hers") }, "s").veil).toBe(true);
    expect(ink(m, { k: "ink", op: "draw", d: pen("b") }, "t").veil).toBe(false);
    let s = step(step(START, { k: "open", qid: "q1" }, 0, "t"), light, 1, "t");
    expect(s.items.q1.lit).toHaveLength(1);
    s = step(s, { k: "open", qid: "q2" }, 2, "t");
    expect([s.items.q1.lit, s.items.q2.drawn]).toEqual([[], []]);
  });
});

describe("the sentence under the pointer", () => {
  const text = "Dr. Lee disagrees.  The rule holds. So it stands";
  it("is whole, without the space before it, and not broken at a title", () => {
    const at = (word: string) => text.slice(...sentenceAt(text, text.indexOf(word)));
    expect([at("Lee"), at("rule"), at("stands")]).toEqual(["Dr. Lee disagrees.", "The rule holds.", "So it stands"]);
  });
  it("is the last one past the end", () => expect(text.slice(...sentenceAt(text, 999)).trim()).toBe("So it stands"));
});
