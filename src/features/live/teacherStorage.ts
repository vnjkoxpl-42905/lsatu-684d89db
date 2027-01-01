export interface ExampleTemplate { id: string; text: string; savedAt: number }

export const lineUpStorageKey = (teacherId: string, studentId: string) => `lsatu-live-lineup:${teacherId}:${studentId}`;
export const exampleStorageKey = (teacherId: string) => `lsatu-live-examples:${teacherId}`;

export function readLineup(storage: Storage, key: string): string[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(key) ?? "[]");
    return Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === "string" && item.length < 300))].slice(0, 100) : [];
  } catch { return []; }
}

export function writeLineup(storage: Storage, key: string, queue: string[]) {
  try { storage.setItem(key, JSON.stringify([...new Set(queue)].slice(0, 100))); return true; }
  catch { return false; }
}

export function moveLineup(queue: string[], index: number, by: -1 | 1) {
  const target = index + by;
  if (index < 0 || index >= queue.length || target < 0 || target >= queue.length) return queue;
  const next = [...queue]; [next[index], next[target]] = [next[target], next[index]]; return next;
}

export function readExamples(storage: Storage, key: string): ExampleTemplate[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(key) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is ExampleTemplate => !!item && typeof item.id === "string" && typeof item.text === "string" && typeof item.savedAt === "number").slice(0, 100);
  } catch { return []; }
}

/** Saves teacher-authored text alone. Session replies and student ids are never passed here. */
export function keepExample(storage: Storage, key: string, text: string, savedAt = Date.now()) {
  const clean = text.trim();
  if (!clean) return false;
  const items = readExamples(storage, key);
  const next = [{ id: crypto.randomUUID(), text: clean.slice(0, 2000), savedAt }, ...items.filter((item) => item.text !== clean)].slice(0, 100);
  try { storage.setItem(key, JSON.stringify(next)); return true; } catch { return false; }
}

