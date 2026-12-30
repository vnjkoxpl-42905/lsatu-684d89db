import { describe, expect, it } from "vitest";
import type { HistoryEntry } from "../rc-recall/lib/history";
import type { RecentReadingActivity } from "./dashboard";
import { chartScale, lrBooks, nextBooks, openingBook, rcBooks, speedBooks, spineTitle } from "./shelf";

const lr = (over: Partial<RecentReadingActivity> = {}): RecentReadingActivity => ({ id: "lr-a", title: "PT140.S1", activity: "LR Training", date: "2026-10-02T10:00:00Z", action: "Open results", to: "/results/a", ...over });
const rc = (id: string, over: Record<string, unknown> = {}, entry: Record<string, unknown> = {}) => ({
  attempt: { id, preptest: 140, section: 4, passage_ids: [1, 2], started_at: "2026-10-01T10:00:00Z", finished_at: "2026-10-01T10:06:00Z", elapsed_seconds: 372, completed: true, ...over },
  status: "completed", resumable: false, ...entry,
}) as unknown as HistoryEntry;

describe("books on the dashboard shelves", () => {
  it("shows the newest graded attempt of a section", () => {
    const grade = (attempt_no: number, mean_coverage: number) => ({ assignment_id: "a", attempt_no, graded_at: `2026-10-0${attempt_no}T10:00:00Z`, source_section: "PT140.S1", section: { mean_coverage, total_seconds: 1200 } });
    const [book] = lrBooks([lr()], [grade(1, 0.4), grade(2, 0.82)] as never[]);
    expect(book.lead.value).toBe("82%");
    expect(book.facts.map((fact) => fact.label)).toEqual(["Completed", "Practice time"]);
  });

  it("invents no score or pace when none was recorded", () => {
    const [done, open] = lrBooks([lr(), lr({ id: "lr-b", action: "Resume" })], []);
    expect(done.lead).toEqual({ value: "Done", label: "not graded yet" });
    expect(open.unfinished).toBe(true);
    expect(JSON.stringify([done, open])).not.toMatch(/\d%/);
    const [passage] = speedBooks([lr({ id: "speed-p", activity: "Speed Reading", action: "Read again" })], []);
    expect(passage.lead).toEqual({ value: "Read", label: "no pace recorded" });
  });

  it("counts a repeated session once", () => {
    const session = { id: "s", passage_id: "p", words_read: 600, active_ms: 180000, ended_at: "2026-10-02T10:00:00Z" };
    const [passage] = speedBooks([lr({ id: "speed-p", activity: "Speed Reading", action: "Read again" })], [session, session] as never[]);
    expect(passage.lead.value).toBe("200");
    expect(passage.facts).toContainEqual({ label: "Session", value: "1" });
  });

  it("shows RC time and state and never a score", () => {
    const [book] = rcBooks([rc("one")]);
    expect(book.lead).toEqual({ value: "6:12", label: "practice time" });
    expect(book.action).toBe("See your attempts");
    expect(JSON.stringify(book)).not.toMatch(/%|score/i);
  });

  it("keeps five RC books, newest first, and offers Resume only where the attempt can resume", () => {
    const books = rcBooks([...Array(7)].map((_, i) => rc(`r${i}`, { finished_at: `2026-10-1${i}T10:00:00Z` })).concat(rc("open", { finished_at: null, started_at: "2026-11-01T10:00:00Z", elapsed_seconds: null }, { resumable: true, status: "in_progress" })));
    expect(books.map((book) => book.id)).toEqual(["rc-open", "rc-r6", "rc-r5", "rc-r4", "rc-r3"]);
    expect(books.map((book) => book.action)).toEqual(["Resume", ...Array(4).fill("See your attempts")]);
  });

  it("opens on the newest unfinished work, then the newest work", () => {
    const books = lrBooks([lr({ id: "new", date: "2026-10-09T10:00:00Z" }), lr({ id: "older", date: "2026-10-05T10:00:00Z", action: "Resume" })], []);
    expect(openingBook(books)?.id).toBe("older");
    expect(openingBook(books.slice(0, 1))?.id).toBe("new");
    expect(openingBook([])).toBeNull();
  });

  it("offers unfinished work first, then the newest of each activity, and never the open book", () => {
    const book = (id: string, activity: string, day: number, unfinished = false) => ({ id, activity, unfinished, date: `2026-10-${10 + day}T10:00:00Z` }) as never;
    const books = [book("lr-new", "LR Training", 9), book("lr-old", "LR Training", 8), book("rc", "RC Training", 3), book("speed", "Speed Reading", 1, true)];
    expect(nextBooks(books, "lr-new").map((b) => b.id)).toEqual(["speed", "rc", "lr-old"]);
    expect(nextBooks(books, "speed", 2).map((b) => b.id)).toEqual(["lr-new", "rc"]);
    expect(nextBooks([books[0]], "lr-new")).toEqual([]);
  });

  it("cuts a long spine title between words", () => {
    expect(spineTitle("Bees and the Shape of Cities")).toBe("Bees and the Shape of Cities");
    expect(spineTitle("The Weight of Glass and Other Notes on Medieval Workshops")).toBe("The Weight of Glass and Other…");
  });
});

describe("chart scale", () => {
  it("marks one extreme session instead of flattening the rest", () => {
    const { top, above } = chartScale([900, 180, 183, 182, 186, 180, 168, 214, 176]);
    expect(above).toEqual([0]);
    expect(top).toBeGreaterThanOrEqual(214);
    expect(top).toBeLessThan(400);
  });
  it("keeps every point on the scale when values simply vary", () => {
    expect(chartScale([100, 160, 210, 250, 300]).above).toEqual([]);
    expect(chartScale([100, 900]).above).toEqual([]);
    expect(chartScale([55, 81], 100)).toEqual({ top: 100, above: [] });
  });
});
