import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ rows: [] as unknown[], error: null as Error | null, filters: [] as unknown[][], columns: '' }));

vi.mock('@/integrations/supabase/client', () => {
  const builder: Record<string, unknown> = {
    select: (columns: string) => { state.columns = columns; return builder; },
    order: () => builder,
    then: (resolve: (value: unknown) => void) => resolve({ data: state.error ? null : state.rows, error: state.error }),
  };
  for (const op of ['eq', 'in', 'is', 'not']) builder[op] = (...args: unknown[]) => { state.filters.push([op, ...args]); return builder; };
  return { supabase: { from: () => builder } };
});

import { findAssignedSectionHistoryId } from './sectionHistory';

const section = { pt: 135, section: 2 };
const assignment = { id: 'hw', completed_at: '2026-12-29T21:55:31Z' };
const find = () => findAssignedSectionHistoryId('student', assignment, section);

describe('findAssignedSectionHistoryId', () => {
  beforeEach(() => { state.rows = []; state.error = null; state.filters = []; });

  it('finds the linked result and reads no score', async () => {
    state.rows = [
      { id: 'other', assignment_id: 'hw-2', completed_at: '2026-12-29T21:55:31Z' },
      { id: 'mine', assignment_id: 'hw', completed_at: '2026-12-01T00:00:00Z' },
    ];
    expect(await find()).toBe('mine');
    expect(state.columns).toBe('id,assignment_id,completed_at');
    expect(state.filters).toContainEqual(['eq', 'user_id', 'student']);
    expect(state.filters).toContainEqual(['is', 'practice_test_run_id', null]);
  });

  it('matches an older result by finish time, and never one from another assignment or day', async () => {
    state.rows = [
      { id: 'taken', assignment_id: 'hw-2', completed_at: '2026-12-29T21:55:30Z' },
      { id: 'old', assignment_id: null, completed_at: '2026-12-29T21:55:20Z' },
    ];
    expect(await find()).toBe('old');
    state.rows = [{ id: 'later', assignment_id: null, completed_at: '2026-12-30T21:55:20Z' }];
    expect(await find()).toBeNull();
  });

  it('matches the first result saved after blind review, and none from before or a later sitting', async () => {
    state.rows = [
      { id: 'second-save', assignment_id: null, completed_at: '2026-12-29T22:25:00Z' },
      { id: 'first-save', assignment_id: null, completed_at: '2026-12-29T22:22:00Z' },
      { id: 'before', assignment_id: null, completed_at: '2026-12-29T21:35:00Z' },
    ];
    expect(await find()).toBe('first-save');
    state.rows = [
      { id: 'before', assignment_id: null, completed_at: '2026-12-29T21:35:00Z' },
      { id: 'later', assignment_id: null, completed_at: '2026-12-30T01:10:00Z' },
    ];
    expect(await find()).toBeNull();
  });

  it('throws on a failed read', async () => {
    state.error = new Error('offline');
    await expect(find()).rejects.toThrow('offline');
  });
});
