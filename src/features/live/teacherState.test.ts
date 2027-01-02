import { describe, expect, it } from "vitest";
import { activeLiveId, canActOnQuestion, explanationsFor } from "./teacherState";
import { freshItem } from "./model";

describe("teacher session state", () => {
  it("reopens the newest session that is still active and ignores ended rows", () => {
    expect(activeLiveId([
      { id: "ended", status: "ended", created_at: "3", joined_at: null, ended_at: "4" },
      { id: "live", status: "live", created_at: "2", joined_at: "3", ended_at: null },
      { id: "waiting", status: "waiting", created_at: "1", joined_at: null, ended_at: null },
    ])).toBe("live");
    expect(activeLiveId([])).toBeNull();
    expect(activeLiveId([{ id: "saved", status: "ended", created_at: "3", joined_at: "4", ended_at: "5" }])).toBeNull();
  });

  it("allows question controls only when a question is uncovered", () => {
    const item = freshItem("q1");
    expect(canActOnQuestion(item, false)).toBe(true);
    expect(canActOnQuestion(item, true)).toBe(false);
    expect(canActOnQuestion({ ...item, sent: true }, false)).toBe(true);
    expect(canActOnQuestion(null, false)).toBe(false);
  });

  it("sends only the current question's authored choice notes with their verdict", () => {
    const notes = { A: { note: "A assumes a cause." }, B: { note: "B is the supported answer." }, C: { note: null }, D: { note: "D adds a new claim." }, E: { note: null } };
    expect(explanationsFor(notes, "B")).toEqual({
      A: { verdict: "incorrect", whyIncorrect: "A assumes a cause." },
      B: { verdict: "correct", whyCorrect: "B is the supported answer." },
      C: { verdict: "incorrect" },
      D: { verdict: "incorrect", whyIncorrect: "D adds a new claim." },
      E: { verdict: "incorrect" },
    });
    expect(explanationsFor(notes, undefined)).toBeUndefined();
  });
});
