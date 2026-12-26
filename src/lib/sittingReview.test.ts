import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ run: null as Record<string, unknown> | null, filters: [] as unknown[], review: vi.fn(), report: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => {
  const query = {
    select: () => query,
    eq: (column: string, value: unknown) => { db.filters.push([column, value]); return query; },
    maybeSingle: async () => ({ data: db.run, error: null }),
  };
  return { supabase: { from: () => query } };
});
vi.mock("./practiceTestReview", () => ({ loadPracticeTestReview: db.review }));
vi.mock("./sectionHistory", async (original) => ({ ...(await original<typeof import("./sectionHistory")>()), fetchOwnedSectionReport: db.report }));

import { loadSittingReview, lrQuestions, partScore, partsFromLegReviews, partTitle, SittingUnavailableError } from "./sittingReview";
import type { PracticeTestRun } from "./practiceTest";
import type { PracticeTestReviewQuestion } from "./practiceTestReview";
import { UNANSWERED } from "./sectionHistorySave";
import { buildSittings, isReviewableSitting, type StudentPractice } from "./studentAnalytics";
import type { SectionHistoryRow } from "./sectionHistory";

const stat = (qnum: number, initialAnswer: string, correctAnswer: string) => ({
  qid: `q${qnum}`, qnum, qtype: "Flaw", difficulty: 3, initialAnswer, correctAnswer,
  initialCorrect: initialAnswer === correctAnswer, timeMs: 61000, switchCount: 0,
});

describe("lrQuestions", () => {
  it("lists each question in order with the first answer and the credited one", () => {
    const row = { pt: 154, section: 2, questions: [stat(2, "C", "D"), stat(1, "B", "B"), stat(3, UNANSWERED, "A")] } as unknown as SectionHistoryRow;
    const qs = lrQuestions(row);
    expect(qs.map((q) => q.label)).toEqual(["PT154.S2.Q1", "PT154.S2.Q2", "PT154.S2.Q3"]);
    expect(qs[0]).toMatchObject({ answer: "B", correctAnswer: "B", correct: true });
    expect(qs[1]).toMatchObject({ answer: "C", correctAnswer: "D", correct: false });
    // An unanswered question counts as missed and shows no picked letter.
    expect(qs[2]).toMatchObject({ answer: null, correct: false });
    expect(partScore({ id: "x", kind: "lr", section: 2, status: "released", questions: qs })).toEqual({ correct: 1, total: 3 });
  });
});

describe("standalone sections", () => {
  it("says an old section with no saved answers has none, instead of none missed", async () => {
    db.report.mockResolvedValue({ state: "released", row: { pt: 110, section: 2, questions: [], brResults: null } });
    const parts = await loadSittingReview("u", { kind: "section", sectionIds: ["s1"] } as unknown as Parameters<typeof loadSittingReview>[1]);
    expect(parts).toMatchObject([{ status: "missing", section: 2, questions: [] }]);
  });
});

describe("lrQuestions blind review", () => {
  it("prefers the later saved blind review over the one in the sitting record, and skips untouched ones", () => {
    const row = { pt: 154, section: 2, questions: [{ ...stat(1, "B", "D"), brAnswer: "C", flagged: true }, stat(2, "A", "A")],
      brResults: [{ qid: "q1", brAnswer: "D", brTouched: true }, { qid: "q2", brAnswer: "A", brTouched: false }] } as unknown as SectionHistoryRow;
    const qs = lrQuestions(row);
    expect(qs[0]).toMatchObject({ blindReviewAnswer: "D", flagged: true });
    expect(qs[1]).toMatchObject({ blindReviewAnswer: null, flagged: false });
  });
});

const run = {
  id: "run1", userId: "u", pt: 154, status: "complete",
  legs: [
    { kind: "rc", section: 3, questionCount: 2, passageIds: [9], completedAt: "x" },
    { kind: "lr", section: 1, questionCount: 1, completedAt: "x" },
    { kind: "lr", section: 2, questionCount: 1 },
  ],
} as unknown as PracticeTestRun;
const question = (over: Partial<PracticeTestReviewQuestion>): PracticeTestReviewQuestion => ({
  id: "481", number: 1, type: "Main Point", selected: "A", correctAnswer: "A", correct: true, timeMs: 1000, flagged: null, blindReviewAnswer: null, href: "/x", ...over,
});

describe("partsFromLegReviews", () => {
  it("titles sections in the order sat, keeps published labels, and counts blanks as missed", () => {
    const [rc, lr, open] = partsFromLegReviews(run, [
      { legIndex: 0, available: true, questions: [question({ passageId: 9 }), question({ id: "482", number: 2, selected: null, correct: null, passageId: 9 })] },
      { legIndex: 1, available: true, questions: [question({ id: "PT154-S1-Q1", selected: "C", correctAnswer: "D", correct: null })] },
      { legIndex: 2, available: false, questions: [] },
    ]);
    expect(partTitle(rc)).toBe("Section 1 · Reading Comprehension");
    expect(rc.questions[0]).toMatchObject({ key: "rc:481", label: "PT154.S3.Q1", rc: { questionId: 481, passageId: 9 } });
    expect(partScore(rc)).toEqual({ correct: 1, total: 2 });
    // An older record without a saved outcome is graded from its saved letters.
    expect(lr.questions[0]).toMatchObject({ key: "PT154-S1-Q1", correct: false });
    expect(open).toMatchObject({ status: "missing", unfinished: true });
  });
});

describe("loadSittingReview", () => {
  const sitting = { kind: "preptest", practiceTestRunId: "run1" } as Parameters<typeof loadSittingReview>[1];
  beforeEach(() => { db.filters = []; db.review.mockReset().mockResolvedValue([]); });

  it("reads only this student's finished run", async () => {
    db.run = { id: "run1", user_id: "u", pt: 154, pace: "standard", legs: run.legs, created_at: "x", break_after_leg: 2, break_taken: true, current_leg: 3 };
    await loadSittingReview("u", sitting);
    expect(db.filters).toEqual([["id", "run1"], ["user_id", "u"], ["status", "complete"]]);
    expect(db.review).toHaveBeenCalledWith("u", expect.objectContaining({ id: "run1", userId: "u", status: "complete" }));
  });

  it("refuses a run that is gone and the outdated PrepTest 118", async () => {
    db.run = null;
    await expect(loadSittingReview("u", sitting)).rejects.toBeInstanceOf(SittingUnavailableError);
    db.run = { id: "run1", user_id: "u", pt: 118, pace: "standard", legs: run.legs, created_at: "x", break_after_leg: 2, break_taken: true, current_leg: 3 };
    await expect(loadSittingReview("u", sitting)).rejects.toBeInstanceOf(SittingUnavailableError);
    expect(db.review).not.toHaveBeenCalled();
  });
});

describe("partTitle", () => {
  it("names the section and its kind", () => {
    expect(partTitle({ id: "a", kind: "rc", section: 3, status: "released", questions: [] })).toBe("Section 3 · Reading Comprehension");
    expect(partTitle({ id: "b", kind: "lr", section: null, status: "missing", questions: [] })).toBe("Logical Reasoning");
  });
});

describe("buildSittings", () => {
  it("makes PrepTests and sections reviewable, with the PrepTest's sections in order", () => {
    const practice: StudentPractice = {
      attempts: [], drills: [],
      practiceTests: [{ id: "run1", pt: 154, status: "complete", completed_at: "2026-12-06T18:00:00Z", raw_correct: 42, raw_total: 78, scaled_score: 148 }],
      sections: [
        { id: "s2", pt: 154, section: 2, mode: "full-section", initial_score: 12, initial_total: 25, br_used: false, br_score: null, br_total: null, completed_at: "2026-12-06T17:18:00Z", time_taken_ms: 1, practice_test_run_id: "run1" },
        { id: "s1", pt: 154, section: 1, mode: "full-section", initial_score: 14, initial_total: 26, br_used: false, br_score: null, br_total: null, completed_at: "2026-12-06T16:02:00Z", time_taken_ms: 1, practice_test_run_id: "run1" },
      ],
    };
    const sittings = buildSittings(practice);
    const pt = sittings.find((s) => s.kind === "preptest")!;
    expect(pt).toMatchObject({ practiceTestRunId: "run1", sectionIds: ["s1", "s2"] });
    expect(isReviewableSitting(pt)).toBe(true);
    expect(sittings.filter((s) => s.kind === "section").every(isReviewableSitting)).toBe(true);
  });
});
