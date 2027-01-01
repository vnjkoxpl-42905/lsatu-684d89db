/**
 * Asks a question again and again without ever losing the newest answer. One
 * that fails is asked again within a second, not at the next slow check, and
 * an old answer that arrives late never replaces a newer one.
 */
export function lookout<T>(ask: () => Promise<T>, found: (answer: T) => void, enabled: () => boolean = () => true) {
  let asked = 0, failures = 0, gone = false, busy = false, again = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    if (gone || !enabled()) return;
    if (busy) { again = true; return; }
    clearTimeout(timer);
    const n = ++asked;
    busy = true;
    ask().then(
      (answer) => { if (!gone && n === asked) { failures = 0; found(answer); } },
      // A newer question is already out, so its answer decides.
      () => { if (!gone && n === asked && enabled()) timer = setTimeout(look, Math.min(8000, 500 * 2 ** failures++)); },
    ).finally(() => {
      busy = false;
      if (again) { again = false; look(); }
    });
  };
  return { look, stop: () => { gone = true; clearTimeout(timer); } };
}
export const livePollDelay = (healthy: boolean, waitingPage: boolean) => healthy ? 60_000 : waitingPage ? 7_500 : 20_000;
export const liveActiveFallbackMs = 10_000;
export const livePendingPollMs = 2_500;

