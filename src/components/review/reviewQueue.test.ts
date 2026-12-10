import { describe, expect, it } from "vitest";
import type { SittingPart, SittingQuestion } from "@/lib/sittingReview";
import { sittingInsight } from "./reviewQueue";

/** "r" right, "x" missed, "_" left blank. One question type a letter group, given after a colon. */
function part(answers: string, types: string[] = [], over: Partial<SittingPart> = {}): SittingPart {
  return {
    id: "p", kind: "lr", section: 1, status: "released", ...over,
    questions: [...answers].map((mark, i): SittingQuestion => ({
      key: `q${i}`, label: `Q${i + 1}`, qnum: i + 1, qtype: types[i] ?? `Type ${i}`, difficulty: null,
      answer: mark === "_" ? null : mark === "r" ? "A" : "B", correctAnswer: "A", correct: mark === "r", timeMs: null,
    })),
  };
}

describe("where the points went, in one line", () => {
  it("says so when nothing was lost", () => {
    expect(sittingInsight([part("rrr")])).toBe("Every question right.");
  });

  it("names blanks when they cost more than misses", () => {
    expect(sittingInsight([part("rx__")])).toBe("2 of the 3 points lost were questions left blank.");
    expect(sittingInsight([part("rr__")])).toBe("All 2 points lost were questions left blank.");
    expect(sittingInsight([part("rr_")])).toBe("The one point lost was a question left blank.");
  });

  it("names a question type only when it clearly cost the most", () => {
    const flaw = ["Flaw", "Flaw", "Flaw", "Inference"];
    expect(sittingInsight([part("xxxx", flaw)])).toBe("Flaw questions cost the most: 3 of the 4 points lost.");
    expect(sittingInsight([part("xxxxxx", ["Flaw", "Flaw", "Flaw", "Inference", "Inference", "Inference"])])).toBe("All 6 answered, 6 missed.");
    expect(sittingInsight([part("rrx")])).toBe("All 3 answered, 1 missed.");
    expect(sittingInsight([part("rxx_")])).toBe("2 missed and 1 left blank.");
  });

  it("counts every section of a PrepTest", () => {
    expect(sittingInsight([part("rx"), part("r___", [], { id: "q" })])).toBe("3 of the 4 points lost were questions left blank.");
  });

  it("says nothing while any section is sealed, unfinished or missing", () => {
    const open = part("rx");
    expect(sittingInsight([open, part("rx", [], { status: "sealed" })])).toBeNull();
    expect(sittingInsight([open, part("rx", [], { unfinished: true })])).toBeNull();
    expect(sittingInsight([open, part("")])).toBeNull();
    expect(sittingInsight([])).toBeNull();
  });
});
