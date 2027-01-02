import { describe, expect, it } from "vitest";
import { keepExample, lineUpStorageKey, moveLineup, readExamples, readLineup, writeLineup } from "./teacherStorage";

const store = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); }, clear: () => values.clear(), key: (i: number) => [...values.keys()][i] ?? null, get length() { return values.size; } } as Storage;
};

describe("teacher session storage", () => {
  it("scopes a prepared lineup to both teacher and student and keeps its order", () => {
    const storage = store(), key = lineUpStorageKey("teacher-a", "student-a");
    expect(key).not.toBe(lineUpStorageKey("teacher-a", "student-b"));
    expect(writeLineup(storage, key, ["q1", "card:x", "q2"])).toBe(true);
    expect(readLineup(storage, key)).toEqual(["q1", "card:x", "q2"]);
    expect(moveLineup(["q1", "q2", "q3"], 1, -1)).toEqual(["q2", "q1", "q3"]);
  });
  it("keeps a long line-up intact and reports when storage is unavailable", () => {
    const storage = store(), queue = Array.from({ length: 112 }, (_, i) => "q" + i);
    expect(writeLineup(storage, "long", queue)).toBe(true);
    expect(readLineup(storage, "long")).toEqual(queue);
    const blocked = { getItem: () => { throw Error("denied"); }, setItem: () => { throw Error("denied"); } };
    expect(readLineup(blocked, "blocked")).toEqual([]);
    expect(writeLineup(blocked, "blocked", queue)).toBe(false);
    expect(keepExample(blocked, "blocked", "draft")).toBe(false);
  });
  it("keeps only teacher example text and recovers from invalid storage", () => {
    const storage = store();
    expect(readLineup(storage, "missing")).toEqual([]);
    expect(keepExample(storage, "teacher-only", "  Example text  ", 100)).toBe(true);
    expect(readExamples(storage, "teacher-only").map((item) => [item.text, item.savedAt])).toEqual([["Example text", 100]]);
    expect(readExamples(storage, "another-teacher")).toEqual([]);
  });
});
