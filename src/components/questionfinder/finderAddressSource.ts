import type { FinderAddressIndex } from "./useFinderAddressIndex";

/**
 * The addresses, and only the addresses.
 *
 * Built by scripts/build-finder-address-index.mjs. This exists so the three
 * dropdowns can be populated and usable the instant Home paints: the real banks
 * are ~700 KB and `useQuestionFinderBanks` refuses to touch them until the
 * search panel is actually opened, which is a rule worth keeping. Picking an
 * address here routes into the bank, and the bank loads then.
 */
let cached: Promise<FinderAddressIndex> | null = null;

export function loadFinderAddressIndex(): Promise<FinderAddressIndex> {
  if (!cached) {
    /* Promise.resolve().then, not a bare fetch(): under jsdom and any SSR pass
       `fetch` can be missing entirely, and a synchronous throw here would
       escape the caller's effect instead of landing in the catch below. */
    cached = Promise.resolve()
      .then(() => fetch("/data/finder-address-index.json"))
      .then((res) => {
        if (!res.ok) throw new Error(`finder address index ${res.status}`);
        return res.json() as Promise<FinderAddressIndex>;
      })
      .catch((err) => {
        cached = null; // let a later mount retry rather than caching the failure
        throw err;
      });
  }
  return cached;
}

/**
 * Fetch the addresses (16 KB on the wire) in the browser's spare time, so the
 * selectors are ready when the panel opens instead of saying "Loading…".
 * Returns its own cancel. Browsers without idle callbacks load on open.
 */
export function warmFinderAddressIndex(): (() => void) | undefined {
  if (cached || typeof window.requestIdleCallback !== "function") return undefined;
  const id = window.requestIdleCallback(() => { void loadFinderAddressIndex().catch(() => {}); }, { timeout: 4000 });
  return () => window.cancelIdleCallback(id);
}
