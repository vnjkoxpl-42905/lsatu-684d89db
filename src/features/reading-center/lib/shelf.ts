import type { SectionGradeStub } from "@/features/activity-centre/api/types";
import { STATUS_LABEL, formatDuration, type HistoryEntry } from "../rc-recall/lib/history";
import { sectionLabel } from "../rc-recall/lib/sections";
import { SHELF_SIZE, recallCoverage, recordedTime, type RecentReadingActivity } from "./dashboard";
import { RC_RECALL_PATH } from "./routes";
import { effectiveWpm } from "./timing";
import type { ReadingSession } from "./types";

export type ShelfActivity = "LR Training" | "RC Training" | "Speed Reading";

/** One piece of saved work, as a book: what it is, where it opens and only the figures that were recorded for it. */
export interface ShelfBook {
  id: string;
  title: string;
  activity: ShelfActivity;
  date: string;
  status: string;
  action: string;
  to: string;
  unfinished: boolean;
  lead: { value: string; label: string };
  facts: { label: string; value: string }[];
}

const time = (value: string | null | undefined) => (value ? Date.parse(value) || 0 : 0);

const longDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const dayAndMonth = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

export function dateLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Saved activity" : longDate.format(date);
}

const shortDate = (value: string) => (time(value) ? dayAndMonth.format(new Date(value)) : "Saved");

export function lrBooks(recent: RecentReadingActivity[], grades: SectionGradeStub[]): ShelfBook[] {
  return recent.map((item) => {
    const grade = grades
      .filter((g) => `lr-${g.assignment_id}` === item.id)
      .sort((a, b) => b.attempt_no - a.attempt_no || time(b.graded_at) - time(a.graded_at))[0];
    const coverage = grade ? recallCoverage(grade) : null;
    const seconds = grade?.section?.total_seconds;
    const unfinished = item.action === "Resume";
    const facts = unfinished ? [] : [{ label: "Completed", value: dateLabel(item.date) }];
    if (typeof seconds === "number" && seconds > 0) facts.push({ label: "Practice time", value: recordedTime(seconds) });
    return {
      ...item, facts, unfinished,
      status: unfinished ? "In progress" : "Completed",
      lead: coverage !== null ? { value: `${coverage}%`, label: "of the detail recalled" }
        : unfinished ? { value: shortDate(item.date), label: "section started" } : { value: "Done", label: "not graded yet" },
    };
  });
}

export function speedBooks(recent: RecentReadingActivity[], sessions: ReadingSession[]): ShelfBook[] {
  return recent.map((item) => {
    const own = [...new Map(sessions.filter((s) => `speed-${s.passage_id}` === item.id).map((s) => [s.id, s])).values()]
      .filter((s) => s.active_ms > 0 && s.words_read > 0)
      .sort((a, b) => time(b.ended_at) - time(a.ended_at));
    const unfinished = item.action === "Resume";
    const facts = own.length ? [{ label: "Last opened", value: dateLabel(item.date) }] : [];
    if (own.length) {
      facts.push({ label: "Reading time", value: recordedTime(own.reduce((n, s) => n + s.active_ms, 0) / 1000) });
      facts.push({ label: own.length === 1 ? "Session" : "Sessions", value: String(own.length) });
    }
    return {
      ...item, facts, unfinished,
      status: unfinished ? "In progress" : "Finished",
      lead: own.length ? { value: String(effectiveWpm(own[0].words_read, own[0].active_ms)), label: "words per minute, latest session" }
        : unfinished ? { value: shortDate(item.date), label: "last opened" } : { value: "Read", label: "no pace recorded" },
    };
  });
}

/** RC Training recall is self-checked, so a book here shows time and state and never a score. */
export function rcBooks(entries: HistoryEntry[]): ShelfBook[] {
  return [...entries]
    .sort((a, b) => time(b.attempt.finished_at ?? b.attempt.started_at) - time(a.attempt.finished_at ?? a.attempt.started_at))
    .slice(0, SHELF_SIZE)
    .map(({ attempt, status, resumable }) => {
      const seconds = attempt.finished_at ? attempt.elapsed_seconds : null;
      const date = attempt.finished_at ?? attempt.started_at;
      return {
        id: `rc-${attempt.id}`,
        title: sectionLabel({ preptest: attempt.preptest, section: attempt.section }),
        activity: "RC Training" as const,
        date, status: STATUS_LABEL[status],
        action: resumable ? "Resume" : "See your attempts",
        to: `${RC_RECALL_PATH}#rc-recall-history`,
        unfinished: resumable,
        lead: seconds ? { value: formatDuration(seconds), label: "practice time" } : { value: shortDate(date), label: attempt.finished_at ? "attempt finished" : "attempt started" },
        facts: [
          ...(seconds ? [{ label: "Finished", value: dateLabel(date) }] : []),
          { label: "Passages", value: String(attempt.passage_ids.length) },
        ],
      };
    });
}

/** The book to open first: the newest unfinished work, or the newest work when nothing is unfinished. */
export function openingBook(books: ShelfBook[]): ShelfBook | null {
  const newest = [...books].sort((a, b) => time(b.date) - time(a.date));
  return newest.find((b) => b.unfinished) ?? newest[0] ?? null;
}

/** What to offer beside the open book: unfinished work first, then the newest of each activity, then the rest. */
export function nextBooks(books: ShelfBook[], openId: string | null, count = 3): ShelfBook[] {
  const newest = [...books].sort((a, b) => time(b.date) - time(a.date));
  const first = newest.filter((b, i) => newest.findIndex((other) => other.activity === b.activity) === i);
  return [...new Set([...newest.filter((b) => b.unfinished), ...first, ...newest])].filter((b) => b.id !== openId).slice(0, count);
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * The top of a chart's scale. One extreme session used to flatten every other
 * point, so a rare value more than twice the median sits above the scale and is
 * labelled there. It is never dropped, and `above` says which points it is.
 */
export function chartScale(values: number[], fixedTop?: number): { top: number; above: number[] } {
  if (fixedTop) return { top: fixedTop, above: [] };
  const limit = median(values) * 2;
  const high = values.flatMap((v, i) => (v > limit ? [i] : []));
  const above = values.length >= 5 && high.length > 0 && high.length <= values.length / 5 ? high : [];
  const most = Math.max(1, ...values.filter((_, i) => !above.includes(i)));
  const step = [1, 2, 5].flatMap((n) => [0.1, 1, 10, 100, 1000, 10000].map((m) => n * m)).sort((a, b) => a - b).find((n) => n * 4 >= most * 1.08) ?? most;
  return { top: Math.ceil((most * 1.08) / step) * step, above };
}

/** A title short enough for two lines on a spine, cut between words. The full title is always the book's name. */
export function spineTitle(title: string, room = 32): string {
  if (title.length <= room) return title;
  const cut = title.slice(0, room), space = cut.lastIndexOf(" ");
  return `${(space > room / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, "")}…`;
}
