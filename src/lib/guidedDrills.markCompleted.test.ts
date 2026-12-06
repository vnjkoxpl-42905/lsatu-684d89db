import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ log: [] as Array<{ table: string; op: string; args: unknown[] }>, cardError: null as null | { message: string } }));
vi.mock('@/integrations/supabase/client', () => {
  const chain = (table: string) => {
    const self: Record<string, unknown> = {};
    for (const op of ['update', 'eq', 'not']) {
      self[op] = (...args: unknown[]) => { calls.log.push({ table, op, args }); return self; };
    }
    self.then = (resolve: (v: unknown) => unknown) => resolve({ error: table === 'classroom_items' ? calls.cardError : null });
    return self;
  };
  return { supabase: { from: (table: string) => chain(table) } };
});
vi.mock('@/lib/questionLoader', () => ({ questionBank: {} }));
vi.mock('@/lib/todoActions', () => ({ completeLinkedTodo: vi.fn(async () => {}) }));

import { markCompleted } from './guidedDrills';

beforeEach(() => { calls.log = []; calls.cardError = null; });

describe('markCompleted', () => {
  it('closes the drill and its Classroom card, leaving unassigned cards alone', async () => {
    await markCompleted('ga-1');
    const card = calls.log.filter((c) => c.table === 'classroom_items');
    expect(card.find((c) => c.op === 'update')?.args[0]).toMatchObject({ status: 'completed' });
    expect(card.filter((c) => c.op === 'eq').map((c) => c.args)).toEqual([
      ['source_table', 'guided_drill_assignments'], ['source_id', 'ga-1'],
    ]);
    expect(card.find((c) => c.op === 'not')?.args).toEqual(['status', 'in', '(completed,archived)']);
  });

  it('keeps the drill completed when the card update fails', async () => {
    calls.cardError = { message: 'denied' };
    await expect(markCompleted('ga-1')).resolves.toBeUndefined();
    expect(calls.log.find((c) => c.table === 'guided_drill_assignments' && c.op === 'update')?.args[0]).toMatchObject({ status: 'completed' });
  });
});
