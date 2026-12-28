import { expect, it, vi } from 'vitest';
import type { RcAttempt, RcDrillConfig } from '../lib/rcTypes';

/* Signed out, so every save stops at its first check and nothing is written. */
vi.mock('./rcSupabase.types', async (original) => ({
  ...await original<typeof import('./rcSupabase.types')>(),
  rcDb: {
    auth: { getUser: async () => ({ data: { user: null }, error: null }) },
    from: () => ({
      delete: () => ({ eq: async () => ({ error: { message: 'signed out' } }) }),
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    }),
  },
}));

import { rcAccountWrites } from '../lib/rcAccountWrites';
import { createRcExposureRequest, recordRcPassageExposure } from './rcExposure';
import {
  abandonSession, completeSession, createSession, deleteSession, recordAttempt, revealSessionResults,
  setSessionExcluded,
} from './rcProgress';

const config: RcDrillConfig = { reveal: 'per_question', timing: { mode: 'unlimited' }, source: 'adaptive' };
it.each<[string, () => Promise<unknown>]>([
  ['starting a drill', () => createSession(config, [1])],
  ['finishing a drill', () => completeSession('s')],
  ['discarding a drill', () => abandonSession('s')],
  ['leaving a drill out of analytics', () => setSessionExcluded('s', true)],
  ['revealing results', () => revealSessionResults('s', 'a')],
  ['deleting a drill', () => deleteSession('s')],
  ['saving an answer', () => recordAttempt({ sessionId: 's' } as RcAttempt)],
  ['recording a passage as seen', () => recordRcPassageExposure(createRcExposureRequest('a', 1, 'player'))],
])('%s marks earlier reads out of date', async (_name, save) => {
  const before = rcAccountWrites().landed;
  const saving = save();
  expect(rcAccountWrites()).toEqual({ inFlight: 1, landed: before });
  await expect(saving).rejects.toThrow();
  expect(rcAccountWrites()).toEqual({ inFlight: 0, landed: before + 1 });
});
