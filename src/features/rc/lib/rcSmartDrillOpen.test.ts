import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RcDrillSession } from './rcTypes';

const account = vi.hoisted(() => ({
  order: [] as string[],
  fail: new Set<string>(),
  waiting: null as Promise<void> | null,
  answers: [] as Array<{ id: string }>,
}));
const read = vi.hoisted(() => (name: string, value: (...args: unknown[]) => unknown) => async (...args: unknown[]) => {
  account.order.push(`${name}:${args.join(':')}`);
  const result = value(...args);
  await account.waiting;
  if (account.fail.has(name)) throw new Error('offline');
  return result;
});
vi.mock('@/lib/routePreload', () => ({
  preloadDrillHub: () => { account.order.push('hub code'); },
  preloadRcPlayer: () => { account.order.push('player code'); },
}));
vi.mock('./rcBank', () => ({ loadRcIndex: read('index', () => ({ preptests: [] })) }));
vi.mock('../api/rcExposure', () => ({ getRcExposureHistory: read('exposures', (user) => new Set([user])) }));
vi.mock('../api/rcProgress', () => ({
  getRcHistorySnapshot: read('history', (user) => ({ owner: user })),
  getSession: read('session', (id) => (String(id).startsWith('saved') ? { id } : null)),
  getSessionAttempts: read('attempts', () => [...account.answers]),
}));

import { countRcWrite } from './rcAccountWrites';
import {
  forgetRcSmartDrillReads, handOverNewRcSession, openingRcAttempts, openingRcExposures, openingRcHistory,
  openingRcLaunch, openingRcSession, startRcSmartDrillReads, startsRcSmartDrill, warmRcSmartDrill,
} from './rcSmartDrillOpen';

const A = 'student-a';
const B = 'student-b';
const count = (name: string) => account.order.filter((entry) => entry.startsWith(`${name}:`)).length;
const created = { id: 'new-1', userId: A } as RcDrillSession;

beforeEach(() => {
  forgetRcSmartDrillReads();
  Object.assign(account, { order: [], waiting: null, answers: [] });
  account.fail.clear();
});
afterEach(() => { vi.useRealTimers(); });

describe('RC Smart Drill reads start on the press', () => {
  it('asks the account for nothing while Home is idle', () => {
    warmRcSmartDrill();
    expect(account.order).toEqual(['hub code', 'player code', 'index:']);
  });

  it('sends every read before the first one answers', () => {
    account.waiting = new Promise(() => {});
    startRcSmartDrillReads(A, { pressed: true });
    expect(account.order).toEqual(expect.arrayContaining([`history:${A}`, `exposures:${A}`, expect.stringMatching(/^session:[0-9a-f-]{36}:student-a$/)]));
  });

  it('gives one opening those answers without asking twice, then asks again', async () => {
    startRcSmartDrillReads(A, { pressed: true });
    startRcSmartDrillReads(A);
    await openingRcHistory(A);
    await openingRcExposures(A);
    await openingRcExposures(A);
    const { id, saved } = openingRcLaunch(A);
    expect(await saved()).toBeNull();
    expect(account.order).toContain(`session:${id}:${A}`);
    for (const name of ['history', 'exposures', 'session']) expect(count(name)).toBe(1);

    await openingRcHistory(A);
    await openingRcExposures(A);
    const next = openingRcLaunch(A);
    await next.saved();
    expect(next.id).not.toBe(id);
    for (const name of ['history', 'exposures', 'session']) expect(count(name)).toBe(2);
  });

  it('a second press reads everything again', () => {
    startRcSmartDrillReads(A, { pressed: true });
    startRcSmartDrillReads(A, { pressed: true });
    for (const name of ['history', 'exposures', 'session']) expect(count(name)).toBe(2);
  });

  it('knows the Smart Drill link from every other reading link', () => {
    const is = (query: string) => startsRcSmartDrill(new URLSearchParams(query));
    expect(is('section=rc&count=1&start=1&smart=1&reveal=per_question')).toBe(true);
    expect(is('section=rc&count=1&start=1')).toBe(false);
    expect(is('section=rc&smart=1')).toBe(false);
    expect(is('start=1&smart=1')).toBe(false);
  });
});

describe('an early read never stands in for another account or newer work', () => {
  it('never gives one account the reads of another', async () => {
    startRcSmartDrillReads(A, { pressed: true });
    const early = account.order.find((entry) => entry.startsWith('session:'));
    expect(await openingRcHistory(B)).toEqual({ owner: B });
    expect(await openingRcExposures(B)).toEqual(new Set([B]));
    const { id, saved } = openingRcLaunch(B);
    await saved();
    expect(early).not.toContain(id);
    expect(account.order).toContain(`session:${id}:${B}`);
  });

  it('starts over when the next account opens a drill', async () => {
    startRcSmartDrillReads(A, { pressed: true });
    startRcSmartDrillReads(B);
    expect(await openingRcHistory(B)).toEqual({ owner: B });
    expect(count('history')).toBe(2);
  });

  it('reads again after a failure, and says so if that fails too', async () => {
    for (const name of ['history', 'exposures', 'session']) account.fail.add(name);
    startRcSmartDrillReads(A, { pressed: true });
    await new Promise((resolve) => setTimeout(resolve));
    account.fail.clear();
    expect(await openingRcHistory(A)).toEqual({ owner: A });
    expect(await openingRcExposures(A)).toEqual(new Set([A]));
    expect(await openingRcLaunch(A).saved()).toBeNull();
    for (const name of ['history', 'exposures', 'session']) expect(count(name)).toBe(2);

    account.fail.add('history');
    startRcSmartDrillReads(A, { pressed: true });
    await expect(openingRcHistory(A)).rejects.toThrow('offline');
  });

  it('reads again once the early answer is no longer recent', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    startRcSmartDrillReads(A, { pressed: true });
    vi.setSystemTime(Date.now() + 15_001);
    await openingRcHistory(A);
    expect(count('history')).toBe(2);
  });

  it('reads again when a save lands, or is still on its way, during the early read', async () => {
    startRcSmartDrillReads(A, { pressed: true });
    await countRcWrite(async () => undefined);
    await openingRcHistory(A);
    expect(count('history')).toBe(2);

    startRcSmartDrillReads(A, { pressed: true });
    let land = () => {};
    const saving = countRcWrite(() => new Promise<void>((resolve) => { land = resolve; }));
    await openingRcHistory(A);
    expect(count('history')).toBe(4);
    land();
    await saving;
  });

  it('counts a save whose reply was lost, because the row may still be there', async () => {
    startRcSmartDrillReads(A, { pressed: true });
    await countRcWrite(async () => { throw new Error('offline'); }).catch(() => undefined);
    await openingRcHistory(A);
    expect(count('history')).toBe(2);
  });
});

describe('the player opens a drill', () => {
  it('uses the row the account just sent back, once', async () => {
    handOverNewRcSession(created);
    expect(await openingRcSession('new-1', A)).toBe(created);
    expect(await openingRcAttempts('new-1', A)).toEqual([]);
    expect(account.order).toEqual([]);

    await openingRcSession('new-1', A);
    await openingRcAttempts('new-1', A);
    expect(count('session')).toBe(1);
    expect(count('attempts')).toBe(1);
  });

  it('reads the account when the drill or the student is a different one', async () => {
    handOverNewRcSession(created);
    expect(await openingRcSession('saved-2', A)).toEqual({ id: 'saved-2' });
    expect(await openingRcSession('new-1', B)).toBeNull();
    expect(count('session')).toBe(2);
  });

  it('fetches no answers for a saved drill until the player asks for them', async () => {
    await openingRcSession('saved-1', A);
    expect(account.order).toEqual(['session:saved-1']);
    account.answers.push({ id: 'answer-1' });
    expect(await openingRcAttempts('saved-1', A)).toEqual([{ id: 'answer-1' }]);
  });

  it('reads the new drill back if any save has landed since', async () => {
    handOverNewRcSession(created);
    await countRcWrite(async () => { account.answers.push({ id: 'answer-1' }); });
    await openingRcSession('new-1', A);
    expect(await openingRcAttempts('new-1', A)).toEqual([{ id: 'answer-1' }]);
    expect(count('session')).toBe(1);
  });
});
