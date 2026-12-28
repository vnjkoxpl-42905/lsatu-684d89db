/**
 * Gets an RC Smart Drill's account reads going before its pages need them.
 * The LR version, and the reasoning they share, is in src/lib/smartDrillOpen.ts.
 *
 * Nothing here changes what is read or what it is used for, only when the
 * reading starts:
 *
 *  - While Home is idle: the pages' code and the passage index. No account reads.
 *  - On the press: the answer history, the recorded exposure, and the check that
 *    the new drill's id is free, all at once.
 *  - When the drill is saved: the saved row goes straight to the player, which
 *    used to ask the account for the row it had just been sent.
 *
 * Every early read belongs to one opening, by the account it was read for, and
 * only while it is recent. If it failed, is too old, or a save has landed since
 * it began, the page reads again as it always did.
 */
import { getRcExposureHistory } from '../api/rcExposure';
import { getRcHistorySnapshot, getSession, getSessionAttempts, type RcHistorySnapshot } from '../api/rcProgress';
import { preloadDrillHub, preloadRcPlayer } from '@/lib/routePreload';
import { rcAccountWrites } from './rcAccountWrites';
import { loadRcIndex } from './rcBank';
import type { RcAttempt, RcDrillSession } from './rcTypes';

type Kind = 'history' | 'exposures' | 'launch' | 'session' | 'attempts';
/** `of` names the drill, for reads that belong to one. */
type Early = { userId: string; of: string; until: number; writes: number; uses: number; value: Promise<unknown> };

const LASTS = 15_000;
const early = new Map<Kind, Early>();

function start(kind: Kind, userId: string, value: Promise<unknown>, { of = '', uses = 1 } = {}) {
  // The page reads again if this fails, so a failure here has nothing to say.
  value.catch(() => undefined);
  early.set(kind, { userId, of, until: Date.now() + LASTS, writes: rcAccountWrites().landed, uses, value });
}

/** Without `of`, whichever drill the entry names. */
function current(kind: Kind, userId: string, of?: string): Early | null {
  const entry = early.get(kind);
  return entry && entry.userId === userId && (of === undefined || entry.of === of) && Date.now() <= entry.until ? entry : null;
}

function take(kind: Kind, userId: string, of?: string): Early | null {
  const entry = current(kind, userId, of);
  if (entry && entry.uses > 1) entry.uses -= 1;
  else early.delete(kind);
  return entry;
}

/** The early answer, or a new one if there is none or a save may have outdated it. */
async function answer<T>(entry: Early | null, readAgain: () => Promise<T>): Promise<T> {
  if (!entry) return readAgain();
  const value = await entry.value.then((found) => ({ found: found as T }), () => null);
  const writes = rcAccountWrites();
  return value && !writes.inFlight && writes.landed === entry.writes ? value.found : readAgain();
}

/** The links that start an RC Smart Drill by themselves. */
export function startsRcSmartDrill(params: URLSearchParams): boolean {
  return params.get('section') === 'rc' && params.get('start') === '1' && params.get('smart') === '1';
}

/** While Home is idle. */
export function warmRcSmartDrill(): void {
  preloadDrillHub();
  preloadRcPlayer();
  void loadRcIndex().catch(() => undefined);
}

/** On the press, and again when the drill opens from anywhere else. */
export function startRcSmartDrillReads(userId: string, { pressed = false }: { pressed?: boolean } = {}): void {
  warmRcSmartDrill();
  const need = (kind: Kind) => pressed || !current(kind, userId);
  if (need('history')) start('history', userId, getRcHistorySnapshot(userId));
  // Used twice by one opening: by the builder, and in the drill's own record of what had been seen.
  if (need('exposures')) start('exposures', userId, getRcExposureHistory(userId), { uses: 2 });
  if (need('launch')) {
    const id = crypto.randomUUID();
    start('launch', userId, getSession(id, userId), { of: id });
  }
}

export function openingRcHistory(userId: string): Promise<RcHistorySnapshot> {
  return answer(take('history', userId), () => getRcHistorySnapshot(userId));
}

export function openingRcExposures(userId: string): Promise<Set<number>> {
  return answer(take('exposures', userId), () => getRcExposureHistory(userId));
}

/** An id for the new drill, with the account's word on whether a drill already has it. */
export function openingRcLaunch(userId: string): { id: string; saved: () => Promise<RcDrillSession | null> } {
  const entry = take('launch', userId);
  const id = entry?.of ?? crypto.randomUUID();
  return { id, saved: () => answer(entry, () => getSession(id, userId)) };
}

/** Called with the row the account sent back when it saved a new drill. */
export function handOverNewRcSession(session: RcDrillSession): void {
  start('session', session.userId, Promise.resolve(session), { of: session.id });
  // A drill saved a moment ago under a new id has no answers yet.
  start('attempts', session.userId, Promise.resolve([] as RcAttempt[]), { of: session.id });
}

/**
 * The drill the player is opening. Any drill but one saved a moment ago is read
 * from the account, and its answers only after the player has checked that it may
 * be opened: a sealed or discarded drill must not have them fetched.
 */
export function openingRcSession(sessionId: string, userId: string | undefined): Promise<RcDrillSession | null> {
  if (!userId) return getSession(sessionId);
  return answer(take('session', userId, sessionId), () => getSession(sessionId));
}

export function openingRcAttempts(sessionId: string, userId: string): Promise<RcAttempt[]> {
  return answer(take('attempts', userId, sessionId), () => getSessionAttempts(sessionId));
}

/** Test hook. */
export function forgetRcSmartDrillReads(): void {
  early.clear();
}
