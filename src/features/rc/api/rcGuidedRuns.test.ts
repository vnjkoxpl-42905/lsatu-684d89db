import { beforeEach, describe, expect, it, vi } from 'vitest';
import { rcGuidedConfig, rcGuidedDrill, rcGuidedPassageIds } from '@/lib/rcGuidedDrills';
import type { RcDrillSession } from '../lib/rcTypes';

const db = vi.hoisted(() => ({
  rows: {} as Record<string, { data: unknown; error?: unknown }>, filters: [] as [string, string, unknown][],
  list: vi.fn(), create: vi.fn(), get: vi.fn(), markCompleted: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (table: string) => {
  const q = {
    select: () => q,
    eq: (key: string, value: unknown) => { db.filters.push([table, key, value]); return q; },
    maybeSingle: async () => ({ error: null, ...db.rows[table] }),
  };
  return q;
} } }));
vi.mock('@/lib/guidedDrills', () => ({ markCompleted: db.markCompleted }));
vi.mock('./rcProgress', () => ({ listSessions: db.list, createSession: db.create, getSession: db.get }));
import { completeRcGuidedAssignment, listRcGuidedRuns, openRcGuidedRun, ownsAssignedRcGuidedRun } from './rcGuidedRuns';

const drill = rcGuidedDrill('w1-04-framework-sampler')!;
const run = (over: Partial<RcDrillSession> = {}, assignmentId: string | null = 'ga-1'): RcDrillSession => ({
  id: 'run-1', userId: 'student', status: 'in_progress', excludedFromAnalytics: false, startedAt: '2027-01-02', completedAt: null,
  passageIds: rcGuidedPassageIds(drill), config: rcGuidedConfig(drill, assignmentId), ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.filters = [];
  db.rows = {
    guided_drill_assignments: { data: { id: 'ga-1', status: 'started', guided_drill: { slug: drill.slug } } },
    rc_drill_sessions: { data: { passage_ids: rcGuidedPassageIds(drill), config: rcGuidedConfig(drill, 'ga-1') } },
  };
  db.list.mockResolvedValue([]);
});

describe('runs of an RC guided drill', () => {
  it('lists only this account, this assignment and work that was not discarded', async () => {
    db.list.mockResolvedValue([
      run({ id: 'mine' }), run({ id: 'theirs', userId: 'other' }), run({ id: 'discarded', status: 'abandoned' }),
      run({ id: 'other-assignment' }, 'ga-2'), run({ id: 'no-assignment' }, null),
      run({ id: 'ordinary', config: { reveal: 'per_passage', timing: { mode: 'unlimited' }, source: 'manual' } }),
    ]);
    expect((await listRcGuidedRuns('student', drill, 'ga-1')).map((r) => r.id)).toEqual(['mine']);
    expect((await listRcGuidedRuns('student', drill, null)).map((r) => r.id)).toEqual(['no-assignment']);
  });

  it('resumes the unfinished run and creates nothing', async () => {
    db.list.mockResolvedValue([run({ id: 'done', status: 'completed' }), run({ id: 'open' })]);
    expect((await openRcGuidedRun('student', drill, 'ga-1', 'new-id')).id).toBe('open');
    expect(db.create).not.toHaveBeenCalled();
  });

  it('creates the exact set, and finds the same run when the reply was lost', async () => {
    db.create.mockRejectedValue(new Error('offline'));
    db.get.mockResolvedValueOnce(null);
    await expect(openRcGuidedRun('student', drill, 'ga-1', 'new-id')).rejects.toThrow('offline');
    db.get.mockResolvedValue(run({ id: 'new-id' }));
    expect((await openRcGuidedRun('student', drill, 'ga-1', 'new-id')).id).toBe('new-id');
    expect(db.create).toHaveBeenLastCalledWith(rcGuidedConfig(drill, 'ga-1'), [861, 453, 549, 534], { id: 'new-id', actorId: 'student' });
  });

  it('does not create a run when the saved ones cannot be read', async () => {
    db.list.mockRejectedValue(new Error('offline'));
    await expect(openRcGuidedRun('student', drill, 'ga-1', 'new-id')).rejects.toThrow('offline');
    expect(db.create).not.toHaveBeenCalled();
  });
});

describe('completing the assignment', () => {
  const finished = run({ status: 'completed' });
  it('marks it complete once the run is finished', async () => {
    await completeRcGuidedAssignment('student', finished);
    expect(db.markCompleted).toHaveBeenCalledWith('ga-1');
    expect(db.filters).toContainEqual(['guided_drill_assignments', 'student_id', 'student']);
  });
  it('keeps the first finish date when it is already complete', async () => {
    db.rows.guided_drill_assignments = { data: { status: 'completed' } };
    await completeRcGuidedAssignment('student', finished);
    expect(db.markCompleted).not.toHaveBeenCalled();
  });
  it.each([
    ['an unfinished run', run()],
    ['another account', { ...finished, userId: 'other' }],
    ['a run opened without an assignment', run({ status: 'completed' }, null)],
  ])('does nothing for %s', async (_name, saved) => {
    await completeRcGuidedAssignment('student', saved);
    expect(db.markCompleted).not.toHaveBeenCalled();
  });
  it('reports a failed read so the page can offer another try', async () => {
    db.rows.guided_drill_assignments = { data: null, error: new Error('offline') };
    await expect(completeRcGuidedAssignment('student', finished)).rejects.toThrow('offline');
  });
});

describe('what an assignment alone opens', () => {
  const session = (over: object) => { db.rows.rc_drill_sessions = { data: { passage_ids: rcGuidedPassageIds(drill), config: rcGuidedConfig(drill, 'ga-1'), ...over } }; };
  it('opens the student own run of the assigned drill', async () => {
    expect(await ownsAssignedRcGuidedRun('student', 'run-1')).toBe(true);
    expect(db.filters).toEqual([
      ['rc_drill_sessions', 'id', 'run-1'], ['rc_drill_sessions', 'user_id', 'student'],
      ['guided_drill_assignments', 'id', 'ga-1'], ['guided_drill_assignments', 'student_id', 'student'],
    ]);
  });
  it.each([
    ['another account or a missing run', () => { db.rows.rc_drill_sessions = { data: null }; }],
    ['an ordinary RC drill', () => session({ config: { reveal: 'per_passage', timing: { mode: 'unlimited' }, source: 'manual' } })],
    ['extra passages', () => session({ passage_ids: [...rcGuidedPassageIds(drill), 999] })],
    ['whole passages instead of the chosen questions', () => session({ config: { ...rcGuidedConfig(drill, 'ga-1'), questionIds: undefined } })],
    ['a run with no assignment', () => session({ config: rcGuidedConfig(drill) })],
    ['an assignment that is gone', () => { db.rows.guided_drill_assignments = { data: null }; }],
    ['an assignment of a different drill', () => { db.rows.guided_drill_assignments = { data: { id: 'ga-1', guided_drill: { slug: 'w1-01' } } }; }],
    ['a drill row the student cannot read', () => { db.rows.guided_drill_assignments = { data: { id: 'ga-1', guided_drill: null } }; }],
  ])('stays locked for %s', async (_name, arrange) => {
    arrange();
    expect(await ownsAssignedRcGuidedRun('student', 'run-1')).toBe(false);
  });
});
