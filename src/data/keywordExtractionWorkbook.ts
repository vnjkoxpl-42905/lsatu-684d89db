export const KEYWORD_EXTRACTION_WORKBOOK = 'keyword-extraction';

export const KEYWORD_WORKBOOK_SLUG = 'keyword-extraction-workbook';
export const KEYWORD_WORKBOOK_REQUIRED = 13;
export const KEYWORD_WORKBOOK_OPTIONAL = 15;
const PRACTICE_DRILLS = Array.from({ length: KEYWORD_WORKBOOK_REQUIRED + 1 }, (_, index) => index + 2);

export type WorkbookVerdict = 'match' | 'missed';

export interface WorkbookWriting {
  keywords: string;
  translation: string;
  mustBeTrue: string[];
}

export interface WorkbookDrillAnswer extends WorkbookWriting {
  drill: number;
  choice?: string;
  checked: boolean;
  /** The student's own mark after comparing with the key, or null when they have not marked it. */
  verdict: WorkbookVerdict | null;
  /** What changed after the key was shown. The fields above stay the answer as first checked. */
  revised: Partial<WorkbookWriting> | null;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const map = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const points = (value: unknown) => text(value).split('\n').map((line) => line.trim()).filter(Boolean);

/**
 * The practice drills the student has written in, in drill order, read from the workbook's saved
 * record (`fields["<n>-keys" | "<n>-means" | "<n>-must"]`, `checked[n]`). Nothing is invented: a
 * drill with no writing is left out, and what must be true is split into its numbered points.
 *
 * Since 2026-12-06 the workbook also keeps `atCheck[n]`, the answer as it stood when the student
 * first checked it, and `verdict[n]`, their own "matches" / "missed something" mark. When a snapshot
 * exists the answer shown is that first attempt, and any later change is returned in `revised`.
 * Records saved before then have neither and read exactly as before.
 */
export function workbookDrillAnswers(data: unknown, prompts: Record<number, string> = {}): WorkbookDrillAnswer[] {
  const record = map(data);
  const fields = map(record.fields);
  const checked = map(record.checked);
  const verdicts = map(record.verdict);
  const snapshots = map(record.atCheck);
  return PRACTICE_DRILLS
    .map((n) => {
      const now: WorkbookWriting = {
        keywords: text(fields[`${n}-keys`]),
        translation: text(fields[`${n}-means`]),
        mustBeTrue: points(fields[`${n}-must`]),
      };
      const snap = snapshots[n] === undefined ? null : map(snapshots[n]);
      const first: WorkbookWriting = snap
        ? { keywords: text(snap.keys), translation: text(snap.means), mustBeTrue: points(snap.must) }
        : now;
      const revised: Partial<WorkbookWriting> = {};
      if (first.keywords !== now.keywords) revised.keywords = now.keywords;
      if (first.translation !== now.translation) revised.translation = now.translation;
      if (first.mustBeTrue.join('\n') !== now.mustBeTrue.join('\n')) revised.mustBeTrue = now.mustBeTrue;
      const isChecked = checked[n] === true && (now.translation.length > 0 || now.mustBeTrue.length > 0);
      const verdict = verdicts[n] === 'match' || verdicts[n] === 'missed' ? (verdicts[n] as WorkbookVerdict) : null;
      return {
        drill: n,
        choice: prompts[n],
        ...first,
        checked: isChecked,
        verdict: isChecked ? verdict : null,
        revised: Object.keys(revised).length ? revised : null,
      };
    })
    .filter((a) => a.keywords || a.translation || a.mustBeTrue.length > 0 || a.checked || a.revised);
}
