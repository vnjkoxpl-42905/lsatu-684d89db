export const SECTION_EVENT_LIMIT = 2_000;

export type SectionEventAction =
  | { k: 'visit' | 'flag' | 'unflag'; q: string }
  | { k: 'pick' | 'cross' | 'uncross'; q: string; v: string };

export type SectionEvent = (SectionEventAction & { t: number }) | { t: number; k: 'truncated' };

function isSectionEventAction(value: Record<string, unknown>): value is SectionEventAction {
  if (typeof value.q !== 'string' || !value.q.trim()) return false;
  switch (value.k) {
    case 'visit':
    case 'flag':
    case 'unflag':
      return !('v' in value);
    case 'pick':
    case 'cross':
    case 'uncross':
      return typeof value.v === 'string' && /^[A-E]$/.test(value.v);
    default:
      return false;
  }
}

/** Append synchronously without copying the log or delaying the runner's own update. */
export function recordSectionEvent(
  events: SectionEvent[],
  action: SectionEventAction,
  elapsedMs: number,
): void {
  const last = events[events.length - 1];
  if (events.length >= SECTION_EVENT_LIMIT || last?.k === 'truncated' || !isSectionEventAction(action)) return;

  const elapsed = Math.floor(elapsedMs);
  const t = Math.max(last?.t ?? 0, Number.isSafeInteger(elapsed) ? elapsed : 0);
  // Reserve the last slot so truncation never rewrites a committed prefix.
  events.push(events.length === SECTION_EVENT_LIMIT - 1 ? { t, k: 'truncated' } : { t, ...action });
}

/** Restore a complete log, or treat a missing or invalid log as unrecorded. */
export function toSectionEventLog(value: unknown): SectionEvent[] | undefined {
  if (!Array.isArray(value) || value.length > SECTION_EVENT_LIMIT) return undefined;
  let previous = 0;
  for (let index = 0; index < value.length; index += 1) {
    const event: unknown = value[index];
    if (typeof event !== 'object' || event === null || Array.isArray(event)) return undefined;
    const row = event as Record<string, unknown>;
    if (typeof row.t !== 'number' || !Number.isSafeInteger(row.t) || row.t < previous) return undefined;
    previous = row.t;
    if (row.k === 'truncated') {
      if (Object.keys(row).length !== 2 || index !== SECTION_EVENT_LIMIT - 1) return undefined;
    } else {
      if (index === SECTION_EVENT_LIMIT - 1 || !isSectionEventAction(row)) return undefined;
      if (Object.keys(row).length !== ('v' in row ? 4 : 3)) return undefined;
    }
  }
  return value as SectionEvent[];
}
