/**
 * Reports for assigned sections finished before a finished section saved one.
 *
 * Until 2026-10-03 a report row was written only when the student left blind
 * review, so a student who stopped earlier has every answer saved in
 * `attempts` and no report to open. This lays those saved answers out as the
 * same report. It only reads: nothing is written, regraded or changed.
 */
import { supabase } from '@/integrations/supabase/client';
import { excludeUncountedAttempts } from '@/lib/attemptsFilter';
import { singleSectionOf } from '@/lib/drillRunSpec';
import { questionBank } from '@/lib/questionLoader';
import { UNANSWERED } from '@/lib/sectionAnswer';
import { analyseSection } from '@/lib/sectionAnalysis';
import type { SectionHistoryRow } from '@/lib/sectionHistory';
import { buildSectionTotals, tally, type SectionQuestionStat } from '@/lib/sectionHistorySave';

const PREFIX = 'assignment-';
/** From here on every finished section closes with its own report row, and assigned ones wait for blind review. */
const REPORTS_SAVED_FROM = Date.parse('2026-10-03T00:00:00Z');
/** The answers were saved one by one as the assignment closed. */
const SAVE_SLACK_MS = 60_000;

interface FinishedAssignment {
  id: string;
  question_qids: string[];
  started_at?: string | null;
  completed_at?: string | null;
}

interface SavedAnswer {
  qid: string;
  selected_answer: string | null;
  correct: boolean;
  time_ms: number | null;
  br_marked: boolean | null;
}

/** The report address for a section opened from its assignment's saved answers. */
export const assignedAnswersReportId = (assignmentId: string): string => `${PREFIX}${assignmentId}`;

export const assignmentIdOfReport = (reportId: string): string | null =>
  reportId.startsWith(PREFIX) ? reportId.slice(PREFIX.length) : null;

/** Newer work is left out, so this can never show a score that is waiting on blind review. */
const closedBeforeReports = (assignment: FinishedAssignment): boolean => {
  const finished = Date.parse(assignment.completed_at ?? '');
  return Number.isFinite(finished) && finished < REPORTS_SAVED_FROM;
};

/** The answers this assignment closed with, the last one saved per question. Throws on a failed read. */
async function savedAnswers(userId: string, assignment: FinishedAssignment): Promise<Map<string, SavedAnswer>> {
  const section = singleSectionOf(assignment.question_qids);
  const from = Date.parse(assignment.started_at ?? '');
  if (!section || !Number.isFinite(from) || !closedBeforeReports(assignment)) return new Map();
  const to = Date.parse(assignment.completed_at!) + SAVE_SLACK_MS;
  const { data, error } = await excludeUncountedAttempts(supabase
    .from('attempts')
    .select('qid,selected_answer,correct,time_ms,br_marked')
    .eq('class_id', userId)
    .eq('mode', 'full-section')
    .eq('pt', section.pt)
    .eq('section', section.section)
    .is('timed_pt_run_id', null)
    .is('timed_section_sitting_id', null)
    .gte('timestamp_iso', new Date(from).toISOString())
    .lte('timestamp_iso', new Date(to).toISOString()))
    .order('timestamp_iso', { ascending: true });
  if (error) throw error;
  return new Map(((data ?? []) as unknown as SavedAnswer[]).map((answer) => [answer.qid, answer]));
}

export async function hasSavedAssignmentAnswers(userId: string, assignment: FinishedAssignment): Promise<boolean> {
  return (await savedAnswers(userId, assignment)).size > 0;
}

async function ownFinishedAssignment(userId: string, assignmentId: string): Promise<FinishedAssignment | null> {
  const { data, error } = await supabase
    .from('homework_assignments')
    .select('id,question_qids,started_at,completed_at')
    .eq('id', assignmentId)
    .eq('student_id', userId)
    .eq('status', 'completed')
    .maybeSingle();
  if (error) throw error;
  return data as FinishedAssignment | null;
}

/** True when this student finished the assignment and it has saved answers to open. Throws on a failed read. */
export async function ownsAssignedAnswersReport(userId: string, assignmentId: string): Promise<boolean> {
  const assignment = await ownFinishedAssignment(userId, assignmentId);
  return !!assignment && hasSavedAssignmentAnswers(userId, assignment);
}

/** The whole report for one finished assignment, or null when it has no saved answers to lay out. */
export async function readAssignedAnswersReport(userId: string, assignmentId: string): Promise<SectionHistoryRow | null> {
  const assignment = await ownFinishedAssignment(userId, assignmentId);
  if (!assignment) return null;
  const section = singleSectionOf(assignment.question_qids);
  const answers = await savedAnswers(userId, assignment);
  if (!section || answers.size === 0) return null;

  await questionBank.load();
  const questions = assignment.question_qids.map((qid, index): SectionQuestionStat => {
    const question = questionBank.getQuestion(qid);
    if (!question) throw new Error('Could not load the questions for this section.');
    const answer = answers.get(qid);
    return {
      qid,
      qnum: index + 1,
      qtype: question.qtype,
      difficulty: question.difficulty,
      initialAnswer: answer?.selected_answer || UNANSWERED,
      // The saved grade stands, even if the bank has changed since.
      correctAnswer: answer?.correct && answer.selected_answer ? answer.selected_answer : question.correctAnswer,
      initialCorrect: Boolean(answer?.correct),
      timeMs: answer?.time_ms ?? 0,
      switchCount: 0,
      reasoningTypes: question.reasoningType?.length ? question.reasoningType : undefined,
      questionFeatures: question.questionFeatures?.length ? question.questionFeatures : undefined,
      flagged: Boolean(answer?.br_marked),
    };
  });
  const totals = buildSectionTotals(questions);
  return {
    id: assignedAnswersReportId(assignment.id),
    answersOnly: true,
    practiceTestRunId: null,
    pt: section.pt,
    section: section.section,
    mode: 'full-section',
    initialScore: totals.initialScore,
    initialTotal: totals.initialTotal,
    initialPercent: totals.initialPercent,
    brScore: null,
    brPercent: null,
    brDelta: null,
    brUsed: false,
    totalTimeMs: totals.totalTimeMs,
    avgTimeMs: totals.avgTimeMs,
    unansweredCount: totals.unansweredCount,
    byQtype: tally(questions, (q) => q.qtype),
    byDifficulty: tally(questions, (q) => q.difficulty),
    questions,
    // The clock it was sat on was not saved, so no timing rule is applied.
    analysis: analyseSection({ questions, paceMsPerQuestion: null, blindReviewDone: false }),
    analysisSource: 'first-pass',
    releaseRequiresBr: false,
    assignmentId: assignment.id,
    predictedScore: null,
    brResults: null,
    completedAt: assignment.completed_at!,
  };
}
