import { beforeEach, describe, expect, it, vi } from 'vitest';

const tables = vi.hoisted(() => ({ rows: {} as Record<string, Array<Record<string, unknown>>>, errors: {} as Record<string, Error> }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      let rows = [...(tables.rows[table] ?? [])];
      const builder: Record<string, unknown> = {
        select: () => builder, order: () => builder, range: () => builder, contains: () => builder, not: () => builder,
        eq: (col: string, val: unknown) => { rows = rows.filter((row) => row[col] === val); return builder; },
        in: (col: string, vals: unknown[]) => { rows = rows.filter((row) => vals.includes(row[col])); return builder; },
        then: (resolve: (value: unknown) => void) => resolve(tables.errors[table] ? { data: null, error: tables.errors[table] } : { data: rows, error: null }),
      };
      return builder;
    },
  },
}));

import { getWAJEntries } from './wajService';

const flagged = (letter: string, result: 0 | 1, at = '2026-12-29T21:00:00.000Z') =>
  ({ attempt_at_iso: at, chosen_answer: letter, correct_answer: 'C', result, time_ms: 0, confidence_1_5: null });
const final = (letter: string) =>
  ({ attempt_at_iso: '2026-12-29T21:55:31.000Z', chosen_answer: letter, correct_answer: 'C', result: 0, time_ms: 40000, confidence_1_5: null, sitting_id: 'sit' });
const entry = (qid: string, history: unknown[], status = 'wrong') =>
  ({ id: qid, qid, class_id: 'student', pt: 135, section: 2, last_status: status, revisit_count: 0, first_wrong_at_iso: '2026-12-29T21:00:00.000Z', history_json: history });
const misses = async () => (await getWAJEntries('student', { last_status: 'wrong' })).map((row) => row.qid);

describe('an answer saved by flagging partway through a section', () => {
  beforeEach(() => {
    tables.errors = {};
    tables.rows = {
      section_history: [{ id: 'hist', class_id: 'student', user_id: 'student', client_sitting_id: 'sit', pt: 135, section: 2, release_requires_br: true }],
      standalone_section_sittings: [{ id: 'sit', user_id: 'student', created_at: '2026-12-29T20:40:49Z', closed_at: '2026-12-29T21:55:31Z' }],
      section_review_records: [],
      practice_test_runs: [],
    };
  });

  it('is never listed as a miss before blind review', async () => {
    tables.rows.wrong_answer_journal = [
      entry('changed-to-right', [flagged('D', 0)]),
      entry('missed', [flagged('D', 0), final('D')]),
    ];
    expect(await misses()).toEqual([]);
    // Still reachable as a flagged question, with no result attached.
    expect(await getWAJEntries('student')).toMatchObject([{ qid: 'changed-to-right', last_status: 'right', history_json: [] }]);
  });

  it('counts only the final answer once blind review is done', async () => {
    tables.rows.section_review_records = [{ history_id: 'hist' }];
    tables.rows.wrong_answer_journal = [
      entry('changed-to-right', [flagged('D', 0)]),
      entry('missed', [flagged('C', 1), final('D')]),
    ];
    expect(await misses()).toEqual(['missed']);
    expect((await getWAJEntries('student', { last_status: 'wrong' }))[0].history_json).toHaveLength(1);
  });

  it('leaves misses from any other time, section or timed answer alone', async () => {
    tables.rows.wrong_answer_journal = [
      entry('another-day', [flagged('D', 0, '2026-12-20T10:00:00.000Z')]),
      { ...entry('another-section', [flagged('D', 0)]), section: 3 },
      entry('timed', [{ ...flagged('D', 0), time_ms: 900 }]),
    ];
    expect(await misses()).toEqual(['another-day', 'another-section', 'timed']);
  });

  it('fails loudly when the sittings cannot be read, rather than showing the answers', async () => {
    tables.rows.wrong_answer_journal = [entry('missed', [flagged('D', 0)])];
    tables.errors.standalone_section_sittings = new Error('offline');
    await expect(getWAJEntries('student')).rejects.toThrow('offline');
  });
});
