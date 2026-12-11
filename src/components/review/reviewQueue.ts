import type { SittingPart, SittingQuestion } from "@/lib/sittingReview";

/** One question to review, with the section it sits in. */
export interface ReviewItem {
  /** Position of the section in the sitting. The `leg` a review link carries. */
  leg: number;
  part: SittingPart;
  q: SittingQuestion;
}

/** A section's place in the sitting, as review links count it. */
export const legOf = (part: SittingPart, index: number) => part.legIndex ?? index;

/** How a question is named in a link: the LR qid, or the bare RC question id. */
export const questionParam = (q: SittingQuestion) => (q.rc ? String(q.rc.questionId) : q.key);

/** A question's key on the page, unique across sections. */
export const rowKey = (leg: number, q: SittingQuestion) => `${leg}:${q.key}`;

export const sameItem = (a: ReviewItem, b: ReviewItem) => a.leg === b.leg && a.q.key === b.q.key;

/** Every question that can be opened, in the order sat. Sealed and unfinished sections have none to give. */
export function reviewQueue(parts: SittingPart[], onlyMissed: boolean): ReviewItem[] {
  return parts.flatMap((part, index) => (part.status === "released" && !part.unfinished
    ? part.questions.filter((q) => !onlyMissed || !q.correct).map((q) => ({ leg: legOf(part, index), part, q }))
    : []));
}

/** Why a section shows no questions, or null when it does. */
export function sealedNotice(part: SittingPart, self: boolean): string | null {
  if (part.status === "sealed") {
    return part.sealedReason === "practice-test"
      ? "Answers open once the whole PrepTest is finished."
      : `Answers open once ${self ? "your" : "the"} blind review of this section is done.`;
  }
  if (part.unfinished) return "This section was not finished.";
  return part.status === "missing" || !part.questions.length ? "This section has no saved answers to show." : null;
}

export interface MissedType { type: string; missed: number; total: number }

/**
 * Question types with a miss, most missed first, then the weaker rate. Answered
 * questions only: a blank says the clock ran out, not which type is weak. When
 * most were left blank there is no pattern to rank.
 */
export function missedTypes(items: ReviewItem[]): MissedType[] {
  const answered = items.filter(({ q }) => q.answer);
  if (answered.length * 2 < items.length) return [];
  const types = new Map<string, MissedType>();
  for (const { q } of answered) {
    if (!q.qtype) continue;
    const entry = types.get(q.qtype) ?? { type: q.qtype, missed: 0, total: 0 };
    entry.total += 1;
    if (!q.correct) entry.missed += 1;
    types.set(q.qtype, entry);
  }
  return [...types.values()].filter((t) => t.missed > 0)
    .sort((a, b) => b.missed - a.missed || a.total - b.total || a.type.localeCompare(b.type));
}

/**
 * Where the points went, in one line a student or a teacher can read. Null when
 * a section cannot be read yet, since the line would leave its questions out.
 */
export function sittingInsight(parts: SittingPart[]): string | null {
  if (!parts.length || parts.some((part) => sealedNotice(part, true))) return null;
  const items = reviewQueue(parts, false);
  const lost = items.filter(({ q }) => !q.correct);
  const blank = lost.filter(({ q }) => !q.answer).length;
  const missed = lost.length - blank;
  if (!lost.length) return "Every question right.";
  if (blank > missed) {
    if (lost.length === 1) return "The one point lost was a question left blank.";
    return `${blank === lost.length ? `All ${blank} points lost` : `${blank} of the ${lost.length} points lost`} were questions left blank.`;
  }
  const [top, next] = missedTypes(items);
  if (top && top.missed >= 3 && top.missed > (next?.missed ?? 0)) {
    return `${top.type} questions cost the most: ${top.missed} of the ${lost.length} points lost.`;
  }
  return blank ? `${missed} missed and ${blank} left blank.` : `All ${items.length} answered, ${missed} missed.`;
}

/** The question a link points at, or null when it names nothing in this sitting. */
export function findItem(parts: SittingPart[], leg: string | null, question: string | null): ReviewItem | null {
  if (!leg || !/^\d+$/.test(leg) || !question) return null;
  return reviewQueue(parts, false).find((item) => item.leg === Number(leg) && questionParam(item.q) === question) ?? null;
}

/** What blind review did to the score, in words. */
export const blindReviewNote = (first: number, reviewed: number) => (reviewed > first ? `Blind review won back ${reviewed - first}`
  : reviewed < first ? `Blind review lost ${first - reviewed}` : "Blind review ended on the same score");

export const fmtTime = (ms: number | null) => {
  if (ms == null) return "–";
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
