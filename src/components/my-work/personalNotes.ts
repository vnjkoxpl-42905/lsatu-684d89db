import type { JournalPage } from "@/lib/journalService";
import { noteBodyToText } from "./studentNoteText";

export const personalNotesPath = "/my-work/notes?view=mine";
export const personalNotePath = (id: string) => personalNotesPath + "&note=" + encodeURIComponent(id);

// Only retain destinations a student can revisit without launching a run or exposing a query.
const sources = new Map([
  ["/classroom", "Home"],
  ["/practice/drills", "Practice"],
  ["/practice/drills?section=lr", "Logical Reasoning"],
  ["/practice/drills?section=rc", "Reading Comprehension"],
  ["/my-work/to-do", "My Work"],
  ["/my-work/completed", "Completed work"],
  ["/review/analytics", "Analytics"],
  ["/schedule", "Schedule"],
  ["/inbox", "Messages"],
]);

export function quickNoteSource(path: unknown) {
  if (typeof path !== "string") return;
  const [pathname, search] = path.split("?");
  const section = pathname === "/practice/drills" ? new URLSearchParams(search).get("section") : null;
  const href = section === "lr" || section === "rc" ? pathname + "?section=" + section : pathname;
  const label = sources.get(href);
  return label ? { label, href } : undefined;
}

export function noteContext(page: JournalPage) {
  const props = page.properties;
  const quick = props?.origin === "my_work_note" && (props.quickNote === true || typeof props.source === "string");
  const source = quick ? quickNoteSource(props.source) : undefined;
  return { quick, source, detail: quick ? ["Quick note", source?.label].filter(Boolean).join(" · ") : "" };
}

// Query results are immutable. Reuse the text while typing, and let replaced pages be collected.
const indexedText = new WeakMap<JournalPage, string>();
export function noteSearchText(page: JournalPage) {
  const cached = indexedText.get(page);
  if (cached !== undefined) return cached;
  const text = [page.title, noteContext(page).detail, page.body && noteBodyToText(page.body)].join(" ").toLowerCase();
  indexedText.set(page, text);
  return text;
}
