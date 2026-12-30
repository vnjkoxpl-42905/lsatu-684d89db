import type { Notification } from "@/hooks/useNotifications";
import { archiveNoteType } from "./myWorkNotesNavigation";

export type WorkItem = {
  id: string;
  title: string;
  type: string;
  status: string;
  visible_to_student: boolean;
  notification_group_id: string | null;
};

export function itemId(n: Notification) {
  if (n.type !== "assignment") return;
  return n.link?.match(/^\/(?:classroom\/item|classroom)\/([\da-f-]{36})(?:[/?#]|$)/i)?.[1];
}

// A delivery may point directly to a note or to a guided activity.
export function studentFeed(rows: Notification[], items: WorkItem[]) {
  const byId = new Map(items.map(item => [item.id, item]));
  const seen = new Set<string>();
  return rows.flatMap((row): Notification[] => {
    if (row.type !== "assignment") return [row];
    if (row.assignment_superseded_at) return [];
    const id = itemId(row);
    const group = row.assignment_group_id;
    const candidates = id ? [byId.get(id)].filter((item): item is WorkItem => !!item)
      : group ? items.filter(item => item.notification_group_id === group) : [];
    const active = candidates.filter(item => item.status !== "archived" && item.visible_to_student);
    if ((id || candidates.length) && !active.length) return [];
    const item = active.length === 1 ? active[0] : undefined;
    const key = id || (group && row.link ? group + ":" + row.link : undefined);
    if (key && seen.has(key)) return [];
    if (key) seen.add(key);
    const title = item?.title.trim() || row.title.replace(/^new assignment:\s*/i, "").trim();
    const label = /^new assignment$/i.test(title) || !title
      ? active.length ? active.map(work => work.title).join(", ") : "Review assigned work"
      : title;
    return [{
      ...row, title: label,
      body: row.body?.trim() === label ? null : row.body,
      section: item && archiveNoteType(item.type) ? "My Notes" : "Assignments",
    }];
  });
}

export function groupFeed(rows: Notification[]) {
  const groups = new Map<string, Notification[]>();
  for (const row of rows) {
    const label = row.section || (row.type === "message" ? "Messages" : row.type === "assignment" ? "Assignments" : "Updates");
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(row);
  }
  return Array.from(groups, ([label, entries]) => ({ label, entries }));
}
