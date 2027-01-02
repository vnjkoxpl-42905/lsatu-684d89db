import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { loadReleasedLrAnswers } from "@/lib/releasedLrAnswers";
import { drillAnswersMissingFrom, loadRcAttempts, loadStudentDrillRuns, type AttemptRow } from "@/lib/studentAnalytics";

type PracticeRow = Pick<AttemptRow, "qid" | "correct" | "timestamp_iso">;
type Prior = "Seen" | "Missed" | "Correct" | "Used live";

/** Correctness comes only from the same released work that the teacher can review. */
export function practiceIndex(attempts: PracticeRow[], seen: string[], live: string[]) {
  const index = new Map<string, Prior>();
  for (const key of seen) index.set(key, "Seen");
  for (const key of live) index.set(key, "Used live");
  const dated = [...attempts].sort((a, b) => (a.timestamp_iso ?? "").localeCompare(b.timestamp_iso ?? ""));
  for (const row of dated) {
    if (row.correct != null) index.set(row.qid, row.correct ? "Correct" : "Missed");
    else if (!index.has(row.qid)) index.set(row.qid, "Seen");
  }
  return index;
}

export function priorLabel(index: Map<string, Prior> | undefined, keys: { id: string; bankId?: string }[]) {
  if (!index) return "";
  const marks = keys.map(({ id, bankId }) => (bankId && index.get(bankId)) || index.get(id)).filter(Boolean);
  if (!marks.length) return "";
  if (keys.length === 1) return marks[0] ?? "";
  const missed = marks.filter((m) => m === "Missed").length;
  return `${marks.length}/${keys.length} seen${missed ? ` · ${missed} missed` : ""}`;
}

async function recentSessions(teacherId: string, studentId: string) {
  // Project only question IDs. Never download other lessons' notes, replies or drawings.
  const db: SupabaseClient = supabase;
  const sessions = await db.from("live_sessions").select("id").eq("teacher_id", teacherId)
    .eq("student_id", studentId).eq("status", "ended").order("created_at", { ascending: false }).limit(50);
  if (sessions.error) throw sessions.error;
  if (!sessions.data.length) return [];
  const { data, error } = await db.from("live_events").select("qid:body->>qid")
    .in("session_id", sessions.data.map((r) => r.id)).eq("body->>k", "open").order("at", { ascending: false }).limit(1000);
  if (error) throw error;
  return data.map((r) => String(r.qid));
}

async function exposures(studentId: string) {
  const { data, error } = await supabase.from("question_exposures").select("question_id")
    .eq("user_id", studentId).order("shown_at", { ascending: false }).limit(1000);
  if (error) throw error;
  return data.map((r) => r.question_id);
}

export async function loadPracticeHistory(teacherId: string, studentId: string) {
  const sources = await Promise.allSettled([
    loadReleasedLrAnswers(studentId), loadStudentDrillRuns(studentId), loadRcAttempts(studentId),
    exposures(studentId), recentSessions(teacherId, studentId),
  ] as const);
  const [lr, drills, rc, seen, live] = sources;
  const attempts = lr.status === "fulfilled" ? lr.value : [];
  const extra = drills.status === "fulfilled" && lr.status === "fulfilled" ? drillAnswersMissingFrom(attempts, drills.value) : [];
  return {
    partial: sources.some((s) => s.status === "rejected"),
    index: practiceIndex([...attempts, ...extra, ...(rc.status === "fulfilled" ? rc.value : [])],
      seen.status === "fulfilled" ? seen.value : [], live.status === "fulfilled" ? live.value : []),
  };
}
