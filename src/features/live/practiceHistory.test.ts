import { describe, expect, it } from "vitest";
import { practiceIndex, priorLabel } from "./practiceHistory";

describe("student history in the teacher picker", () => {
  it("preserves a released miss without grading an exposure or a sealed result", () => {
    const map = practiceIndex([
      { qid: "q", timestamp_iso: "2026-09-02", correct: false },
      { qid: "q", timestamp_iso: "2026-08-01", correct: true },
      { qid: "q", timestamp_iso: "2026-10-01", correct: null },
    ], ["seen", "q"], ["prior", "q"]);
    expect([...map]).toEqual([["seen", "Seen"], ["q", "Missed"], ["prior", "Used live"]]);
    expect(priorLabel(map, [{ id: "new" }])).toBe("");
    expect(priorLabel(undefined, [{ id: "q" }])).toBe("");
  });

  it("counts a passage once per question, including prior live work and RC bank IDs", () => {
    const map = practiceIndex([{ qid: "rc:110", timestamp_iso: null, correct: false }], ["rc:110"], ["a", "b"]);
    expect(priorLabel(map, [{ id: "a", bankId: "rc:110" }, { id: "b" }, { id: "c" }])).toBe("2/3 seen · 1 missed");
  });
});
