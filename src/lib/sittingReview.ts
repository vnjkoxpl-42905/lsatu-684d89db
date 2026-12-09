import { supabase } from "@/integrations/supabase/client";
import { fetchOwnedSectionReport, type SectionHistoryRow } from "@/lib/sectionHistory";
import { UNANSWERED, type SectionQuestionStat } from "@/lib/sectionHistorySave";
import type { Sitting } from "@/lib/studentAnalytics";

/**
 * Everything one PrepTest or section sitting saved, laid out for review: each
 * section, each question in it, what the student picked and what was credited.
 * Read-only. LR sections come from their saved section record (the same reader
 * the student's own section report uses), so a sealed section stays sealed.
 * A PrepTest's Reading Comprehension leg is an RC session tied to the run.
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
  /** RC only: what the RC question review needs to open it. */
  rc?: { questionId: number; passageId: number };
}

export interface SittingPart {
  id: string;
  kind: "lr" | "rc";
  /** Section number in the test, when known. */
  section: number | null;
  status: "released" | "sealed" | "missing";
  /** Why a sealed section cannot be read yet. */
  sealedReason?: "blind-review" | "practice-test";
  questions: SittingQuestion[];
  /** LR only: the saved record, for the full review walk. */
  row?: SectionHistoryRow;
}

export const partTitle = (part: SittingPart) =>
  `${part.section ? `Section ${part.section} · ` : ""}${part.kind === "rc" ? "Reading Comprehension" : "Logical Reasoning"}`;

export function lrQuestions(row: SectionHistoryRow): SittingQuestion[] {
  return row.questions.map((q: SectionQuestionStat) => {
    const answer = q.initialAnswer && q.initialAnswer !== UNANSWERED ? q.initialAnswer : null;
    return {
      key: q.qid,
      label: `PT${row.pt}.S${row.section}.Q${q.qnum}`,
      qnum: q.qnum,
      qtype: q.qtype || null,
      difficulty: Number.isFinite(q.difficulty) && q.difficulty > 0 ? q.difficulty : null,
      answer,
      correctAnswer: q.correctAnswer || null,
      correct: answer ? Boolean(q.initialCorrect) : false,
      timeMs: Number.isFinite(q.timeMs) ? q.timeMs : null,
    };
  }).sort((a, b) => a.qnum - b.qnum);
}

interface RcAttemptRow { question_id: number; passage_id: number; selected: string | null; is_correct: boolean | null; time_ms: number | null; created_at: string; session_id: string }
interface RcQuestionRow { question_id: number; preptest: number | null; section: number | null; position: number | null; question_type: string | null; correct_answer: string | null; difficulty: number | null }

/** One RC session's questions, first answer each, in test order. */
export function rcQuestions(attempts: RcAttemptRow[], meta: Map<number, RcQuestionRow>): SittingQuestion[] {
  const first = new Map<number, RcAttemptRow>();
  for (const a of [...attempts].sort((x, y) => x.created_at.localeCompare(y.created_at))) {
    if (!first.has(a.question_id)) first.set(a.question_id, a);
  }
  return [...first.values()].map((a) => {
    const q = meta.get(a.question_id);
    return {
      key: `rc:${a.question_id}`,
      label: q?.preptest && q.section && q.position ? `PT${q.preptest}.S${q.section}.Q${q.position}` : `RC question ${a.question_id}`,
      qnum: q?.position ?? 0,
      qtype: q?.question_type ?? null,
      difficulty: q?.difficulty ?? null,
      answer: a.selected ?? null,
      correctAnswer: q?.correct_answer ?? null,
      correct: a.is_correct ?? null,
      timeMs: a.time_ms ?? null,
      rc: { questionId: a.question_id, passageId: a.passage_id },
    };
  }).sort((a, b) => a.qnum - b.qnum);
}

async function loadLrPart(studentId: string, id: string): Promise<SittingPart> {
  const report = await fetchOwnedSectionReport(studentId, id);
  if (report.state === "released") {
    return { id, kind: "lr", section: report.row.section, status: "released", questions: lrQuestions(report.row), row: report.row };
  }
  if (report.state === "sealed") {
    return { id, kind: "lr", section: report.section, status: "sealed", sealedReason: report.reason, questions: [] };
  }
  return { id, kind: "lr", section: null, status: "missing", questions: [] };
}

async function loadRcParts(studentId: string, runId: string): Promise<SittingPart[]> {
  const sessions = await supabase.from("rc_drill_sessions")
    .select("id,practice_test_leg,status")
    .eq("user_id", studentId)
    .eq("practice_test_run_id", runId);
  if (sessions.error) throw sessions.error;
  const ids = (sessions.data ?? []).map((s) => s.id);
  if (!ids.length) return [];
  const attempts = await supabase.from("rc_attempts")
    .select("question_id,passage_id,selected,is_correct,time_ms,created_at,session_id")
    .eq("user_id", studentId)
    .in("session_id", ids)
    .order("created_at", { ascending: true });
  if (attempts.error) throw attempts.error;
  const rows = (attempts.data ?? []) as RcAttemptRow[];
  const qIds = [...new Set(rows.map((r) => r.question_id))];
  const meta = new Map<number, RcQuestionRow>();
  if (qIds.length) {
    const qs = await supabase.from("rc_questions")
      .select("question_id,preptest,section,position,question_type,correct_answer,difficulty")
      .in("question_id", qIds);
    if (qs.error) throw qs.error;
    for (const q of (qs.data ?? []) as RcQuestionRow[]) meta.set(q.question_id, q);
  }
  return (sessions.data ?? []).map((s) => {
    const questions = rcQuestions(rows.filter((r) => r.session_id === s.id), meta);
    const section = questions.map((q) => (q.rc ? meta.get(q.rc.questionId)?.section : null)).find((n) => n != null) ?? null;
    return { id: `rc:${s.id}`, kind: "rc" as const, section, status: questions.length ? "released" as const : "missing" as const, questions };
  });
}

export async function loadSittingReview(studentId: string, sitting: Sitting): Promise<SittingPart[]> {
  const [lr, rc] = await Promise.all([
    Promise.all((sitting.sectionIds ?? []).map((id) => loadLrPart(studentId, id))),
    sitting.kind === "preptest" && sitting.practiceTestRunId ? loadRcParts(studentId, sitting.practiceTestRunId) : Promise.resolve([]),
  ]);
  return [...lr, ...rc].sort((a, b) => (a.section ?? 99) - (b.section ?? 99));
}

/** Correct and answered counts for a part, from first answers. */
export function partScore(part: SittingPart) {
  return { correct: part.questions.filter((q) => q.correct).length, total: part.questions.length };
}
