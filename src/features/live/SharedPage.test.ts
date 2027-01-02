import { describe, expect, it } from "vitest";
import { pageId, shareablePage } from "./SharedPage";

const note = { id: "10000000-0000-4000-8000-000000000002", student_id: "s", type: "note", visible_to_student: true, title: "Lesson", status: "assigned", unlock_at: null };
describe("opening an existing page in Live", () => {
  it("accepts a note identity and never an external URL, an arbitrary path or an example", () => {
    expect(pageId("page:" + note.id)).toBe(note.id);
    for (const item of ["page:https://elsewhere.test", "page:/teacher", "page:" + note.id + "/x", "own:" + note.id]) expect(pageId(item)).toBeUndefined();
  });
  it("requires the same student, a teaching note and a released, visible item", () => {
    expect(shareablePage(note, "s")).toBe(true);
    for (const patch of [{ student_id: "other" }, { visible_to_student: false }, { type: "practice_test" }, { status: "draft" }, { status: "archived" }, { unlock_at: "2035-01-01" }, { unlock_at: "bad" }]) {
      expect(shareablePage({ ...note, ...patch }, "s", Date.parse("2027-01-01"))).toBe(false);
    }
  });
});
