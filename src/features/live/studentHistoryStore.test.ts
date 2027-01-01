import { beforeEach, describe, expect, it } from "vitest";
import { recentLiveSessions, rememberLiveSession } from "./studentHistoryStore";
const a = "11111111-1111-4111-8111-111111111111", b = "22222222-2222-4222-8222-222222222222";
beforeEach(() => localStorage.clear());
describe("student live history storage", () => {
  it("stores only recent IDs and join times under the signed-in account", () => {
    rememberLiveSession("student-a", a, 100); rememberLiveSession("student-a", b, 200);
    expect(recentLiveSessions("student-a")).toEqual([{ id: b, joinedAt: 200 }, { id: a, joinedAt: 100 }]);
    expect(recentLiveSessions("student-b")).toEqual([]);
    expect(localStorage.getItem("lsatu_live_history_ids:student-a")).toBe(JSON.stringify([{ id: b, joinedAt: 200 }, { id: a, joinedAt: 100 }]));
  });
  it("preserves the first join time, deduplicates and caps IDs", () => {
    rememberLiveSession("student-a", a, 100); rememberLiveSession("student-a", a, 900);
    expect(recentLiveSessions("student-a")).toEqual([{ id: a, joinedAt: 100 }]);
    for (let i = 0; i < 25; i++) rememberLiveSession("student-a", `${String(i).padStart(8, "0")}-1111-4111-8111-111111111111`, i);
    expect(recentLiveSessions("student-a")).toHaveLength(20);
  });
  it("reads older ID-only storage and ignores malformed values", () => {
    localStorage.setItem("lsatu_live_history_ids:student-a", JSON.stringify([a, "bad", null]));
    expect(recentLiveSessions("student-a")).toEqual([{ id: a, joinedAt: null }]);
    localStorage.setItem("lsatu_live_history_ids:student-a", "{bad");
    expect(recentLiveSessions("student-a")).toEqual([]);
  });
});
