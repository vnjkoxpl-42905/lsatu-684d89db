/**
 * Gets a Smart Drill's account reads going before the drill page needs them.
 *
 * The page used to ask for one thing, wait, then ask for the next: about a dozen
 * reads in a row, which was most of the wait between pressing LR and seeing a
 * question. Nothing here changes what is read or what it is used for. It only
 * changes when the reading starts:
 *
 *  - While Home is idle: the page's code, the class id, and the rating history.
 *    The rating history is the long one, and it only helps choose a question.
 *  - On the press: everything that has to be current, all at once.
 *
 * Every early read is used once, by the account it was read for, and only while
 * it is recent. If it failed or is too old, the page reads again as it always did.
 */
import { getPersistence } from '@/bootcamps/main-conclusion/persistence/factory';
import type { AdaptiveEngine } from '@/lib/adaptiveEngine';
import { readClassId } from '@/lib/classId';
import { drillRunWrites, listStandaloneDrillRuns, type StandaloneDrillRun } from '@/lib/drillRunLedger';
import type { GradedQuestionAnswer } from '@/lib/firstAnswerProgress';
import { loadLrRatingAnswers } from '@/lib/practiceRatingSources';
import { getRecentExposureSet } from '@/lib/questionExposure';
import { questionBank } from '@/lib/questionLoader';
import { QuestionPoolService, type QuestionUsage } from '@/lib/questionPoolService';
import { preloadDrillRunner } from '@/lib/routePreload';

type Kind = 'rating' | 'runs' | 'usage' | 'exposures';
type Early = { userId: string; until: number; value: Promise<unknown>; writes: number; pressed: boolean };

/** Rating history read while Home sat open. It only weighs the choice of question. */
const RATING_LASTS = 10 * 60_000;
/** Reads started by the press itself. */
const PRESS_LASTS = 15_000;

const early = new Map<Kind, Early>();

function start(kind: Kind, userId: string, read: () => Promise<unknown>, lasts = PRESS_LASTS) {
  const value = read();
  // The page reads again if this fails, so a failure here has nothing to say.
  value.catch(() => undefined);
  early.set(kind, { userId, until: Date.now() + lasts, value, writes: drillRunWrites().landed, pressed: false });
}

function current(kind: Kind, userId: string): Early | null {
  const entry = early.get(kind);
  return entry && entry.userId === userId && Date.now() <= entry.until ? entry : null;
}

function take(kind: Kind, userId: string): Early | null {
  const entry = current(kind, userId);
  early.delete(kind);
  return entry;
}

/** While Home is idle. Returns what to do when Home closes without a press. */
export function warmSmartDrill(userId: string): () => void {
  preloadDrillRunner();
  void readClassId(userId).catch(() => undefined);
  start('rating', userId, () => loadLrRatingAnswers(userId), RATING_LASTS);
  const warmed = early.get('rating');
  return () => {
    // Work done after leaving Home would be missing from this copy.
    if (warmed && !warmed.pressed && early.get('rating') === warmed) early.delete('rating');
  };
}

/**
 * On the press, and again when the page opens from anywhere else. A resumed
 * drill names its run in the address bar, so it needs no list of runs.
 */
export function startSmartDrillReads(
  userId: string,
  engine: Pick<AdaptiveEngine, 'ensureHydratedFromDB'>,
  { pressed = false, resuming = false }: { pressed?: boolean; resuming?: boolean } = {},
): void {
  preloadDrillRunner();
  const rating = current('rating', userId);
  if (rating) {
    // From here it belongs to this drill. One opened later reads its own.
    rating.pressed = true;
    rating.until = Math.min(rating.until, Date.now() + PRESS_LASTS);
  } else start('rating', userId, () => loadLrRatingAnswers(userId));

  const need = (kind: Kind) => pressed || !current(kind, userId);
  if (need('exposures')) start('exposures', userId, () => getRecentExposureSet(userId, 500));
  const classId = readClassId(userId).then((id) => id ?? userId);
  classId.catch(() => undefined);
  // Hydration names each answer's question from the bank, so it waits for the page if the bank has not loaded.
  if (questionBank.isReady()) void classId.then((id) => engine.ensureHydratedFromDB(id)).catch(() => undefined);
  if (resuming) return;

  void getPersistence(userId).ready().catch(() => undefined);
  if (need('runs')) start('runs', userId, () => listStandaloneDrillRuns(userId));
  if (need('usage')) {
    start('usage', userId, () => classId.then(async (id) => ({
      classId: id,
      usage: await QuestionPoolService.getQuestionUsage(id, 'adaptive'),
    })));
  }
}

export async function smartDrillRating(userId: string): Promise<GradedQuestionAnswer[] | null> {
  const answers = await take('rating', userId)?.value.catch(() => null);
  return (answers as GradedQuestionAnswer[] | null | undefined) ?? loadLrRatingAnswers(userId);
}

export async function smartDrillExposures(userId: string): Promise<Set<string>> {
  const entry = take('exposures', userId);
  const seen = await entry?.value.catch(() => null);
  return (seen as Set<string> | null | undefined) ?? getRecentExposureSet(userId, 500);
}

export async function smartDrillUsage(userId: string, classId: string): Promise<Map<string, QuestionUsage>> {
  const found = await take('usage', userId)?.value.catch(() => null) as
    { classId: string; usage: Map<string, QuestionUsage> } | null | undefined;
  return found?.classId === classId ? found.usage : QuestionPoolService.getQuestionUsage(classId, 'adaptive');
}

/**
 * Which drills this student has open. A save that is still on its way, or that
 * landed after the early read began, makes that read out of date: ask again.
 */
export async function smartDrillRuns(userId: string): Promise<StandaloneDrillRun[]> {
  const entry = take('runs', userId);
  const runs = await entry?.value.catch(() => null) as StandaloneDrillRun[] | null | undefined;
  const writes = drillRunWrites();
  if (entry && runs && !writes.inFlight && writes.landed === entry.writes) return runs;
  return listStandaloneDrillRuns(userId);
}

/** Test hook. */
export function forgetSmartDrillReads(): void {
  early.clear();
}
