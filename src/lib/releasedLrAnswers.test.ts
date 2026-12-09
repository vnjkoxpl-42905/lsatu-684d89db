import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, failing: '' }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const tests: Array<(row: Row) => boolean> = [];
      let bounds: [number, number] = [0, 999];
      const chain: Record<string, unknown> = {};
      Object.assign(chain, {
        select: () => chain, or: () => chain, order: () => chain, contains: () => chain,
        not: (col: string, op: string, value: unknown) => { if (op === 'is' && value === null) tests.push((row) => row[col] != null); return chain; },
        neq: (col: string, value: unknown) => { tests.push((row) => row[col] !== value); return chain; },
        eq: (col: string, value: unknown) => { tests.push((row) => row[col] === value); return chain; },
        in: (col: string, values: unknown[]) => { tests.push((row) => values.includes(row[col])); return chain; },
        range: (from: number, to: number) => { bounds = [from, to]; return chain; },
        then: (done: (value: unknown) => unknown) => Promise.resolve(db.failing === table
          ? { data: null, error: new Error(`${table} offline`) }
          : { data: (db.tables[table] ?? []).filter((row) => tests.every((test) => test(row))).slice(bounds[0], bounds[1] + 1), error: null }).then(done),
      });
      return chain;
    },
  },
}));

import { loadReleasedLrAnswers } from './releasedLrAnswers';
import { loadStudentPractice } from './studentAnalytics';

const ME = 'student-1';
const attempt = (qid: string, pt: number, section: number, extra: Row = {}): Row => ({
  id: `a-${qid}-${Math.random()}`, class_id: ME, qid, pt, section, qnum: 1, qtype: 'Flaw', level: 3, mode: 'full-section',
  selected_answer: 'A', correct: false, time_ms: 1000, timestamp_iso: '2026-09-30T10:00:00Z', br_answer: null, br_outcome: null, timed_pt_run_id: null, ...extra,
});
const history = (id: string, pt: number, section: number, qids: string[] | null, extra: Row = {}): Row => ({
  id, class_id: ME, pt, section, completed_at: '2026-09-30T10:00:00Z', practice_test_run_id: null, release_requires_br: false,
  questions_json: qids?.map((qid, index) => ({ qid, qnum: index + 1, qtype: 'Flaw', difficulty: 4, initialAnswer: 'B', initialCorrect: true, timeMs: 5000 })) ?? null, ...extra,
});
const qids = async () => (await loadReleasedLrAnswers(ME)).map((answer) => answer.qid).sort();

describe('loadReleasedLrAnswers', () => {
  beforeEach(() => { db.failing = ''; db.tables = { attempts: [], section_history: [], practice_test_runs: [], section_review_records: [] }; });

  it('hides a section waiting for blind review, and shows it once the review is done', async () => {
    db.tables.attempts = [attempt('sealed-q', 150, 1)];
    db.tables.section_history = [history('h1', 150, 1, ['sealed-q'], { release_requires_br: true })];
    expect(await qids()).toEqual([]);
    db.tables.section_review_records = [{ history_id: 'h1', br_completed_at: '2026-09-30T11:00:00Z' }];
    expect(await qids()).toEqual(['sealed-q']);
  });

  it('hides a finished section of an unfinished practice test, and shows it once the test is finished', async () => {
    db.tables.attempts = [attempt('leg-q', 155, 1)];
    db.tables.section_history = [history('h1', 155, 1, ['leg-q'], { practice_test_run_id: 'run' })];
    db.tables.practice_test_runs = [{ id: 'run', user_id: ME, pt: 155, status: 'in-progress', legs: [] }];
    expect(await qids()).toEqual([]);
    db.tables.practice_test_runs[0].status = 'complete';
    expect(await qids()).toEqual(['leg-q']);
  });

  it('keeps an older released sitting when the same section is sat again and sealed', async () => {
    db.tables.attempts = [attempt('q', 150, 1, { timestamp_iso: '2026-08-01T10:00:00Z' }), attempt('q', 150, 1)];
    db.tables.section_history = [
      history('old', 150, 1, ['q'], { completed_at: '2026-08-01T10:00:00Z' }),
      history('new', 150, 1, ['q'], { release_requires_br: true }),
    ];
    const rows = await loadReleasedLrAnswers(ME);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ qid: 'q', selected_answer: 'B', correct: true, timestamp_iso: '2026-08-01T10:00:00Z' });
  });

  it('keeps older section answers that have no saved detail or no saved section record', async () => {
    db.tables.attempts = [attempt('no-detail', 101, 1), attempt('no-record', 102, 2)];
    db.tables.section_history = [history('h1', 101, 1, null)];
    expect(await qids()).toEqual(['no-detail', 'no-record']);
  });

  it('hides answers with no section record only for the time an unfinished test section was being sat', async () => {
    db.tables.practice_test_runs = [{ id: 'run', user_id: ME, pt: 101, status: 'in-progress', legs: [
      { kind: 'lr', section: '2', startedAt: '2026-09-30T06:53:00Z', completedAt: '2026-09-30T06:56:00Z' },
      { kind: 'lr', section: 3, startedAt: null, completedAt: null },
    ] }];
    db.tables.attempts = [
      attempt('during', 101, 2, { timestamp_iso: '2026-09-30T06:55:00Z' }),
      attempt('months-before', 101, 2, { timestamp_iso: '2026-07-01T06:55:00Z' }),
      attempt('section-not-started', 101, 3, { timestamp_iso: '2026-09-30T06:55:00Z' }),
    ];
    expect(await qids()).toEqual(['months-before', 'section-not-started']);
  });

  it('counts each released section answer once, leaves blanks out, and keeps every drill answer', async () => {
    db.tables.attempts = [attempt('q1', 150, 1), attempt('drilled', 150, 1, { mode: 'adaptive' })];
    const row = history('h1', 150, 1, ['q1', 'blank']);
    (row.questions_json as Row[])[1].initialAnswer = '—';
    db.tables.section_history = [row];
    expect(await qids()).toEqual(['drilled', 'q1']);
  });

  it.each(['attempts', 'practice_test_runs', 'section_history'])('throws, and shows nothing, when %s cannot be read', async (table) => {
    db.tables.attempts = [attempt('q', 150, 1)];
    db.failing = table;
    await expect(loadReleasedLrAnswers(ME)).rejects.toThrow('offline');
  });

  it('hides an assigned section when its review status cannot be read', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    db.tables.attempts = [attempt('q', 150, 1)];
    db.tables.section_history = [history('h1', 150, 1, ['q'], { release_requires_br: true })];
    db.failing = 'section_review_records';
    expect(await qids()).toEqual([]);
    quiet.mockRestore();
  });

  it('is what the Analytics page reads, so a sealed section reaches none of its numbers', async () => {
    db.tables.attempts = [attempt('sealed-q', 150, 1), attempt('drilled', 151, 1, { mode: 'adaptive' })];
    db.tables.section_history = [history('h1', 150, 1, ['sealed-q'], { release_requires_br: true })];
    expect((await loadStudentPractice(ME)).attempts.map((row) => row.qid)).toEqual(['drilled']);
  });
});
