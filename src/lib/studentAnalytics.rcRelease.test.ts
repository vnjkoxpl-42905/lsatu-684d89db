import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, failing: '' }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (table: string) => {
  const tests: Array<(row: Row) => boolean> = [];
  const chain: Record<string, unknown> = {};
  Object.assign(chain, {
    select: () => chain, order: () => chain, range: () => chain,
    eq: (col: string, value: unknown) => { tests.push((row) => row[col] === value); return chain; },
    in: (col: string, values: unknown[]) => { tests.push((row) => values.includes(row[col])); return chain; },
    then: (done: (value: unknown) => unknown) => Promise.resolve(db.failing === table
      ? { data: null, error: new Error(`${table} offline`) }
      : { data: (db.tables[table] ?? []).filter((row) => tests.every((test) => test(row))), error: null }).then(done),
  });
  return chain;
} } }));
vi.mock('@/lib/questionLoader', () => ({ questionBank: { getQuestion: () => null } }));

import { loadRcAttempts, tagAnalytics } from './studentAnalytics';

const session = (id: string, extra: Row = {}): Row => ({ id, user_id: 'me', status: 'completed', completed_at: '2026-12-01T00:00:00Z',
  excluded_from_analytics: false, practice_test_run_id: null, practice_test_leg: null, timed_section_sitting_id: null, config: { mode: 'drill', reveal: 'per_passage' }, ...extra });
const answer = (session_id: string, question_id: number): Row => ({ id: `${session_id}-${question_id}`, user_id: 'me', session_id, question_id,
  passage_id: 1, selected: 'B', is_correct: false, time_ms: 1000, created_at: '2026-12-01T00:00:00Z' });

describe('loadRcAttempts shows a result only once it is released', () => {
  beforeEach(() => {
    db.failing = '';
    db.tables = {
      rc_questions: [1, 2, 3, 4].map((id) => ({ question_id: id, preptest: 101, section: 2, position: id, question_type: 'Main Point', correct_answer: 'A', difficulty: 3 })),
      rc_passages: [{ passage_id: 1, topic: 'Law' }], practice_test_runs: [{ id: 'run', status: 'in-progress' }],
      rc_drill_sessions: [session('done'), session('leg', { practice_test_run_id: 'run', practice_test_leg: 1 }), session('open', { status: 'in_progress', completed_at: null }), session('left-out', { excluded_from_analytics: true })],
      rc_attempts: [answer('done', 1), answer('leg', 2), answer('open', 3), answer('left-out', 4)],
    };
  });

  it('withholds the answer, verdict, time and key of an unfinished test or drill', async () => {
    const rows = await loadRcAttempts('me');
    expect(rows.map((row) => row.qid)).toEqual(['rc:1', 'rc:2', 'rc:3']);
    expect(rows[0]).toMatchObject({ selected_answer: 'B', correct: false, correct_answer: 'A' });
    for (const hidden of rows.slice(1)) expect(hidden).toMatchObject({ selected_answer: null, correct: null, time_ms: null, correct_answer: null });
    expect(tagAnalytics(rows, 170).every((tag) => tag.answered === 1)).toBe(true);
  });

  it('waits for the student to reveal an end-of-set drill', async () => {
    db.tables.rc_drill_sessions = [session('done', { config: { reveal: 'end_of_set' } })];
    expect((await loadRcAttempts('me'))[0]).toMatchObject({ selected_answer: null, correct: null });
    db.tables.rc_drill_sessions = [session('done', { config: { reveal: 'end_of_set', resultsRevealedAt: '2026-12-01T00:01:00Z' } })];
    expect((await loadRcAttempts('me'))[0]).toMatchObject({ selected_answer: 'B', correct: false });
  });

  it('holds an assigned timed section until its blind review is finished', async () => {
    db.tables.rc_drill_sessions = [session('done', { timed_section_sitting_id: 'sit' })];
    db.tables.timed_section_sittings_v1 = [{ id: 'sit', kind: 'rc', source_kind: 'assigned-canonical' }];
    expect((await loadRcAttempts('me'))[0]).toMatchObject({ selected_answer: null, correct: null });
    db.tables.timed_section_rc_reviews_v1 = [{ sitting_id: 'sit', completed_at: '2026-12-02T00:00:00Z' }];
    expect((await loadRcAttempts('me'))[0]).toMatchObject({ selected_answer: 'B', correct: false });
  });

  it('shows the test section once the whole test is complete', async () => {
    db.tables.practice_test_runs = [{ id: 'run', status: 'complete' }];
    expect((await loadRcAttempts('me')).find((row) => row.qid === 'rc:2')).toMatchObject({ selected_answer: 'B', correct: false });
  });

  it('throws when the sessions cannot be read', async () => {
    db.failing = 'rc_drill_sessions';
    await expect(loadRcAttempts('me')).rejects.toThrow('offline');
  });
});
