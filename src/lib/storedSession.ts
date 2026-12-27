/**
 * Whether this browser holds a saved sign-in. Only for choosing which screen to draw while the real
 * answer loads: the token may have expired, so nothing may be unlocked on it.
 * index.html repeats this test before the app loads.
 */
export function hasStoredSession(): boolean {
  try {
    return Object.keys(localStorage).some((key) => /^sb-.+-auth-token$/.test(key));
  } catch {
    return false;
  }
}
