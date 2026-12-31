import type { Notification } from "@/hooks/useNotifications";
import { archiveNoteType } from "./myWorkNotesNavigation";

export type WorkItem = {
  id: string;
  title: string;
  type: string;
  status: string;
  visible_to_student: boolean;
  source_id?: string | null;
  source_table?: string | null;
  unlock_at?: string | null;
  notification_group_id: string | null;
};

export function itemId(n: Notification) {
  if (n.type !== "assignment" && n.type !== "message") return;
  return n.link?.match(/^\/classroom\/item\/([\da-f-]{36})(?:[/?#]|$)/i)?.[1];
}

export function homeworkId(n: Notification) {
  if (n.type !== "assignment" && n.type !== "message") return;
  return n.link?.match(/^\/classroom\/([\da-f-]{36})(?:[/?#]|$)/i)?.[1];
}

// A delivery may point directly to a note or to a guided activity.
export function studentFeed(rows: Notification[], items: WorkItem[]) {
  const byId = new Map(items.map(item => [item.id, item]));
  const seen = new Set<string>();
  return rows.flatMap((row): Notification[] => {
    if (row.assignment_superseded_at) return [];
    const id = itemId(row);
    const homework = homeworkId(row);
    if (!id && !homework && row.type !== "assignment" && !row.assignment_group_id) return [row];
    const group = row.assignment_group_id;
    const candidates = id ? [byId.get(id)].filter((item): item is WorkItem => !!item)
      : homework ? items.filter(item => item.source_table === "homework_assignments" && item.source_id === homework)
      : group ? items.filter(item => item.notification_group_id === group) : [];
    const identity = row.assignmentIdentity;
    const matched = !id && !homework && identity ? candidates.filter(item =>
      item.source_table === identity.sourceTable && item.source_id === identity.sourceId) : [];
    const targets = matched.length ? matched : candidates;
    const active = targets.filter(item => item.visible_to_student &&
      !["archived", "draft", "revoked", "hidden", "cancelled", "inactive", "abandoned"].includes(item.status) &&
      (item.status !== "completed" || !!archiveNoteType(item.type)) &&
      (!item.unlock_at || Date.parse(item.unlock_at) <= Date.now()));
    if ((id || homework || candidates.length) && !active.length) return [];
    const item = targets.length === 1 ? active[0] : undefined;
    const key = id || (homework ? "homework_assignments:" + homework : undefined) || (identity
      ? [identity.sourceTable, identity.sourceId, identity.issuance].join(":")
      : group && group + ":" + (row.link || ""));
    if (key && seen.has(key)) return [];
    if (key) seen.add(key);
    const title = item?.title.trim() || row.title.replace(/^new assignment:\s*/i, "").trim();
    const label = /^new assignments?$/i.test(title) || !title
      ? active.length ? active.slice(0, 2).map(work => work.title).join(", ") + (active.length > 2 ? " +" + (active.length - 2) : "") : "Review assigned work"
      : title;
    return [{
      ...row, title: label,
      body: row.body?.trim() === label ? null : row.body,
      section: active.length && active.every(work => archiveNoteType(work.type)) ? "My Notes" : "Assignments",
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
