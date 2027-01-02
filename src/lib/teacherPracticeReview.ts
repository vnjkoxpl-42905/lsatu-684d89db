import { loadAllIndexPassages, loadPassages } from '@/features/rc/lib/rcBank';
import { supabase } from '@/integrations/supabase/client';
import { estimateScaledScore, hasOutdatedPt118Structure, type PracticeTestRun } from '@/lib/practiceTest';
import { loadPracticeTestReview, mapLrReviewQuestions, mapRcReviewQuestions, type PracticeTestReviewQuestion } from '@/lib/practiceTestReview';
import { fetchTeacherStandaloneSectionHistory, type SectionHistoryRow } from '@/lib/sectionHistory';
import { resolveStudentAccountId } from '@/lib/studentAccountScope';
import { assertActiveStudentScope } from '@/lib/studentScopedWork';
import type { StudentSubjectScope } from '@/lib/studentSubjectScope';

export interface TeacherQuestion extends PracticeTestReviewQuestion {
  rationale?: string;
}

interface SittingBase {
  id: string;
  pt: number;
  date: string;
  correct: number | null;
  total: number;
}

interface TestSitting extends SittingBase {
  kind: 'test';
  run: PracticeTestRun;
  scaled: number | null;
  estimated: boolean;
}

interface LrSitting extends SittingBase {
  kind: 'lr';
  section: number;
  row: SectionHistoryRow;
}

type FirstRcAttempt = Parameters<typeof mapRcReviewQuestions>[1][number];

interface RcSectionRecord {
  id: string;
  passage_ids: number[];
  completed_at: string | null;
  started_at: string;
  timed_section_sitting_id: string | null;
  resultsRevealedAt: unknown;
  practiceTestRunId: unknown;
  timedSectionSittingId: unknown;
  questionIds?: unknown;
}

interface RcSeal {
  sitting_id: string;
  review_state: 'pending' | 'completed' | 'skipped' | 'unrecorded';
  review_answers: { questionId: number; letter: string }[] | null;
  elapsed_ms: number;
}

interface RcSitting extends SittingBase {
  kind: 'rc';
  section: number;
  passageIds: number[];
  attempts: FirstRcAttempt[];
  seal: RcSeal | null;
}

export type TeacherPracticeSitting = TestSitting | LrSitting | RcSitting;

const PAGE = 250;

async function readPages<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await read(offset, offset + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

async function listTests(ownerId: string): Promise<TestSitting[]> {
  const rows = await readPages((from, to) => supabase.from('practice_test_runs')
    .select('id,user_id,pt,pace,status,legs,created_at,completed_at,raw_correct,raw_total,scaled_score,score_source,break_after_leg,break_taken,current_leg')
    .eq('user_id', ownerId).eq('status', 'complete').order('id').range(from, to));
  return rows.map((row) => {
    const run: PracticeTestRun = {
      id: row.id, userId: row.user_id, pt: row.pt, createdAt: row.created_at, status: 'complete',
      pace: row.pace as PracticeTestRun['pace'], legs: Array.isArray(row.legs) ? row.legs as unknown as PracticeTestRun['legs'] : [],
      breakAfterLeg: row.break_after_leg, breakTaken: row.break_taken, currentLeg: row.current_leg,
    };
    const total = row.raw_total ?? run.legs.reduce((n, leg) => n + leg.questionCount, 0);
    const savedLegScores = run.legs.length > 0 && run.legs.every((leg) => typeof leg.correct === 'number');
    const outdated = hasOutdatedPt118Structure(run);
    const correct = outdated ? null
      : row.raw_correct ?? (savedLegScores ? run.legs.reduce((n, leg) => n + (leg.correct ?? 0), 0) : null);
    return {
      id: row.id, kind: 'test', pt: row.pt, date: row.completed_at ?? row.created_at, run, total, correct,
      scaled: outdated ? null : row.scaled_score ?? (correct !== null && total > 0 ? estimateScaledScore(correct, total) : null),
      estimated: row.scaled_score === null || row.score_source !== 'official-table',
    };
  });
}

async function listLr(classId: string): Promise<LrSitting[]> {
  return (await fetchTeacherStandaloneSectionHistory(classId)).map((row) => ({
    id: row.id, kind: 'lr', pt: row.pt, section: row.section, date: row.completedAt,
    correct: row.initialScore, total: row.initialTotal, row,
  }));
}

async function loadRcSeals(ownerId: string, sittingIds: string[]): Promise<Map<string, RcSeal>> {
  const result = new Map<string, RcSeal>();
  for (let offset = 0; offset < sittingIds.length; offset += PAGE) {
    const { data, error } = await supabase.rpc('teacher_rc_section_review_v1' as never, {
      p_owner_id: ownerId, p_sitting_ids: sittingIds.slice(offset, offset + PAGE),
    } as never);
    if (error) throw error;
    for (const row of (data ?? []) as RcSeal[]) result.set(row.sitting_id, row);
  }
  return result;
}

async function listRc(ownerId: string): Promise<{ rows: RcSitting[]; protectedUnavailable: boolean }> {
  const [sessions, index] = await Promise.all([
    readPages((from, to) => supabase.from('rc_drill_sessions')
      // Project release metadata only. Widen the select literal so the type
      // checker doesn't recursively infer a shape from three JSON paths.
      .select('id,passage_ids,completed_at,started_at,config->resultsRevealedAt,config->practiceTestRunId,config->timedSectionSittingId,config->questionIds,timed_section_sitting_id' as string)
      .eq('user_id', ownerId).eq('status', 'completed').is('practice_test_run_id', null).order('id').range(from, to)
      .returns<RcSectionRecord[]>()),
    loadAllIndexPassages(),
  ]);
  const passages = new Map(index.map((passage) => [passage.passageId, passage]));
  const candidates = sessions.flatMap((session) => {
    // A session of chosen questions is not a sitting of the whole section.
    if (session.practiceTestRunId || session.questionIds != null || new Set(session.passage_ids).size !== 4 || session.passage_ids.length !== 4) return [];
    const first = passages.get(session.passage_ids[0]);
    if (!first || !session.passage_ids.every((id) => {
      const passage = passages.get(id);
      return passage?.preptest === first.preptest && passage.section === first.section;
    })) return [];
    const sittingId = session.timed_section_sitting_id ?? (typeof session.timedSectionSittingId === 'string' ? session.timedSectionSittingId : null);
    const revealed = typeof session.resultsRevealedAt === 'string' && Number.isFinite(Date.parse(session.resultsRevealedAt));
    if (!sittingId && !revealed) return [];
    return [{ session, first, sittingId }];
  });
  let protectedUnavailable = false;
  const seals = await loadRcSeals(ownerId, candidates.flatMap(({ sittingId }) => sittingId ? [sittingId] : []))
    .catch(() => { protectedUnavailable = true; return new Map<string, RcSeal>(); });
  const visible = candidates.filter(({ sittingId }) => !sittingId || seals.has(sittingId));
  if (visible.length !== candidates.length) protectedUnavailable = true;

  const released = visible.filter(({ sittingId }) => !sittingId || seals.get(sittingId)?.review_state !== 'pending');
  const attemptsBySession = new Map<string, FirstRcAttempt[]>();
  for (let offset = 0; offset < released.length; offset += 50) {
    const ids = released.slice(offset, offset + 50).map(({ session }) => session.id);
    const attempts = await readPages((from, to) => supabase.from('rc_attempts')
      .select('session_id,question_id,selected,is_correct,time_ms,flagged')
      .eq('user_id', ownerId).eq('is_first_attempt', true).in('session_id', ids).order('id').range(from, to));
    for (const attempt of attempts) {
      const saved = attemptsBySession.get(attempt.session_id) ?? [];
      saved.push(attempt);
      attemptsBySession.set(attempt.session_id, saved);
    }
  }
  return {
    protectedUnavailable,
    rows: visible.map(({ session, first, sittingId }) => {
      const questionIds = new Set(session.passage_ids.flatMap((id) => passages.get(id)?.questionIds ?? []));
      const attempts = [...new Map((attemptsBySession.get(session.id) ?? [])
        .filter((attempt) => questionIds.has(attempt.question_id)).map((attempt) => [attempt.question_id, attempt])).values()];
      const graded = attempts.some((attempt) => attempt.is_correct !== null) ||
        (attempts.length === questionIds.size && attempts.every((attempt) => attempt.selected === null));
      return {
        kind: 'rc', id: session.id, pt: first.preptest, section: first.section,
        date: session.completed_at ?? session.started_at, passageIds: session.passage_ids,
        total: questionIds.size, correct: graded ? attempts.filter((attempt) => attempt.is_correct === true).length : null,
        attempts, seal: sittingId ? seals.get(sittingId) ?? null : null,
      };
    }),
  };
}

export async function loadTeacherPracticeSittings(scope: StudentSubjectScope) {
  const ownerId = await resolveStudentAccountId(scope);
  const [tests, lr, rc] = await Promise.allSettled([listTests(ownerId), listLr(scope.studentId), listRc(ownerId)]);
  await assertActiveStudentScope(scope);
  const rows: TeacherPracticeSitting[] = [
    ...(tests.status === 'fulfilled' ? tests.value : []),
    ...(lr.status === 'fulfilled' ? lr.value : []),
    ...(rc.status === 'fulfilled' ? rc.value.rows : []),
  ];
  const unavailable = [
    ...(tests.status === 'rejected' ? ['PrepTests'] : []),
    ...(lr.status === 'rejected' ? ['LR sections'] : []),
    ...(rc.status === 'rejected' ? ['RC sections'] : rc.value.protectedUnavailable ? ['some RC sections'] : []),
  ];
  return { rows: rows.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)), unavailable };
}

export function teacherLrQuestions(row: SectionHistoryRow): TeacherQuestion[] {
  const reviewByQuestion = new Map(row.brResults?.filter((item) => item.brTouched !== false).map((item) => [item.qid, item]));
  const first = new Map(row.questions.map((item) => [item.qid, item]));
  return mapLrReviewQuestions(row.questions, '').map((question) => {
    const review = reviewByQuestion.get(question.id);
    return { ...question, blindReviewAnswer: review?.brAnswer || question.blindReviewAnswer,
      rationale: review?.brRationale || first.get(question.id)?.brRationale };
  });
}

export async function loadTeacherRcQuestions(sitting: RcSitting): Promise<TeacherQuestion[]> {
  if (sitting.seal?.review_state === 'pending' || sitting.attempts.length === 0) return [];
  const passages = await loadPassages(sitting.passageIds);
  if (passages.length !== sitting.passageIds.length) throw new Error('The saved section passages could not be loaded.');
  const reviewed = new Map(sitting.seal?.review_answers?.map((answer) => [String(answer.questionId), answer.letter]));
  return mapRcReviewQuestions(passages, sitting.attempts, sitting.id).map((question) => ({
    ...question, blindReviewAnswer: reviewed.get(question.id) ?? null,
  }));
}

export async function loadTeacherTestQuestions(scope: StudentSubjectScope, sitting: TestSitting) {
  const ownerId = await resolveStudentAccountId(scope);
  if (hasOutdatedPt118Structure(sitting.run)) return [];
  const result = await loadPracticeTestReview(ownerId, sitting.run);
  await assertActiveStudentScope(scope);
  return result;
}
