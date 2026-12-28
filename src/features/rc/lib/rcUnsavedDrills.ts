/**
 * Drills that are on screen while their row is still on its way to the account.
 *
 * RC Smart Drill shows its passage before the save has come back. Everything
 * that reads or writes a drill's row waits here first, so no answer, clock,
 * flag or note can reach the account ahead of the drill it belongs to.
 *
 * A save that failed is sent again by the next thing that needs the row. The
 * save must therefore be safe to repeat.
 */
type Unsaved = { save: () => Promise<void>; running: Promise<void> | null };
const unsaved = new Map<string, Unsaved>();

/** Null when the drill is not waiting on a save, which is every drill but one just opened. */
export function rcDrillSaved(id: string): Promise<void> | null {
  const drill = unsaved.get(id);
  if (!drill) return null;
  drill.running ??= drill.save().then(
    () => { if (unsaved.get(id) === drill) unsaved.delete(id); },
    (error) => { drill.running = null; throw error; },
  );
  return drill.running;
}

export function saveRcDrillBehind(id: string, save: () => Promise<void>): void {
  unsaved.set(id, { save, running: null });
  // The player reports a failure. This only keeps it from going unhandled.
  rcDrillSaved(id)?.catch(() => undefined);
}

/** A save on its way right now, as opposed to one that failed and is waiting to be sent again. */
export function isRcDrillSaving(id: string): boolean {
  return !!unsaved.get(id)?.running;
}

/** Test hook. */
export function forgetUnsavedRcDrills(): void {
  unsaved.clear();
}
