import { supabase } from '@/integrations/supabase/client';
import { excludeUncountedAttempts } from '@/lib/attemptsFilter';
import { UNANSWERED } from '@/lib/sectionAnswer';
import { isPracticeTestRunComplete, readReleasedSectionRows } from '@/lib/sectionRelease';
import { NOT_TRAINING_SECTION_FILTER } from '@/lib/trainingSittings';

/**
 * Every LR answer a results screen may show or count for one student.
 *
 * `attempts` holds section answers as soon as a section closes, before its
 * blind review or the rest of its practice test is finished, and older rows do
 * not say which sitting they came from. So section answers come from the saved
 * section records, which know whether they are released, and only drill answers
 * are read straight from `attempts`.
 *
 * Older sections saved no per-question detail, or no record at all. Their
 * `attempts` rows are kept, unless that PrepTest section also has a sealed
 * record or belongs to an unfinished practice test.
 *
 * Any failed read throws, so a screen shows an error and never a sealed answer.
 */

export interface ReleasedLrAnswer {
  qid: string;
  pt: number | null;
  section: number | null;
  qnum: number | null;
  qtype: string | null;
  level: number | null;
  mode: string | null;
  selected_answer: string | null;
  correct: boolean | null;
  time_ms: number | null;
  timestamp_iso: string | null;
  br_answer: string | null;
  br_outcome: string | null;
}

interface SavedAnswerRow extends ReleasedLrAnswer {
  timed_pt_run_id: string | null;
}

interface SectionDetailRow {
  id: string;
  pt: number | null;
  section: number | null;
  completed_at: string | null;
  questions_json: unknown;
}

interface SectionKeyRow { id: string; pt: number | null; section: number | null }

export interface PracticeTestLegWindow { pt: number; section: number; from: number; to: number }

interface PracticeTestRow { id: string; pt: number | null; status: string | null; legs: unknown }

const PAGE_SIZE = 500;
/** Covers the gap between the account clock and the browser clock at closeout. */
const CLOSEOUT_SLACK_MS = 5 * 60_000;

type Page = PromiseLike<{ data: unknown; error: unknown }>;

async function allPages<T>(read: (from: number, to: number) => Page): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await read(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

const sectionKey = (pt: number | null, section: number | null) => `${pt}.${section}`;

/** When each LR section of these practice tests was being sat. A section not started yet has no window. */
export function practiceTestLegWindows(runs: ReadonlyArray<{ pt: number | null; legs: unknown }>): PracticeTestLegWindow[] {
  return runs.flatMap((run) => (Array.isArray(run.legs) ? run.legs : []).flatMap((raw) => {
    const leg = (raw ?? {}) as { kind?: unknown; section?: unknown; startedAt?: unknown; completedAt?: unknown };
    const section = Number(leg.section);
    const from = typeof leg.startedAt === 'string' ? Date.parse(leg.startedAt) : NaN;
    if (leg.kind !== 'lr' || run.pt === null || !Number.isInteger(section) || !Number.isFinite(from)) return [];
    const ended = typeof leg.completedAt === 'string' ? Date.parse(leg.completedAt) : NaN;
    return [{ pt: run.pt, section, from, to: Number.isFinite(ended) ? ended + CLOSEOUT_SLACK_MS : Infinity }];
  }));
}

/** When each finished section was being sat, from its sitting's own start and finish. */
export function finishedSectionWindows(
  sections: ReadonlyArray<{ client_sitting_id: string; pt: number; section: number }>,
  sittings: ReadonlyArray<{ id: string; created_at: string; closed_at: string | null }>,
): PracticeTestLegWindow[] {
  const byId = new Map(sittings.map((sitting) => [sitting.id, sitting]));
  return sections.flatMap(({ client_sitting_id, pt, section }) => {
    const sitting = byId.get(client_sitting_id);
    const from = Date.parse(sitting?.created_at ?? '');
    const to = Date.parse(sitting?.closed_at ?? '');
    if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
    return [{ pt, section, from: from - CLOSEOUT_SLACK_MS, to: to + CLOSEOUT_SLACK_MS }];
  });
}

/** True when an answer was saved while that practice test section was being sat. */
export function savedDuringLeg(
  windows: readonly PracticeTestLegWindow[],
  answer: { pt: number | null; section: number | null; at: string | null },
): boolean {
  const at = answer.at ? Date.parse(answer.at) : NaN;
  return windows.some((leg) => leg.pt === answer.pt && leg.section === answer.section
    // An undated answer cannot be placed outside the sitting, so it stays hidden.
    && (!Number.isFinite(at) || (at >= leg.from && at <= leg.to)));
}

function sectionAnswers(row: SectionDetailRow): ReleasedLrAnswer[] {
  if (!Array.isArray(row.questions_json)) return [];
  return row.questions_json.flatMap((raw) => {
    const q = (raw ?? {}) as Record<string, unknown>;
    if (typeof q.qid !== 'string' || !q.qid) return [];
    if (typeof q.initialAnswer !== 'string' || !q.initialAnswer || q.initialAnswer === UNANSWERED) return [];
    if (typeof q.initialCorrect !== 'boolean') return [];
    return [{
      qid: q.qid, pt: row.pt, section: row.section,
      qnum: typeof q.qnum === 'number' ? q.qnum : null,
      qtype: typeof q.qtype === 'string' ? q.qtype : null,
      level: typeof q.difficulty === 'number' ? q.difficulty : null,
      mode: 'full-section',
      selected_answer: q.initialAnswer, correct: q.initialCorrect,
      time_ms: typeof q.timeMs === 'number' ? q.timeMs : null,
      timestamp_iso: row.completed_at,
      br_answer: typeof q.brAnswer === 'string' && q.brAnswer ? q.brAnswer : null,
      br_outcome: null,
    }];
  });
}

/** `studentId` is the account id, which is also `class_id`. */
export async function loadReleasedLrAnswers(studentId: string): Promise<ReleasedLrAnswer[]> {
  const [saved, runs, sectionKeys] = await Promise.all([
    allPages<SavedAnswerRow>((from, to) => excludeUncountedAttempts(
      supabase.from('attempts')
        .select('qid,pt,section,qnum,qtype,level,mode,selected_answer,correct,time_ms,timestamp_iso,br_answer,br_outcome,timed_pt_run_id'),
    ).eq('class_id', studentId).order('timestamp_iso', { ascending: true }).order('id').range(from, to)),
    allPages<PracticeTestRow>((from, to) => supabase.from('practice_test_runs')
      .select('id,pt,status,legs').eq('user_id', studentId).order('id').range(from, to)),
    allPages<SectionKeyRow>((from, to) => supabase.from('section_history')
      .select('id,pt,section').eq('class_id', studentId).or(NOT_TRAINING_SECTION_FILTER).order('id').range(from, to)),
  ]);
  const completedRuns = new Set(runs.filter((run) => isPracticeTestRunComplete(run.status)).map((run) => run.id));
  const released = await readReleasedSectionRows<SectionDetailRow>(
    { column: 'class_id', value: studentId, order: 'id', completedRuns },
    'id,pt,section,completed_at,questions_json',
  );

  const fromSections = released.flatMap(sectionAnswers);
  const covered = new Set(fromSections.map((answer) => answer.qid));
  const releasedIds = new Set(released.map((row) => row.id));
  const sealed = new Set(sectionKeys.filter((row) => !releasedIds.has(row.id)).map((row) => sectionKey(row.pt, row.section)));
  const unfinished = practiceTestLegWindows(runs.filter((run) => !completedRuns.has(run.id)));

  const kept = saved.filter((row) => {
    if (row.mode !== 'full-section') return true;
    if (covered.has(row.qid) || sealed.has(sectionKey(row.pt, row.section))) return false;
    if (row.timed_pt_run_id && !completedRuns.has(row.timed_pt_run_id)) return false;
    return !savedDuringLeg(unfinished, { pt: row.pt, section: row.section, at: row.timestamp_iso });
  }).map(({ timed_pt_run_id: _run, ...answer }) => answer);

  return [...kept, ...fromSections].sort((a, b) => (a.timestamp_iso ?? '').localeCompare(b.timestamp_iso ?? ''));
}
