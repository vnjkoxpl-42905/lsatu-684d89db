// Browsers can deny access to the storage property before a read or write begins.
export const teacherStorage = {
  getItem: (key: string) => localStorage.getItem(key),
  setItem: (key: string, value: string) => localStorage.setItem(key, value),
};
type Store = Pick<Storage, "getItem" | "setItem">;

export interface ExampleTemplate { id: string; text: string; savedAt: number }

export const lineUpStorageKey = (teacherId: string, studentId: string) => `lsatu-live-lineup:${teacherId}:${studentId}`;
export const exampleStorageKey = (teacherId: string) => `lsatu-live-examples:${teacherId}`;

export function readLineup(storage: Store, key: string): string[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(key) ?? "[]");
    return Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === "string" && item.length < 300))] : [];
  } catch { return []; }
}

export function writeLineup(storage: Store, key: string, queue: string[]) {
  try { storage.setItem(key, JSON.stringify([...new Set(queue)])); return true; }
  catch { return false; }
}

export function moveLineup(queue: string[], index: number, by: -1 | 1) {
  const target = index + by;
  if (index < 0 || index >= queue.length || target < 0 || target >= queue.length) return queue;
  const next = [...queue]; [next[index], next[target]] = [next[target], next[index]]; return next;
}

export function readExamples(storage: Store, key: string): ExampleTemplate[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(key) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is ExampleTemplate => !!item && typeof item.id === "string" && typeof item.text === "string" && typeof item.savedAt === "number");
  } catch { return []; }
}

/** Saves teacher-authored text alone. Session replies and student ids are never passed here. */
export function keepExample(storage: Store, key: string, text: string, savedAt = Date.now()) {
  const clean = text.trim();
  if (!clean) return false;
  const items = readExamples(storage, key);
  const next = [{ id: crypto.randomUUID(), text: clean, savedAt }, ...items.filter((item) => item.text !== clean)];
  try { storage.setItem(key, JSON.stringify(next)); return true; } catch { return false; }
}

