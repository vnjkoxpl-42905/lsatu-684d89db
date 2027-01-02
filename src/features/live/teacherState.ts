import type { Action, Item } from "./model";
import type { LiveSessionRow } from "./api";

/** Prefer the current open session, then leave the newest saved record readable after re-entry. */
export const activeLiveId = (rows: LiveSessionRow[]) => rows.find((row) => row.status !== "ended")?.id ?? null;

export const canActOnQuestion = (item: Item | null, covered: boolean) => !!item && !covered;

export function explanationsFor(notes: Record<string, { note?: string | null } | null | undefined> | null, answer: string | undefined): Extract<Action, { k: "why" }>['explanations'] | undefined {
  if (!notes || !answer) return undefined;
  const result = {} as NonNullable<Extract<Action, { k: "why" }>['explanations']>;
  for (const letter of "ABCDE" as const) {
    const text = notes[letter]?.note;
    result[letter] = letter === answer
      ? { verdict: "correct", ...(text ? { whyCorrect: text } : {}) }
      : { verdict: "incorrect", ...(text ? { whyIncorrect: text } : {}) };
  }
  return result;
}
