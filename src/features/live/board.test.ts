import { describe, expect, it } from "vitest";
import { beats, drawn, fit, glimpse, merge, parcels, replaced, type El } from "./board";

const el = (id: string, version = 1, more: Partial<El> = {}): El => ({ id, type: "rectangle", version, versionNonce: 5, x: 0, y: 0, ...more });
const stroke = (id: string, n: number): El => el(id, 1, { type: "freedraw", points: Array.from({ length: n }, (_, i) => [i * 1.23456, i * 2.34567]), pressures: Array.from({ length: n }, () => 0.512345) });
const size = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

describe("the board", () => {
  it("ends the same whichever change arrives first", () => {
    const a = el("a", 3, { versionNonce: 9, x: 1 }), b = el("a", 3, { versionNonce: 2, x: 2 }), c = el("a", 2, { x: 3 });
    for (const order of [[a, b, c], [c, b, a], [b, a, c]]) expect(order.reduce((s, e) => merge(s, [e]), {} as Record<string, El>).a.x).toBe(2);
    expect(beats(b, a) && !beats(a, b)).toBe(true);
  });
  it("keeps the winning version even when several changes arrive together", () => {
    const gone = el("ink", 6, { isDeleted: true }), old = el("ink", 4);
    const before = { ink: el("ink", 2) };
    expect(merge(before, [gone, old]).ink).toBe(gone);
    expect(merge(before, [old, gone]).ink).toBe(gone);
    expect(before.ink.version).toBe(2);
    expect(merge({}, [el("__proto__")])["__proto__"].id).toBe("__proto__");
  });
  it("is not redrawn for something it already has", () => {
    const s = merge({}, [el("a", 2)]);
    expect(merge(s, [el("a", 2), el("a", 1)])).toBe(s);
  });
  it("lists what is there back to front, without what was erased", () => {
    expect(drawn(merge({}, [el("b", 1, { index: "a2" }), el("a", 1, { index: "a1" }), el("c", 1, { index: "Zz" }), el("d", 1, { isDeleted: true })])).map((e) => e.id)).toEqual(["c", "a", "b"]);
  });
  it("sends a lot of drawing in parts the database accepts, and loses none of it", () => {
    const list = Array.from({ length: 40 }, (_, i) => stroke(`s${i}`, 400)), out = parcels(list);
    expect(out.length).toBeGreaterThan(1);
    expect(out.flat().map((e) => e.id)).toEqual(list.map((e) => e.id));
    expect(Math.max(...out.map(size))).toBeLessThan(62_000);
    expect((out[0][0].points as unknown[]).length).toBe(400);
  });
  it("thins one enormous stroke and keeps both ends", () => {
    const [[e]] = parcels([stroke("s", 12_000)]), p = e.points as number[][];
    expect(size(e)).toBeLessThan(60_000);
    expect([p[0], p[p.length - 1]]).toEqual([[0, 0], [14813.49, 28145.69]]);
    expect((e.pressures as number[]).length).toBe(p.length);
  });
  it("bounds preview work even if a pen never lifts and matches pressure to each point", () => {
    const count = 50_001;
    let reads = 0;
    const points = new Proxy(Array.from({ length: count }, (_, i) => [i, 0]), {
      get(target, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver);
      },
    });
    const source = el("long", 4, { type: "freedraw", points, pressures: Array.from({ length: count }, (_, i) => i) });
    const [preview] = glimpse([source]);
    expect(reads).toBeLessThan(1_000);
    const [[saved]] = parcels([source]);
    for (const copy of [preview, saved]) {
      const xs = (copy.points as number[][]).map(([x]) => x);
      expect([xs[0], xs[xs.length - 1]]).toEqual([0, count - 1]);
      expect(copy.pressures).toEqual(xs);
    }
    expect(size(preview)).toBeLessThan(8_000);
    expect(size(saved)).toBeLessThan(60_000);
    expect(points.length).toBe(count);
  });
  it("leaves out pictures, embedded pages and links", () => {
    expect(parcels([el("a", 1, { type: "image" }), el("b", 1, { type: "embeddable" })])).toEqual([]);
    expect(parcels([el("c", 1, { link: "https://example.com" })])[0][0].link).toBeNull();
  });
  it("keeps what is shown early small", () => {
    expect(size(glimpse(Array.from({ length: 50 }, (_, i) => stroke(`s${i}`, 900))))).toBeLessThan(16_200);
  });
  it("shows all of what the teacher sees on a smaller screen", () => {
    const r = { x: 100, y: 50, w: 1200, h: 600 }, v = fit(r, 600, 500);
    expect(v.zoom).toBe(0.5);
    expect([(r.x + v.scrollX) * v.zoom, (r.y + r.h / 2 + v.scrollY) * v.zoom]).toEqual([0, 250]);
  });
  it("marks what a template replaced as erased, and what it changed as newer", () => {
    const a = el("a", 4), b = el("b", 2), gone = el("x", 3, { isDeleted: true }), out = replaced([a, b, gone], [{ ...b, text: "fixed" }, el("new")]);
    expect(out.map((e) => [e.id, !!e.isDeleted, e.version])).toEqual([["a", true, 5], ["b", false, 3], ["x", true, 3], ["new", false, 1]]);
    expect(replaced([a], [a])[0]).toBe(a);
  });
});
