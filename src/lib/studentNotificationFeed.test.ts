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
    const message = { ...alert, id: "m", link: "/inbox/thread", type: "message" as const };
    const rows = studentFeed([alert, { ...alert, id: "b" }, message], [note]);
    expect(rows.map(n => n.id)).toEqual(["a", "m"]);
    expect(rows[0].title).toBe(note.title);
    expect(groupFeed(rows).map(g => g.label)).toEqual(["My Notes", "Messages"]);
  });
  it("resolves homework links by source ID, not classroom item ID", () => {
    const homework = { ...alert, link: "/classroom/" + id + "?from=bell" };
    const item = { ...note, id: "different-item", type: "homework", source_table: "homework_assignments", source_id: id };
    expect(studentFeed([homework, { ...homework, id: "duplicate" }], [item])).toEqual([
      expect.objectContaining({ id: "a", title: note.title, section: "Assignments" }),
    ]);
    expect(studentFeed([homework], [{ ...note, source_id: id, source_table: "activities" }])).toEqual([]);
    expect(studentFeed([homework], [{ ...item, status: "archived" }])).toEqual([]);
    expect(studentFeed([homework], [{ ...item, visible_to_student: false }])).toEqual([]);
    expect(studentFeed([homework], [])).toEqual([]);
  });
  it("omits finished drill attempts without hiding notes already opened", () => {
    const finished = { ...note, status: "completed" };
    expect(studentFeed([alert], [{ ...finished, type: "drill" }])).toEqual([]);
    expect(studentFeed([alert], [finished])[0].title).toBe(note.title);
  });
  it("filters archived recap messages and locked work", () => {
    expect(studentFeed([{ ...alert, type: "message" }], [{ ...note, status: "archived" }])).toEqual([]);
    expect(studentFeed([alert], [{ ...note, unlock_at: "2099-01-01" }])).toEqual([]);
  });
  it("resolves a single drill within a mixed group", () => {
    const row = { ...alert, link: "/guided/old", assignment_group_id: "batch",
      assignmentIdentity: { sourceId: "old", sourceTable: "drills", issuance: 1 } };
    const work = { ...note, notification_group_id: "batch", source_table: "drills" };
    expect(studentFeed([row], [{ ...work, source_id: "old", status: "archived" },
      { ...work, id: "new", source_id: "new" }])).toEqual([]);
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
