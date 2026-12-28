import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PendingLaunch } from './rcPendingLaunch';

const ID = '11111111-1111-4111-8111-111111111111';
const account = vi.hoisted(() => ({
  order: [] as string[],
  fail: new Set<string>(),
  waiting: null as Promise<void> | null,
  rows: new Map<string, unknown>(),
  loaded: [] as number[][],
  noQuestions: false,
}));
const read = vi.hoisted(() => (name: string, value: (...args: unknown[]) => unknown) => async (...args: unknown[]) => {
  account.order.push(`${name}:${args.filter((arg) => typeof arg === 'string').join(':')}`);
  await account.waiting;
  if (account.fail.has(name)) throw new Error('offline');
  return value(...args);
});
vi.mock('@/lib/routePreload', () => ({
  preloadDrillHub: () => { account.order.push('hub code'); },
  preloadRcPlayer: () => { account.order.push('player code'); },
}));
const pool = vi.hoisted(() => Array.from({ length: 40 }, (_, i) => ({
  passageId: i + 1, preptest: 140, section: 1, setNumber: 1, topic: 'Science', format: 'Single', frameworks: [], difficulty: 3,
  questionCount: 5, questionIds: [(i + 1) * 10],
})));
vi.mock('./rcBank', () => ({
  loadRcIndex: async () => ({ preptests: [] }),
  loadAllIndexPassages: async () => pool,
  loadPassages: async (ids: number[]) => { account.loaded.push(ids); return ids.map((passageId) => ({ passageId, questions: account.noQuestions ? [] : [{ questionId: passageId * 10 }] })); },
}));
vi.mock('../api/rcExposure', () => ({ getRcExposureHistory: read('exposures', (user) => new Set([user])) }));
vi.mock('../api/rcProgress', () => ({
  getRcHistorySnapshot: read('history', (user) => ({ owner: user, displayHistory: new Map() })),
  getSession: read('session', (id) => account.rows.get(id as string) ?? null),
  getSessionAttempts: read('attempts', () => [{ id: 'answer-1' }]),
  createSession: read('create', (config, passageIds, request) => {
    const { id, actorId } = request as { id: string; actorId: string };
    const row = { id, userId: actorId, config, passageIds, status: 'in_progress' };
    account.rows.set(id, row);
    return row;
  }),
}));

import { countRcWrite } from './rcAccountWrites';
import { RC_DEFAULT_FILTERS, selectPassages, type RcIndexPassageWithPt } from './rcAdaptive';
import { readPending, storePending } from './rcPendingLaunch';
import {
  forgetRcSmartDrillReads, openingRcAttempts, openingRcExposures, openingRcHistory, openingRcSeed,
  openingRcSession, openRcDrillBeforeSaved, openReadyRcSmartDrill, readyRcSmartDrill, startRcSmartDrillReads, startsRcSmartDrill,
} from './rcSmartDrillOpen';
import { forgetUnsavedRcDrills, isRcDrillSaving, rcDrillSaved } from './rcUnsavedDrills';

const A = 'student-a';
const B = 'student-b';
const count = (name: string) => account.order.filter((entry) => entry.startsWith(`${name}:`)).length;
const settle = () => new Promise((resolve) => setTimeout(resolve));
const launch = (over: Partial<PendingLaunch> = {}): PendingLaunch => ({
  id: ID, actorId: A, ids: [7], config: { reveal: 'per_question', timing: { mode: 'unlimited' }, source: 'adaptive', smartDrill: true }, ...over,
});
const held = () => { let release = () => {}; account.waiting = new Promise((resolve) => { release = resolve; }); return () => { account.waiting = null; release(); }; };

beforeEach(() => {
  forgetRcSmartDrillReads();
  forgetUnsavedRcDrills();
  sessionStorage.clear();
  Object.assign(account, { order: [], waiting: null, rows: new Map(), loaded: [], noQuestions: false });
  account.fail.clear();
});
afterEach(() => { vi.useRealTimers(); });

describe('what a press needs is read while Home is idle', () => {
  it('leaves nothing to ask the account for on the press', async () => {
    readyRcSmartDrill(A);
    await settle();
    account.order = [];
    startRcSmartDrillReads(A);
    await openingRcHistory(A);
    await openingRcExposures(A);
    await openingRcExposures(A);
    for (const name of ['history', 'exposures']) expect(count(name)).toBe(0);
  });

  it('serves one opening, then asks again', async () => {
    for (let opening = 1; opening <= 2; opening += 1) {
      startRcSmartDrillReads(A);
      startRcSmartDrillReads(A);
      await openingRcHistory(A);
      await openingRcExposures(A);
      await openingRcExposures(A);
      for (const name of ['history', 'exposures']) expect(count(name)).toBe(opening);
    }
  });

  it('loads the very passage the builder will choose from the same seed', async () => {
    readyRcSmartDrill(A);
    await settle();
    const seed = openingRcSeed(A);
    const chosen = selectPassages({
      pool: pool as unknown as RcIndexPassageWithPt[], questionIdsByPassage: new Map(), filters: RC_DEFAULT_FILTERS, history: new Map(), count: 1, seed,
    }).selected.map((p) => p.passageId);
    expect(chosen).toHaveLength(1);
    expect(account.loaded).toEqual([chosen]);
  });

  it('gives a seed to one opening, by the account it was drawn for', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_000 });
    readyRcSmartDrill(A);
    vi.setSystemTime(2_000);
    expect(openingRcSeed(B)).toBe(2_000);
    readyRcSmartDrill(A);
    vi.setSystemTime(3_000);
    expect(openingRcSeed(A)).toBe(2_000);
    expect(openingRcSeed(A)).toBe(3_000);
  });

  it('is dropped when Home closes without a press, and kept when it closes because of one', async () => {
    readyRcSmartDrill(A)();
    await openingRcHistory(A);
    expect(count('history')).toBe(2);

    const leave = readyRcSmartDrill(A);
    startRcSmartDrillReads(A);
    leave();
    await openingRcHistory(A);
    expect(count('history')).toBe(3);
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
    readyRcSmartDrill(A);
    startRcSmartDrillReads(B);
    expect(await openingRcHistory(B)).toMatchObject({ owner: B });
    expect(await openingRcExposures(B)).toEqual(new Set([B]));
    startRcSmartDrillReads(A);
    expect(await openingRcHistory(B)).toMatchObject({ owner: B });
  });

  it('reads again after a failure, and says so if that fails too', async () => {
    account.fail.add('history').add('exposures');
    readyRcSmartDrill(A);
    await settle();
    account.fail.clear();
    startRcSmartDrillReads(A);
    expect(await openingRcHistory(A)).toMatchObject({ owner: A });
    expect(await openingRcExposures(A)).toEqual(new Set([A]));
    for (const name of ['history', 'exposures']) expect(count(name)).toBe(2);

    account.fail.add('history');
    startRcSmartDrillReads(A);
    await expect(openingRcHistory(A)).rejects.toThrow('offline');
  });

  it('reads again once Home has sat for ten minutes, or fifteen seconds after a press', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    readyRcSmartDrill(A);
    vi.setSystemTime(Date.now() + 10 * 60_000 + 1);
    startRcSmartDrillReads(A);
    expect(count('history')).toBe(2);
    vi.setSystemTime(Date.now() + 15_001);
    await openingRcHistory(A);
    expect(count('history')).toBe(3);
  });

  it('reads again when a save lands, or is still on its way, after the early read', async () => {
    readyRcSmartDrill(A);
    await countRcWrite(async () => undefined);
    startRcSmartDrillReads(A);
    expect(count('history')).toBe(2);

    let land = () => {};
    const saving = countRcWrite(() => new Promise<void>((resolve) => { land = resolve; }));
    await openingRcHistory(A);
    expect(count('history')).toBe(3);
    land();
    await saving;
  });

  it('counts a save whose reply was lost, because the row may still be there', async () => {
    readyRcSmartDrill(A);
    await countRcWrite(async () => { throw new Error('offline'); }).catch(() => undefined);
    await openingRcHistory(A);
    expect(count('history')).toBe(2);
  });
});

describe('a new drill opens before it is saved', () => {
  it('gives the player the drill at once, and saves the same one behind it', async () => {
    const release = held();
    openRcDrillBeforeSaved(launch());
    expect(await openingRcSession(ID, A)).toMatchObject({ id: ID, userId: A, passageIds: [7], status: 'in_progress', config: launch().config });
    expect(await openingRcAttempts(ID, A)).toEqual([]);
    expect(isRcDrillSaving(ID)).toBe(true);
    expect(readPending(A)?.id).toBe(ID);
    release();
    await rcDrillSaved(ID);
    expect(account.rows.get(ID)).toMatchObject({ id: ID, userId: A, passageIds: [7], config: launch().config });
    expect(account.order).toEqual([`create:`]);
    expect(rcDrillSaved(ID)).toBeNull();
    expect(readPending(A)).toBeNull();
  });

  it('is read from the account the second time, so a drill discarded since is not shown as open', async () => {
    openRcDrillBeforeSaved(launch());
    await rcDrillSaved(ID);
    await openingRcSession(ID, A);
    account.rows.set(ID, { id: ID, status: 'abandoned' });
    expect(await openingRcSession(ID, A)).toEqual({ id: ID, status: 'abandoned' });
  });

  it('is never given to another account or in place of another drill', async () => {
    openRcDrillBeforeSaved(launch());
    await rcDrillSaved(ID);
    account.rows.clear();
    account.rows.set('saved-2', { id: 'saved-2' });
    expect(await openingRcSession(ID, B)).toBeNull();
    expect(await openingRcSession('saved-2', A)).toEqual({ id: 'saved-2' });
    expect(await openingRcAttempts('saved-2', A)).toEqual([{ id: 'answer-1' }]);
  });

  it('sends nothing when this tab cannot keep a record of the launch', () => {
    vi.stubGlobal('sessionStorage', { setItem: () => { throw new Error('full'); } });
    expect(() => openRcDrillBeforeSaved(launch())).toThrow('full');
    vi.unstubAllGlobals();
    expect(account.order).toEqual([]);
  });

  it('finds the drill instead of creating it twice when only the reply was lost', async () => {
    account.fail.add('create');
    account.rows.set(ID, { id: ID, userId: A, passageIds: [7], config: launch().config });
    openRcDrillBeforeSaved(launch());
    await rcDrillSaved(ID);
    expect(count('create')).toBe(1);
    expect(readPending(A)).toBeNull();
  });

  it('keeps the launch after a failed save, and the next thing that needs the drill sends it again', async () => {
    account.fail.add('create');
    openRcDrillBeforeSaved(launch());
    await expect(rcDrillSaved(ID)).rejects.toThrow('offline');
    expect(isRcDrillSaving(ID)).toBe(false);
    expect(readPending(A)?.id).toBe(ID);
    account.fail.clear();
    await rcDrillSaved(ID);
    expect(account.rows.get(ID)).toMatchObject({ id: ID, userId: A });
    expect(readPending(A)).toBeNull();
  });

  it('leaves the record of a later launch alone', async () => {
    const release = held();
    openRcDrillBeforeSaved(launch());
    const later = launch({ id: ID.replace(/1/g, '2') });
    storePending(later);
    release();
    await rcDrillSaved(ID);
    expect(readPending(A)?.id).toBe(later.id);
  });

  it('refuses a saved row that is not this drill', async () => {
    account.fail.add('create');
    account.rows.set(ID, { id: ID, userId: A, passageIds: [8], config: launch().config });
    openRcDrillBeforeSaved(launch());
    await expect(rcDrillSaved(ID)).rejects.toThrow(/does not match this launch/);
  });
});

describe('a saved drill, or one whose page was reloaded', () => {
  it('fetches no answers for a saved drill until the player asks for them', async () => {
    account.rows.set('saved-1', { id: 'saved-1' });
    await openingRcSession('saved-1', A);
    expect(account.order).toEqual(['session:saved-1']);
    expect(await openingRcAttempts('saved-1', A)).toEqual([{ id: 'answer-1' }]);
  });

  it('creates the drill if the page was reloaded before its save landed', async () => {
    storePending(launch());
    expect(await openingRcSession(ID, A)).toMatchObject({ id: ID, userId: A, passageIds: [7] });
    expect(count('create')).toBe(1);
    expect(readPending(A)).toBeNull();
  });

  it('creates nothing for a drill this tab was not saving', async () => {
    storePending(launch());
    expect(await openingRcSession('gone', A)).toBeNull();
    expect(await openingRcSession(ID, B)).toBeNull();
    expect(count('create')).toBe(0);
  });
});

describe('the press opens the player itself when Home has everything', () => {
  const link = new URLSearchParams('section=rc&count=1&start=1&smart=1&reveal=per_question&returnTo=%2Fclassroom');
  const timing = { mode: 'per_passage_budget' as const, secondsPerPassage: 788 };
  const press = (over: { user?: string; link?: URLSearchParams; timing?: typeof timing | null } = {}) =>
    openReadyRcSmartDrill(over.user ?? A, over.link ?? link, over.timing === undefined ? timing : over.timing);
  const nothingStarted = () => { expect(count('create')).toBe(0); expect(readPending(A)).toBeNull(); };

  it('opens the passage Home loaded, asking the account for nothing but the save', async () => {
    readyRcSmartDrill(A);
    await settle();
    account.order = [];
    const page = press()!;
    const id = new URLSearchParams(page.split('?')[1]).get('sessionId')!;
    expect(page).toBe(`/rc/drill?sessionId=${id}&returnTo=%2Fclassroom`);
    const session = await openingRcSession(id, A);
    expect(session).toMatchObject({
      id, userId: A, passageIds: account.loaded[0],
      config: { reveal: 'per_question', timing, source: 'adaptive', smartDrill: true, passageExposureAtStart: { [account.loaded[0][0]]: 'no-recorded-exposure' } },
    });
    await rcDrillSaved(id);
    expect(account.rows.get(id)).toMatchObject({ config: session!.config, passageIds: session!.passageIds });
    expect(account.order).toEqual(['create:']);
  });

  it('uses what Home read for one drill only', async () => {
    readyRcSmartDrill(A);
    await settle();
    expect(press()).not.toBeNull();
    expect(press()).toBeNull();
    expect(count('create')).toBe(1);
    await openingRcHistory(A);
    expect(count('history')).toBe(2);
  });

  it('leaves it to the builder until every read is in', async () => {
    expect(press()).toBeNull();
    const release = held();
    readyRcSmartDrill(A);
    await settle();
    expect(press()).toBeNull();
    release();
    nothingStarted();
  });

  it.each(['history', 'exposures'])('leaves it to the builder when the %s could not be read', async (name) => {
    account.fail.add(name);
    readyRcSmartDrill(A);
    await settle();
    expect(press()).toBeNull();
    nothingStarted();
  });

  it('leaves it to the builder for another account, any other link, or timing it cannot settle', async () => {
    readyRcSmartDrill(A);
    await settle();
    expect(press({ user: B })).toBeNull();
    expect(press({ timing: null })).toBeNull();
    for (const [key, value] of [['count', '2'], ['reveal', 'end_of_set'], ['smart', '0'], ['assignmentId', 'x'], ['timing', 'standard'], ['passages', '4']]) {
      const other = new URLSearchParams(link);
      other.set(key, value);
      expect(press({ link: other })).toBeNull();
    }
    nothingStarted();
    expect(press()).not.toBeNull();
  });

  it('leaves it to the builder once a save has landed or ten minutes have passed', async () => {
    readyRcSmartDrill(A);
    await settle();
    await countRcWrite(async () => undefined);
    expect(press()).toBeNull();

    vi.useFakeTimers({ toFake: ['Date'] });
    readyRcSmartDrill(A);
    await settle();
    vi.setSystemTime(Date.now() + 10 * 60_000 + 1);
    expect(press()).toBeNull();
    nothingStarted();
  });

  it('leaves a passage that loaded without questions to the builder, which says so', async () => {
    account.noQuestions = true;
    readyRcSmartDrill(A);
    await settle();
    expect(press()).toBeNull();
    nothingStarted();
  });

  it('starts nothing over a drill that never reached the account, or when this tab can keep no record', async () => {
    readyRcSmartDrill(A);
    await settle();
    storePending(launch());
    expect(press()).toBeNull();
    expect(readPending(A)?.id).toBe(ID);
    sessionStorage.setItem(`lsatu:rc-pending-launch:v1:${A}`, '{}');
    expect(press()).toBeNull();
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } });
    expect(press()).toBeNull();
    vi.unstubAllGlobals();
    expect(count('create')).toBe(0);
  });
});
