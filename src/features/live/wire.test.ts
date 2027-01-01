import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Drawing } from "./marks";
import { Wire, type BoardFlash, type Flash } from "./wire";

const pen = (n: number): Drawing => ({ id: "p", kind: "pen", a: { sec: "stem", off: 0 }, pts: [n, n] });
const dot = { a: { sec: "stem" as const, off: 0 }, p: [0, 0] as [number, number] };

describe("what is shown while it happens", () => {
  let wire: Wire, sent: Flash[];
  beforeEach(() => { vi.useFakeTimers(); wire = new Wire(); sent = []; wire.push = (f) => sent.push(f); });
  afterEach(() => { wire.stop(); vi.useRealTimers(); });

  it("sends at most ten a second, and the latest one wins", () => {
    for (let i = 0; i < 100; i++) { wire.tell({ qid: "q", stroke: pen(i) }); vi.advanceTimersByTime(10); }
    expect(sent.length).toBeLessThanOrEqual(11);
    vi.advanceTimersByTime(100);
    expect(sent[sent.length - 1].stroke).toEqual(pen(99));
  });
  it("keeps a still pointer alive until it leaves", () => {
    wire.tell({ qid: "q", dot });
    vi.advanceTimersByTime(5000);
    expect(sent.length).toBeGreaterThanOrEqual(3);
    wire.tell({ qid: "q", dot: null });
    vi.advanceTimersByTime(200);
    const n = sent.length;
    vi.advanceTimersByTime(10_000);
    expect([sent.length, sent[n - 1].dot]).toEqual([n, null]);
  });
  it("says nothing more about a stroke once it is saved", () => {
    wire.tell({ qid: "q", stroke: pen(1) });
    vi.advanceTimersByTime(20);
    wire.tell({ qid: "q", stroke: pen(2) });
    wire.drop("stroke");
    vi.advanceTimersByTime(10_000);
    expect(sent).toHaveLength(1);
  });
  it("keeps saying what is still while something else moves", () => {
    const board = new Wire<BoardFlash>(), out: BoardFlash[] = [], view = { x: 0, y: 0, w: 9, h: 9 };
    board.push = (f) => out.push(f);
    board.tell({ view });
    for (let i = 0; i < 50; i++) { board.tell({ at: { x: i, y: 0 } }); vi.advanceTimersByTime(100); }
    expect(out.filter((f) => f.view).length).toBeGreaterThanOrEqual(3);
    expect(out.filter((f) => f.view).length).toBeLessThan(6);
    board.stop();
  });
  it("drops what it cannot send", () => {
    wire.push = null;
    wire.tell({ qid: "q", stroke: pen(1) });
    expect(() => vi.advanceTimersByTime(3000)).not.toThrow();
  });
  it("keeps the board's view alive after a drawing on it is saved", () => {
    const board = new Wire<BoardFlash>(), out: BoardFlash[] = [], view = { x: 0, y: 0, w: 9, h: 9 };
    board.push = (f) => out.push(f);
    board.tell({ view }); board.tell({ els: [] });
    vi.advanceTimersByTime(200);
    board.drop("els");
    vi.advanceTimersByTime(3000);
    expect(out[out.length - 1]).toEqual({ view });
    board.stop();
  });
});
