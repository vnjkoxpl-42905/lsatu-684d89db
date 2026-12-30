import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const account = vi.hoisted(() => ({
  order: [] as string[],
  writes: { inFlight: 0, landed: 0 },
  runs: [] as Array<{ id: string }>,
  rating: null as unknown[] | null,
  fail: new Set<string>(),
  waiting: null as Promise<void> | null,
}));
const read = vi.hoisted(() => (name: string, value: () => unknown) => async (...args: unknown[]) => {
  account.order.push(`${name}:${args[0]}`);
  const result = value();
  await account.waiting;
  if (account.fail.has(name)) throw new Error('offline');
  return result;
});

vi.mock('@/bootcamps/main-conclusion/persistence/factory', () => ({
  getPersistence: () => ({ ready: async () => { account.order.push('hydrate'); } }),
}));
vi.mock('@/lib/classId', () => ({ readClassId: read('class', () => 'class-1') }));
vi.mock('@/lib/drillRunLedger', () => ({
  drillRunWrites: () => ({ ...account.writes }),
  listStandaloneDrillRuns: read('runs', () => [...account.runs]),
}));
vi.mock('@/lib/practiceRatingSources', () => ({ loadLrRatingAnswers: read('rating', () => account.rating) }));
vi.mock('@/lib/questionExposure', () => ({ getRecentExposureSet: read('exposures', () => new Set(['PT150-S1-Q1'])) }));
vi.mock('@/lib/questionLoader', () => ({ questionBank: { isReady: () => true } }));
vi.mock('@/lib/questionPoolService', () => ({ QuestionPoolService: { getQuestionUsage: read('usage', () => new Map()) } }));
vi.mock('@/lib/routePreload', () => ({ preloadDrillRunner: () => { account.order.push('code'); } }));

import {
  forgetSmartDrillReads, smartDrillExposures, smartDrillRating, smartDrillRuns, smartDrillUsage,
  startSmartDrillReads, warmSmartDrill,
} from './smartDrillOpen';

const A = 'student-a';
const engine = { ensureHydratedFromDB: vi.fn(async () => {}) };
const count = (name: string) => account.order.filter((entry) => entry.startsWith(`${name}:`)).length;

beforeEach(() => {
  forgetSmartDrillReads();
  Object.assign(account, { order: [], writes: { inFlight: 0, landed: 0 }, runs: [], rating: [{ id: 1 }], waiting: null });
  account.fail.clear();
  engine.ensureHydratedFromDB.mockClear();
});
afterEach(() => { vi.useRealTimers(); });

describe('Smart Drill reads start on the press', () => {
  it('sends every read before the first one answers', async () => {
    let answer = () => {};
    account.waiting = new Promise((resolve) => { answer = resolve; });
    startSmartDrillReads(A, engine, { pressed: true });
    await Promise.resolve();
    expect(account.order).toEqual(expect.arrayContaining(['code', `class:${A}`, `rating:${A}`, `exposures:${A}`, `runs:${A}`, 'hydrate']));
    answer();
    await smartDrillUsage(A, 'class-1');
    expect(engine.ensureHydratedFromDB).toHaveBeenCalledWith('class-1');
  });

  it('gives the page those answers without asking twice, then asks again for the next drill', async () => {
    startSmartDrillReads(A, engine, { pressed: true });
    startSmartDrillReads(A, engine);
    await Promise.all([smartDrillRuns(A), smartDrillUsage(A, 'class-1'), smartDrillExposures(A), smartDrillRating(A)]);
    for (const name of ['runs', 'usage', 'exposures', 'rating']) expect(count(name)).toBe(1);
    await smartDrillRuns(A);
    await smartDrillExposures(A);
    expect(count('runs')).toBe(2);
    expect(count('exposures')).toBe(2);
  });

  it('reads the rating on Home and everything current on the press', async () => {
    warmSmartDrill(A);
    expect(account.order).toEqual(['code', `class:${A}`, `rating:${A}`]);
    startSmartDrillReads(A, engine, { pressed: true });
    await smartDrillRating(A);
    expect(count('rating')).toBe(1);
    expect(count('runs')).toBe(1);
  });

  it('asks for no list of runs when the drill is already named', () => {
    startSmartDrillReads(A, engine, { resuming: true });
    expect(count('runs')).toBe(0);
    expect(count('usage')).toBe(0);
  });
});

describe('an early read never stands in for newer work', () => {
  it('asks again when a save landed after the read began', async () => {
    startSmartDrillReads(A, engine, { pressed: true });
    account.runs = [{ id: 'just-saved' }];
    account.writes.landed += 1;
    expect(await smartDrillRuns(A)).toEqual([{ id: 'just-saved' }]);
  });

  it('asks again while a save is still on its way', async () => {
    startSmartDrillReads(A, engine, { pressed: true });
    account.writes.inFlight = 1;
    account.runs = [{ id: 'on-its-way' }];
    expect(await smartDrillRuns(A)).toEqual([{ id: 'on-its-way' }]);
  });

  it('drops the rating read on Home when the student leaves without pressing', async () => {
    const leave = warmSmartDrill(A);
    leave();
    account.rating = [{ id: 1 }, { id: 2 }];
    expect(await smartDrillRating(A)).toHaveLength(2);
  });

  it('keeps it when Home closes because of the press', async () => {
    const leave = warmSmartDrill(A);
    startSmartDrillReads(A, engine, { pressed: true });
    leave();
    await smartDrillRating(A);
    expect(count('rating')).toBe(1);
  });

  it('never gives one student what was read for another', async () => {
    startSmartDrillReads(A, engine, { pressed: true });
    account.runs = [{ id: 'belongs-to-b' }];
    expect(await smartDrillRuns('student-b')).toEqual([{ id: 'belongs-to-b' }]);
    await smartDrillRating('student-b');
    expect(account.order).toContain('runs:student-b');
    expect(account.order).toContain('rating:student-b');
  });

  it('does not leave a rating this drill never used for one opened later', async () => {
    vi.useFakeTimers();
    warmSmartDrill(A);
    vi.advanceTimersByTime(5 * 60_000);
    startSmartDrillReads(A, engine, { pressed: true });
    expect(count('rating')).toBe(1);
    vi.advanceTimersByTime(60_000);
    account.rating = [{ id: 1 }, { id: 2 }];
    expect(await smartDrillRating(A)).toHaveLength(2);
  });

  it('reads again when the press was too long ago', async () => {
    vi.useFakeTimers();
    startSmartDrillReads(A, engine, { pressed: true });
    vi.advanceTimersByTime(16_000);
    await smartDrillRuns(A);
    expect(count('runs')).toBe(2);
  });
});

describe('a failed early read costs nothing', () => {
  it('reads again and hands back the answer', async () => {
    for (const name of ['runs', 'usage', 'exposures', 'rating']) account.fail.add(name);
    startSmartDrillReads(A, engine, { pressed: true });
    await new Promise((resolve) => setTimeout(resolve));
    account.fail.clear();
    account.runs = [{ id: 'found' }];
    expect(await smartDrillRuns(A)).toEqual([{ id: 'found' }]);
    expect(await smartDrillUsage(A, 'class-1')).toEqual(new Map());
    expect(await smartDrillExposures(A)).toEqual(new Set(['PT150-S1-Q1']));
    expect(await smartDrillRating(A)).toEqual([{ id: 1 }]);
  });

  it('still reports a list of runs that cannot be read at all', async () => {
    account.fail.add('runs');
    startSmartDrillReads(A, engine, { pressed: true });
    await expect(smartDrillRuns(A)).rejects.toThrow('offline');
  });

  it('does not use question history read for a different class id', async () => {
    startSmartDrillReads(A, engine, { pressed: true });
    await smartDrillUsage(A, 'class-2');
    expect(account.order).toContain('usage:class-2');
  });
});
