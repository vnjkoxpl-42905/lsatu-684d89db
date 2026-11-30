/**
 * The flags a student set during one sitting on the legacy section runner
 * (plan `section-flow-7sage-round2`, PR 2).
 *
 * Two marks count, each tracked on its own: the flag button (a Flag, which is
 * also saved to the account's flag list) and the B-key Blind Review Mark. A
 * question is flagged for the sitting while either is on. Built only from
 * presses during the sitting: the account's flag list holds flags from other
 * days and says nothing about this one.
 */
export type SectionFlagSource = 'button' | 'b-key';

export interface SectionFlags {
  button: ReadonlySet<string>;
  bKey: ReadonlySet<string>;
}

export const emptySectionFlags = (): SectionFlags => ({ button: new Set(), bKey: new Set() });

/** Turns one mark on or off for one question. Returns new state; never mutates. */
export function toggleSectionFlag(flags: SectionFlags, qid: string, source: SectionFlagSource, on: boolean): SectionFlags {
  const key = source === 'button' ? 'button' : 'bKey';
  const next = new Set(flags[key]);
  if (on) next.add(qid);
  else next.delete(qid);
  return { ...flags, [key]: next };
}

/** The questions flagged for this sitting: on with either mark. */
export function sectionFlaggedQids(flags: SectionFlags): string[] {
  return [...new Set([...flags.button, ...flags.bKey])];
}
