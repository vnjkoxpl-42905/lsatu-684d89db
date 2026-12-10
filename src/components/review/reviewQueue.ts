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

export const sameItem = (a: ReviewItem, b: ReviewItem) => a.leg === b.leg && a.q.key === b.q.key;

/** Every question that can be opened, in the order sat. Sealed and unfinished sections have none to give. */
export function reviewQueue(parts: SittingPart[], onlyMissed: boolean): ReviewItem[] {
  return parts.flatMap((part, index) => (part.status === "released" && !part.unfinished
    ? part.questions.filter((q) => !onlyMissed || !q.correct).map((q) => ({ leg: legOf(part, index), part, q }))
    : []));
}

/** The question a link points at, or null when it names nothing in this sitting. */
export function findItem(parts: SittingPart[], leg: string | null, question: string | null): ReviewItem | null {
  if (!leg || !/^\d+$/.test(leg) || !question) return null;
  return reviewQueue(parts, false).find((item) => item.leg === Number(leg) && questionParam(item.q) === question) ?? null;
}

export const fmtTime = (ms: number | null) => {
  if (ms == null) return "–";
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
