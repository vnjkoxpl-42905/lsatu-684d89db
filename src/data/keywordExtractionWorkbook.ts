export const KEYWORD_EXTRACTION_WORKBOOK = 'keyword-extraction';

export const KEYWORD_WORKBOOK_SLUG = 'keyword-extraction-workbook';
export const KEYWORD_WORKBOOK_REQUIRED = 13;
export const KEYWORD_WORKBOOK_OPTIONAL = 15;
const PRACTICE_DRILLS = Array.from({ length: KEYWORD_WORKBOOK_REQUIRED + 1 }, (_, index) => index + 2);

export interface WorkbookDrillAnswer {
  drill: number;
  choice?: string;
  keywords: string;
  translation: string;
  mustBeTrue: string[];
  checked: boolean;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const map = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/**
 * The practice drills the student has written in, in drill order, read from the workbook's saved
 * record (`fields["<n>-keys" | "<n>-means" | "<n>-must"]`, `checked[n]`). Nothing is invented: a
 * drill with no writing is left out, and what must be true is split into its numbered points.
 */
export function workbookDrillAnswers(data: unknown, prompts: Record<number, string> = {}): WorkbookDrillAnswer[] {
  const record = map(data);
  const fields = map(record.fields);
  const checked = map(record.checked);
  return PRACTICE_DRILLS
    .map((n) => {
      const translation = text(fields[`${n}-means`]);
      const mustBeTrue = text(fields[`${n}-must`]).split('\n').map((line) => line.trim()).filter(Boolean);
      return {
        drill: n,
        choice: prompts[n],
        keywords: text(fields[`${n}-keys`]),
        translation,
        mustBeTrue,
        checked: checked[n] === true && (translation.length > 0 || mustBeTrue.length > 0),
      };
    })
    .filter((a) => a.keywords || a.translation || a.mustBeTrue.length > 0 || a.checked);
}
