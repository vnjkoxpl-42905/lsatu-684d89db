import { useCallback, useEffect, useRef } from 'react';
import { useAdaptiveEngine } from '@/contexts/AdaptiveEngineContext';
import { useUserSettings } from '@/contexts/UserSettingsContext';
import { openReadyRcSmartDrill, readyRcSmartDrill, startRcSmartDrillReads, startsRcSmartDrill } from '@/features/rc/lib/rcSmartDrillOpen';
import { rcSmartDrillTiming } from '@/features/rc/lib/rcSmartDrillTiming';
import { startSmartDrillReads, warmSmartDrill } from '@/lib/smartDrillOpen';

/** Home's own reads go first. */
const SETTLE_MS = 1000;
/** A quick look at another tab does not send the RC reads out again. */
const AWAY_MS = 30_000;

/** The LR Smart Drill link, and whether it names a drill already under way. */
export function smartDrillRoute(route: string): { resuming: boolean } | null {
  const [path, query = ''] = route.split('?');
  if (path !== '/drill') return null;
  const params = new URLSearchParams(query);
  return params.get('drill') === 'smart-drill' ? { resuming: !!params.get('run') } : null;
}

/** The RC Smart Drill link. It always starts a new passage. */
export function isRcSmartDrillRoute(route: string): boolean {
  const [path, query = ''] = route.split('?');
  return path === '/practice/drills' && startsRcSmartDrill(new URLSearchParams(query));
}

/**
 * Has both Smart Drills ready while a student looks at Home, and starts whatever
 * account reads are left on the press instead of after the drill page arrives.
 * The press gets back the page to go to: the link itself, the player when an RC
 * Smart Drill could be opened there and then, or null when it already has been.
 */
export function useSmartDrillOpen(userId: string | undefined, hasAccess: boolean) {
  const engine = useAdaptiveEngine();
  const { settings: { defaultTimingMode }, profileTimingMode, profileTimingStatus } = useUserSettings();
  /** Home stays up until the player has drawn, so a second press can land. It must not start a second drill. */
  const opened = useRef(false);

  useEffect(() => {
    if (!userId || !hasAccess) return;
    // A student who asked their browser to save data pays for a drill only by opening one.
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    let leaveLr: (() => void) | undefined;
    let leaveRc: (() => void) | undefined;
    let readAt = 0;
    const readyRc = () => { readAt = Date.now(); leaveRc = readyRcSmartDrill(userId); };
    // Work done in another tab or on another device would be missing from the first reads.
    const back = () => {
      if (document.visibilityState === 'visible' && readAt && Date.now() - readAt > AWAY_MS) readyRc();
    };
    const timer = window.setTimeout(() => { leaveLr = warmSmartDrill(userId); readyRc(); }, SETTLE_MS);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
      leaveLr?.();
      leaveRc?.();
    };
  }, [userId, hasAccess]);

  return useCallback((route: string): string | null => {
    if (userId && isRcSmartDrillRoute(route)) {
      if (opened.current) return null;
      const player = openReadyRcSmartDrill(userId, new URLSearchParams(route.split('?')[1]),
        rcSmartDrillTiming(userId, { defaultTimingMode, profileTimingMode, profileTimingStatus }));
      if (player) { opened.current = true; return player; }
      startRcSmartDrillReads(userId);
    }
    const smart = smartDrillRoute(route);
    if (userId && smart) startSmartDrillReads(userId, engine, { pressed: true, resuming: smart.resuming });
    return route;
  }, [userId, engine, defaultTimingMode, profileTimingMode, profileTimingStatus]);
}
