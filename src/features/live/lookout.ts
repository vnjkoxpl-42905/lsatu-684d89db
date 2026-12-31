/**
 * Asks a question again and again without ever losing the newest answer. One
 * that fails is asked again within a second, not at the next slow check, and
 * an old answer that arrives late never replaces a newer one.
 */
export function lookout<T>(ask: () => Promise<T>, found: (answer: T) => void) {
  let asked = 0, heard = 0, failures = 0, gone = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    if (gone) return;
    clearTimeout(timer);
    const n = ++asked;
    ask().then(
      (answer) => { if (gone || n < heard) return; heard = n; failures = 0; found(answer); },
      // A newer question is already out, so its answer decides.
      () => { if (!gone && n === asked) timer = setTimeout(look, Math.min(8000, 500 * 2 ** failures++)); },
    );
  };
  return { look, stop: () => { gone = true; clearTimeout(timer); } };
}
