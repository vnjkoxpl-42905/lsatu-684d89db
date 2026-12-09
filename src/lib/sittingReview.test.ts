import { describe, expect, it } from "vitest";
import { lrQuestions, partScore, partTitle, rcQuestions } from "./sittingReview";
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

describe("rcQuestions", () => {
  it("keeps the first answer per question and labels it from the RC bank", () => {
    const at = (question_id: number, selected: string, created_at: string, is_correct: boolean) =>
      ({ question_id, passage_id: 9, selected, is_correct, time_ms: 1000, created_at, session_id: "s" });
    const meta = new Map([[5, { question_id: 5, preptest: 154, section: 3, position: 2, question_type: "Main Point", correct_answer: "A", difficulty: 2 }]]);
    const qs = rcQuestions([at(5, "C", "2026-12-06T10:01:00Z", false), at(5, "A", "2026-12-06T10:00:00Z", true)], meta);
    expect(qs).toHaveLength(1);
    expect(qs[0]).toMatchObject({ label: "PT154.S3.Q2", answer: "A", correct: true, rc: { questionId: 5, passageId: 9 } });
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
