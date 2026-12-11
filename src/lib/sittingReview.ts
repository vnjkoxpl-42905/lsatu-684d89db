import { supabase } from "@/integrations/supabase/client";
import { hasOutdatedPt118Structure, legLabel, type PracticeTestRun } from "@/lib/practiceTest";
import { loadPracticeTestReview, type PracticeTestLegReview } from "@/lib/practiceTestReview";
import { fetchOwnedSectionReport, type SectionHistoryRow } from "@/lib/sectionHistory";
import { UNANSWERED, type SectionQuestionStat } from "@/lib/sectionHistorySave";
import type { Sitting } from "@/lib/studentAnalytics";

/**
 * Everything one PrepTest or section sitting saved, laid out for review: each
 * section, each question in it, what the student picked and what was credited.
 * Read-only. A PrepTest goes through the same reader as the student's own exam
 * results. A standalone section goes through the section report reader, so a
 * section held for blind review stays sealed.
 */

export interface SittingQuestion {
  /** LR: the bank qid. RC: `rc:<question_id>`. */
  key: string;
  label: string;
  qnum: number;
  qtype: string | null;
  difficulty: number | null;
  answer: string | null;
  correctAnswer: string | null;
  correct: boolean | null;
  timeMs: number | null;
  blindReviewAnswer?: string | null;
  flagged?: boolean | null;
  /** Where the student can practise or replay this question. */
  href?: string | null;
  /** RC only: what the RC question review needs to open it. */
  rc?: { questionId: number; passageId: number };
}

export interface SittingPart {
  id: string;
  kind: "lr" | "rc";
  /** The section's published number, which its question labels use. */
  section: number | null;
  /** Heading, when it differs: a PrepTest numbers sections in the order sat. */
  title?: string;
  /** PrepTest only: position in the sitting. */
  legIndex?: number;
  status: "released" | "sealed" | "missing";
  /** PrepTest only: the exam ended before this section was finished. */
  unfinished?: boolean;
  /** Why a sealed section cannot be read yet. */
  sealedReason?: "blind-review" | "practice-test";
  questions: SittingQuestion[];
  /** Standalone LR only: the saved record, for the full review walk. */
  row?: SectionHistoryRow;
}

/** A sitting that exists but cannot be shown. Trying again will not help. */
export class SittingUnavailableError extends Error {}

export const partTitle = (part: SittingPart) => part.title
  ?? `${part.section ? `Section ${part.section} · ` : ""}${part.kind === "rc" ? "Reading Comprehension" : "Logical Reasoning"}`;

const letter = (value: string | null | undefined) => (value && value !== UNANSWERED ? value : null);

export function lrQuestions(row: Pick<SectionHistoryRow, "pt" | "section" | "questions" | "brResults">): SittingQuestion[] {
  const reviewed = new Map((row.brResults ?? [])
    .filter((r) => r.brTouched !== false && letter(r.brAnswer))
    .map((r) => [r.qid, r.brAnswer]));
  return row.questions.map((q: SectionQuestionStat) => {
    const answer = letter(q.initialAnswer);
    return {
      key: q.qid,
      label: `PT${row.pt}.S${row.section}.Q${q.qnum}`,
      qnum: q.qnum,
      qtype: q.qtype || null,
      difficulty: Number.isFinite(q.difficulty) && q.difficulty > 0 ? q.difficulty : null,
      answer,
      correctAnswer: q.correctAnswer || null,
      correct: answer ? q.initialCorrect ?? answer === q.correctAnswer : false,
      timeMs: Number.isFinite(q.timeMs) ? q.timeMs : null,
      blindReviewAnswer: reviewed.get(q.qid) ?? letter(q.brAnswer),
      flagged: Boolean(q.flagged),
    };
  }).sort((a, b) => a.qnum - b.qnum);
}

/** The exam results reader's output as review parts, in the order sat. */
export function partsFromLegReviews(run: PracticeTestRun, reviews: PracticeTestLegReview[]): SittingPart[] {
  return reviews.map((review) => {
    const leg = run.legs[review.legIndex];
    return {
      id: `leg-${review.legIndex}`,
      kind: leg.kind,
      section: leg.section,
      title: `Section ${review.legIndex + 1} · ${legLabel(leg)}`,
      legIndex: review.legIndex,
      status: review.available ? "released" as const : "missing" as const,
      unfinished: !leg.completedAt,
      questions: review.questions.map((q) => ({
        key: leg.kind === "rc" ? `rc:${q.id}` : q.id,
        label: `PT${run.pt}.S${leg.section}.Q${q.number}`,
        qnum: q.number,
        qtype: q.type,
        difficulty: null,
        answer: q.selected,
        correctAnswer: q.correctAnswer,
        correct: q.selected === null ? false : q.correct ?? q.selected === q.correctAnswer,
        timeMs: q.timeMs,
        blindReviewAnswer: q.blindReviewAnswer,
        flagged: q.flagged,
        href: q.href,
        ...(leg.kind === "rc" && q.passageId !== undefined ? { rc: { questionId: Number(q.id), passageId: q.passageId } } : {}),
      })).sort((a, b) => a.qnum - b.qnum),
    };
  });
}

async function loadLrPart(studentId: string, id: string): Promise<SittingPart> {
  const report = await fetchOwnedSectionReport(studentId, id);
  if (report.state === "released") {
    const questions = lrQuestions(report.row);
    // Sections saved before per-question answers were kept have a score and nothing to open.
    return { id, kind: "lr", section: report.row.section, status: questions.length ? "released" : "missing", questions, row: report.row };
  }
  if (report.state === "sealed") {
    return { id, kind: "lr", section: report.section, status: "sealed", sealedReason: report.reason, questions: [] };
  }
  return { id, kind: "lr", section: null, status: "missing", questions: [] };
}

async function loadPrepTestParts(studentId: string, runId: string): Promise<SittingPart[]> {
  const { data, error } = await supabase.from("practice_test_runs")
    .select("id,user_id,pt,pace,legs,created_at,break_after_leg,break_taken,current_leg")
    .eq("id", runId).eq("user_id", studentId).eq("status", "complete").maybeSingle();
  if (error) throw error;
  if (!data) throw new SittingUnavailableError("This PrepTest has no finished sitting to review.");
  const run: PracticeTestRun = {
    id: data.id, userId: data.user_id, pt: data.pt, pace: data.pace as PracticeTestRun["pace"], status: "complete",
    legs: Array.isArray(data.legs) ? data.legs as unknown as PracticeTestRun["legs"] : [],
    createdAt: data.created_at, breakAfterLeg: data.break_after_leg, breakTaken: data.break_taken, currentLeg: data.current_leg,
  };
  if (hasOutdatedPt118Structure(run)) {
    throw new SittingUnavailableError("This PrepTest 118 was taken in an earlier version of the exam, so its questions can't be shown here.");
  }
  return partsFromLegReviews(run, await loadPracticeTestReview(studentId, run));
}

export async function loadSittingReview(studentId: string, sitting: Sitting): Promise<SittingPart[]> {
  if (sitting.kind === "preptest" && sitting.practiceTestRunId) return loadPrepTestParts(studentId, sitting.practiceTestRunId);
  return Promise.all((sitting.sectionIds ?? []).map((id) => loadLrPart(studentId, id)));
}

/** Correct and total counts for a part, from first answers. */
export function partScore(part: SittingPart) {
  return { correct: part.questions.filter((q) => q.correct).length, total: part.questions.length };
}
