import { beforeEach, expect, it, vi } from 'vitest';
import type { RcAttempt } from '../lib/rcTypes';

const ID = '22222222-2222-4222-8222-222222222222';
const tables = vi.hoisted(() => [] as string[]);
vi.mock('./rcSupabase.types', async (original) => ({
  ...await original<typeof import('./rcSupabase.types')>(),
  rcDb: {
    auth: { getUser: async () => ({ data: { user: { id: 'student-a' } }, error: null }) },
    from: (table: string) => { tables.push(table); throw new Error('reached the account'); },
  },
}));

import { createRcLearningEvent, getRcLearningEvents, recordRcLearningEvent } from '../lib/rcLearning';
import { forgetUnsavedRcDrills, saveRcDrillBehind } from '../lib/rcUnsavedDrills';
import {
  abandonSession, completeSession, deleteSession, getSession, recordAttempt, revealSessionResults, saveSessionClock,
  setAttemptFlag, setSessionExcluded,
} from './rcProgress';

beforeEach(() => { tables.length = 0; forgetUnsavedRcDrills(); });
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

/* Every way the app reads or writes a drill that could be on screen before its row exists. */
const needsTheDrill: [string, () => Promise<unknown>][] = [
  ['reading the drill', () => getSession(ID)],
  ['saving the clock and draft answers', () => saveSessionClock(ID, 5, 0, { actorId: 'student-a', answers: [] })],
  ['saving an answer', () => recordAttempt({ sessionId: ID } as RcAttempt)],
  ['flagging a question', () => setAttemptFlag(ID, 7, true, 'student-a')],
  ['finishing', () => completeSession(ID)],
  ['discarding', () => abandonSession(ID)],
  ['leaving it out of analytics', () => setSessionExcluded(ID, true)],
  ['revealing results', () => revealSessionResults(ID, 'student-a')],
  ['deleting', () => deleteSession(ID)],
  ['reading its notes', () => getRcLearningEvents('student-a', ID)],
  ['saving a note', () => recordRcLearningEvent(createRcLearningEvent('student-a', ID, 1, 7, 'confidence', 'high'))],
];

it.each(needsTheDrill)('%s waits until the drill is saved', async (_name, act) => {
  let land = () => {};
  saveRcDrillBehind(ID, () => new Promise<void>((resolve) => { land = resolve; }));
  const acting = act().catch((error: Error) => error.message);
  await settle();
  expect(tables).toEqual([]);
  land();
  expect(await acting).toBe('reached the account');
});

it.each(needsTheDrill)('%s fails, and writes nothing, when the drill cannot be saved', async (_name, act) => {
  const save = vi.fn(async () => { throw new Error('offline'); });
  saveRcDrillBehind(ID, save);
  await settle();
  await expect(act()).rejects.toThrow('offline');
  expect(tables).toEqual([]);
  // Asking again is what sends it again.
  expect(save).toHaveBeenCalledTimes(2);
});

it('never holds up another drill, or the save itself', async () => {
  saveRcDrillBehind(ID, () => new Promise<void>(() => {}));
  await expect(completeSession('another')).rejects.toThrow('reached the account');
  await expect(getSession(ID, 'student-a', { beforeSaved: true })).rejects.toThrow('reached the account');
});

it('sends one save however many things are waiting on it', async () => {
  let land = () => {};
  const save = vi.fn(() => new Promise<void>((resolve) => { land = resolve; }));
  saveRcDrillBehind(ID, save);
  const waiting = needsTheDrill.map(([, act]) => act().catch(() => undefined));
  await settle();
  land();
  await Promise.all(waiting);
  expect(save).toHaveBeenCalledTimes(1);
});
