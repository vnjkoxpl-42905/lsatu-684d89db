import { describe, expect, it } from 'vitest';
import type { AssignedTodoRow } from '@/hooks/useAssignedTodoFeed';
import { groupAssignedCourses } from './assignedCourses';

const row = (key: string, changes: Partial<AssignedTodoRow> = {}) => ({
  key, refId: key, kind: 'bootcamp', sourceTable: 'bootcamps', title: key, subtitle: '', status: 'assigned',
  createdAt: '2026-11-01T00:00:00Z', dueAt: null, route: '/bootcamp/intro-to-lr', ...changes,
}) as AssignedTodoRow;
const shown = (rows: AssignedTodoRow[]) => groupAssignedCourses(rows).map(({ id, row: { key } }) => [id, key]);

describe('one card per course', () => {
  it('leaves out work that is not a course', () => {
    expect(groupAssignedCourses([row('drill', { kind: 'guided' })])).toEqual([]);
  });
  it('opens the assignment still to finish when the course was assigned twice', () => {
    const done = row('first', { status: 'completed', createdAt: '2026-12-01T00:00:00Z' });
    expect(shown([done, row('again')])).toEqual([['intro-to-lr', 'again']]);
    expect(shown([row('new', { createdAt: '2026-12-02T00:00:00Z' }), row('started', { status: 'in_progress' })])).toEqual([['intro-to-lr', 'started']]);
  });
  it('shows a course finished every time it was assigned once, as finished', () => {
    const older = row('older', { status: 'completed' });
    const newer = row('newer', { status: 'completed', createdAt: '2026-12-01T00:00:00Z' });
    expect(shown([older, newer])).toEqual([['intro-to-lr', 'newer']]);
  });
  it('puts started work first, then new work, then finished work', () => {
    expect(shown([
      row('done', { route: '/topics/abstract', status: 'completed' }),
      row('new', { route: '/bootcamp/causation-station' }),
      row('opened', { route: '/bootcamp/principle-flaw', openedAt: '2026-11-02T00:00:00Z' }),
    ]).map(([id]) => id)).toEqual(['principle-flaw', 'causation-station', 'abstraction']);
  });
  it('matches a course by its address, whatever follows it', () => {
    expect(shown([row('stage', { route: '/bootcamp/conditionals/learn/one?assignment=x#top' })])).toEqual([['conditionals', 'stage']]);
  });
  it('still shows an assigned course that has left the catalogue', () => {
    expect(shown([row('retired', { route: '/bootcamp/retired' })])).toEqual([['retired', 'retired']]);
  });
});
