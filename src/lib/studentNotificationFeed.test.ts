import { describe, expect, it } from "vitest";
import { groupFeed, studentFeed } from "./studentNotificationFeed";
import type { Notification } from "@/hooks/useNotifications";

const id = "00000000-0000-4000-8000-000000000001";
const note = { id, type: "note", title: "Three ways to describe a flaw", status: "assigned",
  visible_to_student: true, notification_group_id: null };
const alert: Notification = { id: "a", user_id: "student", title: "New assignment", body: null,
  type: "assignment", read: false, created_at: "2026-12-30", link: "/classroom/item/" + id };

describe("student bell", () => {
  it("uses the actual note title once and leaves messages separate", () => {
    const message = { ...alert, id: "m", type: "message" as const };
    const rows = studentFeed([alert, { ...alert, id: "b" }, message], [note]);
    expect(rows.map(n => n.id)).toEqual(["a", "m"]);
    expect(rows[0].title).toBe(note.title);
    expect(groupFeed(rows).map(g => g.label)).toEqual(["My Notes", "Messages"]);
  });
  it("removes archived, hidden, missing and superseded alerts", () => {
    expect(studentFeed([alert], [{ ...note, status: "archived" }])).toEqual([]);
    expect(studentFeed([alert], [{ ...note, visible_to_student: false }])).toEqual([]);
    expect(studentFeed([alert], [])).toEqual([]);
    expect(studentFeed([{ ...alert, assignment_superseded_at: "2026-12-31" }], [note])).toEqual([]);
  });
  it("keeps distinct drills in a batch and removes an archived batch", () => {
    const drills = ["a", "b"].map(key => ({ ...alert, id: key, link: "/guided/" + key,
      assignment_group_id: "batch", title: "New assignment: Drill " + key }));
    const items = drills.map(row => ({ ...note, id: row.id, type: "drill", notification_group_id: "batch" }));
    expect(studentFeed(drills, items).map(n => n.title)).toEqual(["Drill a", "Drill b"]);
    expect(studentFeed(drills, items.map(i => ({ ...i, status: "archived" })))).toEqual([]);
  });
});
