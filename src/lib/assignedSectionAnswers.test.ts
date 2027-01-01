import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  tables: {} as Record<string, { data: unknown; error: Error | null }>,
  filters: [] as unknown[][],
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const reply = () => db.tables[table] ?? { data: null, error: null };
      const builder: Record<string, unknown> = {
        maybeSingle: async () => reply(),
        then: (resolve: (value: unknown) => void) => resolve(reply()),
      };
      for (const op of ['select', 'eq', 'neq', 'not', 'is', 'gte', 'lte', 'order']) {
        builder[op] = (...args: unknown[]) => { db.filters.push([table, op, ...args]); return builder; };
      }
      return builder;
    },
  },
}));
vi.mock('@/lib/questionLoader', () => ({
  questionBank: {
    load: async () => {},
    getQuestion: (qid: string) => ({ qid, qtype: 'Flaw', difficulty: 2, correctAnswer: 'A' }),
  },
}));

import { UNANSWERED } from './sectionAnswer';
import { fetchOwnedSectionReport, ownsSectionHistoryRow } from './sectionHistory';
import { assignedAnswersReportId, hasSavedAssignmentAnswers, readAssignedAnswersReport } from './assignedSectionAnswers';

const assignment = {
  id: 'hw-1',
  question_qids: ['PT156-S2-Q1', 'PT156-S2-Q2', 'PT156-S2-Q3'],
  started_at: '2026-09-17T20:22:29Z',
  completed_at: '2026-09-18T14:08:33Z',
};
const answer = (n: number, selected: string, correct: boolean, time = 1000) =>
  ({ qid: `PT156-S2-Q${n}`, selected_answer: selected, correct, time_ms: time, br_marked: null });

describe('a finished section rebuilt from its saved answers', () => {
  beforeEach(() => {
    db.filters = [];
    db.tables = {
      homework_assignments: { data: assignment, error: null },
      attempts: { data: [answer(1, 'A', true), answer(2, 'C', false, 2000)], error: null },
    };
  });

  it('keeps every answer and grade, and shows an unanswered question as blank', async () => {
    const row = await readAssignedAnswersReport('student', 'hw-1');
    expect(row).toMatchObject({ initialScore: 1, initialTotal: 3, unansweredCount: 1, totalTimeMs: 3000, brUsed: false, answersOnly: true });
    expect(row!.questions.map((q) => [q.qnum, q.initialAnswer, q.initialCorrect, q.correctAnswer])).toEqual([
      [1, 'A', true, 'A'], [2, 'C', false, 'A'], [3, UNANSWERED, false, 'A'],
    ]);
  });

  it('lets the saved grade stand when the bank has changed since', async () => {
    db.tables.attempts.data = [answer(1, 'E', true)];
    expect((await readAssignedAnswersReport('student', 'hw-1'))!.questions[0]).toMatchObject({ initialCorrect: true, correctAnswer: 'E' });
  });

  it('opens through the normal report reader, for its own student only', async () => {
    const report = await fetchOwnedSectionReport('student', assignedAnswersReportId('hw-1'));
    expect(report).toMatchObject({ state: 'released', row: { id: 'assignment-hw-1', pt: 156, section: 2 } });
    expect(db.filters).toContainEqual(['homework_assignments', 'eq', 'student_id', 'student']);
    expect(db.filters).toContainEqual(['attempts', 'eq', 'class_id', 'student']);
    db.tables.homework_assignments.data = null;
    expect(await fetchOwnedSectionReport('someone-else', assignedAnswersReportId('hw-1'))).toEqual({ state: 'not-found' });
  });

  it('counts as the student\'s own work, so it opens without Analytics access', async () => {
    expect(await ownsSectionHistoryRow('student', assignedAnswersReportId('hw-1'))).toBe(true);
    db.tables.attempts = { data: null, error: new Error('offline') };
    expect(await ownsSectionHistoryRow('student', assignedAnswersReportId('hw-1'))).toBe(false);
    db.tables.homework_assignments.data = null;
    expect(await ownsSectionHistoryRow('someone-else', assignedAnswersReportId('hw-1'))).toBe(false);
  });

  it('reads only the answers from this sitting', async () => {
    await readAssignedAnswersReport('student', 'hw-1');
    expect(db.filters).toContainEqual(['attempts', 'gte', 'timestamp_iso', '2026-09-17T20:22:29.000Z']);
    expect(db.filters).toContainEqual(['attempts', 'lte', 'timestamp_iso', '2026-09-18T14:09:33.000Z']);
  });

  it('never lets an old blind review answer stand in for a first answer', async () => {
    await readAssignedAnswersReport('student', 'hw-1');
    expect(db.filters).toContainEqual(['attempts', 'not', 'br_selected', 'is', true]);
  });

  it('never opens newer work, whose score waits for blind review', async () => {
    const newer = { ...assignment, started_at: '2026-12-29T20:40:00Z', completed_at: '2026-12-29T21:55:31Z' };
    db.tables.homework_assignments.data = newer;
    expect(await hasSavedAssignmentAnswers('student', newer)).toBe(false);
    expect(await readAssignedAnswersReport('student', 'hw-1')).toBeNull();
    expect(db.filters.some(([table]) => table === 'attempts')).toBe(false);
  });

  it('has nothing to open without answers, and throws on a failed read', async () => {
    db.tables.attempts = { data: [], error: null };
    expect(await hasSavedAssignmentAnswers('student', assignment)).toBe(false);
    db.tables.attempts = { data: null, error: new Error('offline') };
    await expect(hasSavedAssignmentAnswers('student', assignment)).rejects.toThrow('offline');
  });
});
