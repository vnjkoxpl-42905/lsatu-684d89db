import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, failing: '' }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (table: string) => {
  const tests: Array<(row: Row) => boolean> = [];
  const chain = {
    select: () => chain,
    in: (col: string, values: unknown[]) => { tests.push((row) => values.includes(row[col])); return chain; },
    then: (done: (value: unknown) => unknown) => Promise.resolve(db.failing === table
      ? { data: null, error: new Error('offline') }
      : { data: (db.tables[table] ?? []).filter((row) => tests.every((test) => test(row))), error: null }).then(done),
  };
  return chain;
} } }));

import { pendingRcReviews } from './rcPendingReviews';

describe('pendingRcReviews', () => {
  beforeEach(() => {
    db.failing = '';
    db.tables = {
      timed_section_sittings_v1: [
        { id: 'assigned', kind: 'rc', source_kind: 'assigned-canonical' },
        { id: 'manual', kind: 'rc', source_kind: 'manual' },
      ],
      timed_section_rc_reviews_v1: [], self_chosen_rc_reviews_v1: [],
    };
  });

  it('holds an assigned section from the moment it ends until its review is finished', async () => {
    expect(await pendingRcReviews(['assigned', 'manual'])).toEqual(new Set(['assigned']));
    db.tables.timed_section_rc_reviews_v1 = [{ sitting_id: 'assigned', completed_at: null }];
    expect(await pendingRcReviews(['assigned'])).toEqual(new Set(['assigned']));
    db.tables.timed_section_rc_reviews_v1 = [{ sitting_id: 'assigned', completed_at: '2026-12-01T00:00:00Z' }];
    expect(await pendingRcReviews(['assigned'])).toEqual(new Set());
  });

  it('still holds a self-chosen section while its review is open', async () => {
    db.tables.self_chosen_rc_reviews_v1 = [{ sitting_id: 'manual', state: 'draft' }];
    expect(await pendingRcReviews(['manual'])).toEqual(new Set(['manual']));
  });

  it.each(['timed_section_sittings_v1', 'timed_section_rc_reviews_v1', 'self_chosen_rc_reviews_v1'])('throws when %s cannot be read', async (table) => {
    db.failing = table;
    await expect(pendingRcReviews(['assigned'])).rejects.toThrow('could not be loaded');
  });
});
