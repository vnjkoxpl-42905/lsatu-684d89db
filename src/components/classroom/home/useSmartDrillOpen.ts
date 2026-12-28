import { useCallback, useEffect } from 'react';
import { useAdaptiveEngine } from '@/contexts/AdaptiveEngineContext';
import { startRcSmartDrillReads, startsRcSmartDrill, warmRcSmartDrill } from '@/features/rc/lib/rcSmartDrillOpen';
import { startSmartDrillReads, warmSmartDrill } from '@/lib/smartDrillOpen';

/** Home's own reads go first. */
const SETTLE_MS = 1000;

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
 * Has both Smart Drills ready while a student looks at Home, and starts their
 * account reads on the press instead of after the drill page arrives.
 */
export function useSmartDrillOpen(userId: string | undefined, hasAccess: boolean) {
  const engine = useAdaptiveEngine();

  useEffect(() => {
    if (!userId || !hasAccess) return;
    // A student who asked their browser to save data pays for a drill only by opening one.
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    let done: (() => void) | undefined;
    const timer = window.setTimeout(() => { done = warmSmartDrill(userId); warmRcSmartDrill(); }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      done?.();
    };
  }, [userId, hasAccess]);

  return useCallback((route: string) => {
    if (userId && isRcSmartDrillRoute(route)) startRcSmartDrillReads(userId, { pressed: true });
    const smart = smartDrillRoute(route);
    if (userId && smart) startSmartDrillReads(userId, engine, { pressed: true, resuming: smart.resuming });
  }, [userId, engine]);
}
