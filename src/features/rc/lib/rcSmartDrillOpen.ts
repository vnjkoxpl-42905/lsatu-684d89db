/**
 * Opens an RC Smart Drill without making the student wait on the account.
 * The LR version, and the reasoning they share, is in src/lib/smartDrillOpen.ts.
 *
 *  - While Home is idle: the pages' code, the passage index, the answer history
 *    and the recorded exposure. The seed that breaks ties is drawn here too, so
 *    the passage it leads to can be loaded before the press.
 *  - On the press: with all of that in hand, the drill itself, and the builder page
 *    is skipped. Otherwise whatever is missing, too old, or older than a save is
 *    read, and the builder opens the drill.
 *  - Once the passage is chosen: the player opens at once, and the drill saves
 *    behind it. rcUnsavedDrills.ts holds everything that needs the saved row.
 *
 * The passage is chosen by the same rules either way. Every early read
 * belongs to one opening, by the account it was read for. If it failed, is too
 * old, or a save has landed since it began, the page reads again.
 */
import { getRcExposureHistory } from '../api/rcExposure';
import { createSession, getRcHistorySnapshot, getSession, getSessionAttempts, type RcHistorySnapshot } from '../api/rcProgress';
import { preloadDrillHub, preloadRcPlayer } from '@/lib/routePreload';
import { rcAccountWrites } from './rcAccountWrites';
import { RC_DEFAULT_FILTERS, selectPassages } from './rcAdaptive';
import { loadAllIndexPassages, loadPassages, loadRcIndex } from './rcBank';
import { clearPending, readPending, safeReturnTo, storePending, verifyLaunch, type PendingLaunch } from './rcPendingLaunch';
import { isRcDrillSaving, rcDrillSaved, saveRcDrillBehind } from './rcUnsavedDrills';
import type { RcAttempt, RcDrillConfig, RcDrillSession } from './rcTypes';

type Kind = 'history' | 'exposures';
type Early = { userId: string; until: number; writes: number; uses: number; pressed: boolean; value: Promise<unknown>; found?: unknown };

/** Reads made while Home sat open. Home reads again when the student comes back to it. */
const READY_LASTS = 10 * 60_000;
/** From the press on, they belong to the drill being opened. */
const PRESS_LASTS = 15_000;

const early = new Map<Kind, Early>();
let drawn: { userId: string; seed: number } | null = null;
/** The passage the drawn seed leads to, once it is loaded, and the history it was chosen from. */
let chosen: { userId: string; seed: number; id: number; history: Early } | null = null;
let opened: { session: RcDrillSession; until: number; taken: boolean } | null = null;

const drawSeed = () => Date.now() % 2147483647;

function start(kind: Kind, userId: string, value: Promise<unknown>, { lasts, uses }: { lasts: number; uses: number }) {
  const entry: Early = { userId, until: Date.now() + lasts, writes: rcAccountWrites().landed, uses, pressed: false, value };
  early.set(kind, entry);
  // The page reads again if this fails, so a failure here has nothing to say.
  value.then((found) => { entry.found = found; }, () => { if (early.get(kind) === entry) early.delete(kind); });
}

function current(kind: Kind, userId: string): Early | null {
  const entry = early.get(kind);
  const writes = rcAccountWrites();
  return entry && entry.userId === userId && Date.now() <= entry.until && !writes.inFlight && writes.landed === entry.writes ? entry : null;
}

function read(userId: string, lasts: number) {
  if (!current('history', userId)) start('history', userId, getRcHistorySnapshot(userId), { lasts, uses: 1 });
  // Used twice by one opening: by the builder, and in the drill's own record of what had been seen.
  if (!current('exposures', userId)) start('exposures', userId, getRcExposureHistory(userId), { lasts, uses: 2 });
}

/** The early answer, or a new one if there is none or a save may have outdated it. */
async function answer<T>(kind: Kind, userId: string, readAgain: () => Promise<T>): Promise<T> {
  const entry = current(kind, userId);
  if (entry && entry.uses > 1) entry.uses -= 1;
  else early.delete(kind);
  if (!entry) return readAgain();
  const value = await entry.value.then((found) => ({ found: found as T }), () => null);
  const writes = rcAccountWrites();
  return value && !writes.inFlight && writes.landed === entry.writes ? value.found : readAgain();
}

/** The links that start an RC Smart Drill by themselves. */
export function startsRcSmartDrill(params: URLSearchParams): boolean {
  return params.get('section') === 'rc' && params.get('start') === '1' && params.get('smart') === '1';
}

function preloadPages(): void {
  preloadDrillHub();
  preloadRcPlayer();
  void loadRcIndex().catch(() => undefined);
}

/** Loads the passage this seed leads to, so choosing it on the press costs no wait. */
async function loadLikelyPassage(userId: string, seed: number, history: Early) {
  const [passages, snapshot] = await Promise.all([loadAllIndexPassages(), history.value as Promise<RcHistorySnapshot>]);
  if (drawn?.userId !== userId || drawn.seed !== seed) return;
  const { selected } = selectPassages({
    pool: passages, questionIdsByPassage: new Map(passages.map((p) => [p.passageId, p.questionIds ?? []])),
    filters: RC_DEFAULT_FILTERS, history: snapshot.displayHistory, count: 1, seed,
  });
  const loaded = await loadPassages(selected.map((p) => p.passageId));
  // The builder's own checks. It explains what is wrong when they fail.
  if (loaded.length === 1 && loaded[0].passageId === selected[0].passageId && loaded[0].questions.length > 0) {
    chosen = { userId, seed, id: loaded[0].passageId, history };
  }
}

/** While Home is idle. Returns what to do when Home closes without a press. */
export function readyRcSmartDrill(userId: string): () => void {
  preloadPages();
  early.clear();
  read(userId, READY_LASTS);
  const entries = [...early.entries()];
  const seed = drawSeed();
  drawn = { userId, seed };
  void loadLikelyPassage(userId, seed, early.get('history')!).catch(() => undefined);
  return () => {
    // Work done after leaving Home would be missing from these.
    for (const [kind, entry] of entries) if (!entry.pressed && early.get(kind) === entry) early.delete(kind);
  };
}

/** On the press, and again when the drill opens from anywhere else. */
export function startRcSmartDrillReads(userId: string): void {
  preloadPages();
  read(userId, PRESS_LASTS);
  for (const entry of early.values()) {
    entry.pressed = true;
    entry.until = Math.min(entry.until, Date.now() + PRESS_LASTS);
  }
}

export function openingRcHistory(userId: string): Promise<RcHistorySnapshot> {
  return answer('history', userId, () => getRcHistorySnapshot(userId));
}

export function openingRcExposures(userId: string): Promise<Set<number>> {
  return answer('exposures', userId, () => getRcExposureHistory(userId));
}

/** The seed drawn on Home, once. Without one, a new seed, as every other drill gets. */
export function openingRcSeed(userId: string | null): number {
  const seed = drawn && drawn.userId === userId ? drawn.seed : drawSeed();
  drawn = null;
  return seed;
}

/** Finds or creates the one drill this launch names, so it can be sent any number of times. */
function saveLaunch(request: PendingLaunch, mayExist: boolean): () => Promise<void> {
  const find = () => getSession(request.id, request.actorId, { beforeSaved: true });
  return async () => {
    let saved = mayExist ? await find() : null;
    mayExist = true;
    if (!saved) {
      try { saved = await createSession(request.config, request.ids, { id: request.id, actorId: request.actorId }); }
      catch (error) {
        // The reply may be all that was lost.
        saved = await find();
        if (!saved) throw error;
      }
    }
    verifyLaunch(saved, request);
    clearPending(request);
  };
}

/** Lets the player open a new drill now. Throws, with nothing sent, if this tab cannot keep a record of it. */
export function openRcDrillBeforeSaved(request: PendingLaunch): void {
  storePending(request);
  opened = {
    until: Date.now() + PRESS_LASTS,
    taken: false,
    session: {
      id: request.id, userId: request.actorId, config: request.config, passageIds: request.ids, status: 'in_progress',
      excludedFromAnalytics: false, startedAt: new Date().toISOString(), completedAt: null,
    },
  };
  saveRcDrillBehind(request.id, saveLaunch(request, false));
}

/**
 * On the press, when Home has everything the builder would ask for: opens the
 * drill and returns the player's address. Null, with nothing started, whenever
 * anything is missing, out of date or in doubt, and the builder takes it from there.
 */
export function openReadyRcSmartDrill(userId: string, link: URLSearchParams, timing: RcDrillConfig['timing'] | null): string | null {
  const usual = startsRcSmartDrill(link) && link.get('count') === '1' && link.get('reveal') === 'per_question'
    && [...link.keys()].every((key) => ['section', 'count', 'start', 'smart', 'reveal', 'returnTo'].includes(key));
  const exposures = current('exposures', userId)?.found as Set<number> | undefined;
  if (!usual || !timing || !exposures || !chosen || chosen.userId !== userId
    || chosen.history !== current('history', userId) || drawn?.userId !== userId || drawn.seed !== chosen.seed) return null;
  const { id: passageId } = chosen;
  const back = safeReturnTo(link.get('returnTo'));
  const id = crypto.randomUUID();
  try {
    // An earlier Start that never reached the account is settled in the builder first.
    const unsettled = readPending(userId);
    if (unsettled && !isRcDrillSaving(unsettled.id)) return null;
    openRcDrillBeforeSaved({
      id, actorId: userId, ids: [passageId], back,
      config: {
        reveal: 'per_question', timing, source: 'adaptive', smartDrill: true,
        passageExposureAtStart: { [passageId]: exposures.has(passageId) ? 'recorded-exposure' : 'no-recorded-exposure' },
      },
    });
  } catch { return null; }
  early.clear();
  drawn = chosen = null;
  return `/rc/drill?sessionId=${id}${back ? `&returnTo=${encodeURIComponent(back)}` : ''}`;
}

function isOpened(sessionId: string, userId: string | undefined): boolean {
  return !!opened && opened.session.id === sessionId && opened.session.userId === userId && Date.now() <= opened.until;
}

/** The launch this tab was still saving when it was reloaded. */
function interruptedLaunch(sessionId: string, userId: string): PendingLaunch | null {
  try {
    const request = readPending(userId);
    return request?.id === sessionId ? request : null;
  } catch { return null; }
}

/**
 * The drill the player is opening. Any drill but one opened a moment ago is read
 * from the account, and its answers only after the player has checked that it may
 * be opened: a sealed or discarded drill must not have them fetched.
 */
export async function openingRcSession(sessionId: string, userId: string | undefined): Promise<RcDrillSession | null> {
  if (isOpened(sessionId, userId) && !opened!.taken) {
    opened!.taken = true;
    return opened!.session;
  }
  const found = await getSession(sessionId);
  if (found || !userId) return found;
  const request = interruptedLaunch(sessionId, userId);
  if (!request) return null;
  saveRcDrillBehind(sessionId, saveLaunch(request, true));
  await rcDrillSaved(sessionId);
  return getSession(sessionId);
}

export async function openingRcAttempts(sessionId: string, userId: string): Promise<RcAttempt[]> {
  const fresh = isOpened(sessionId, userId);
  opened = null;
  // A drill opened a moment ago under a new id has no answers yet.
  if (fresh) return [];
  return getSessionAttempts(sessionId);
}

/** Test hook. */
export function forgetRcSmartDrillReads(): void {
  early.clear();
  drawn = chosen = null;
  opened = null;
}
