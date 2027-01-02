import type { LiveSessionRow } from "./api";

// Enable only after the separate 0065 proposal has been approved and applied.
export const accountHistoryEnabled = false;
const LIMIT = 20;
const keyFor = (userId: string) => `lsatu_live_history_ids:${userId}`;
export interface RecentLiveSession { id: string; joinedAt: number | null }
const validId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);

/** Keep recent IDs and join times only. Every review reloads the record through the owner-scoped RPC. */
export function rememberLiveSession(userId: string, sessionId: string, joinedAt = Date.now()) {
  try {
    const key = keyFor(userId), previous = JSON.parse(localStorage.getItem(key) ?? "[]");
    const entries: RecentLiveSession[] = Array.isArray(previous) ? previous.flatMap((value): RecentLiveSession[] => {
      if (validId(value)) return [{ id: value, joinedAt: null }];
      if (value && validId(value.id)) return [{ id: value.id, joinedAt: Number.isFinite(value.joinedAt) ? value.joinedAt : null }];
      return [];
    }) : [];
    const already = entries.find((entry) => entry.id === sessionId);
    localStorage.setItem(key, JSON.stringify([{ id: sessionId, joinedAt: already?.joinedAt ?? joinedAt }, ...entries.filter((entry) => entry.id !== sessionId)].slice(0, LIMIT)));
  } catch { /* Storage may be unavailable. The live session itself remains unaffected. */ }
}

/** Keep the current browser's just-ended session until the account index catches up. */
export function mergeLiveHistory(local: RecentLiveSession[], remote: LiveSessionRow[] = []) {
  const byId = new Map(local.map((entry) => [entry.id, entry]));
  for (const row of remote) {
    if (!validId(row.id) || row.status !== "ended" || !row.joined_at) continue;
    const joinedAt = Date.parse(row.joined_at);
    if (Number.isFinite(joinedAt)) byId.set(row.id, { id: row.id, joinedAt });
  }
  return [...byId.values()].sort((a, b) => (b.joinedAt ?? 0) - (a.joinedAt ?? 0));
}

export function recentLiveSessions(userId: string): RecentLiveSession[] {
  try {
    const value = JSON.parse(localStorage.getItem(keyFor(userId)) ?? "[]");
    return Array.isArray(value) ? value.flatMap((entry): RecentLiveSession[] => {
      if (validId(entry)) return [{ id: entry, joinedAt: null }];
      if (entry && validId(entry.id)) return [{ id: entry.id, joinedAt: Number.isFinite(entry.joinedAt) ? entry.joinedAt : null }];
      return [];
    }).slice(0, LIMIT) : [];
  } catch { return []; }
}
