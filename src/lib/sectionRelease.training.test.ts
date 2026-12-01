import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Every section reader goes through readReleasedSectionRows. Training Sittings
 * are practice, so the metadata query leaves them out unless the reader opts
 * in, and only the section list does.
 */
const calls: Array<[string, unknown[]]> = [];
const builder: Record<string, (...args: unknown[]) => unknown> = {};
for (const name of ['select', 'eq', 'is', 'or', 'order', 'in']) {
  builder[name] = (...args: unknown[]) => { calls.push([name, args]); return builder; };
}
builder.range = async () => ({ data: [], error: null });
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => builder } }));

import { readReleasedSectionRows } from './sectionRelease';

beforeEach(() => { calls.length = 0; });

describe('readReleasedSectionRows and Training Sittings', () => {
  it('leaves training rows out by default, keeping rows with no mode', async () => {
    await readReleasedSectionRows({ column: 'user_id', value: 'u', order: 'id' }, 'id');
    expect(calls).toContainEqual(['or', ['mode.is.null,mode.neq.training']]);
  });

  it('keeps them when the reader opts in', async () => {
    await readReleasedSectionRows({ column: 'user_id', value: 'u', order: 'id', includeTraining: true }, 'id');
    expect(calls.some(([name]) => name === 'or')).toBe(false);
  });
});
