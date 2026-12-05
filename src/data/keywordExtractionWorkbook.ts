/**
 * The Keyword Extraction workbook (public/guided-drill-html/110_keyword_extraction/), as the teacher
 * dossier reads it back (2026-12-05). The answer choices are the workbook's own, from its
 * drill-data.js, so Joshua sees each student's writing under the choice it answers.
 */

export const KEYWORD_EXTRACTION_WORKBOOK = 'keyword-extraction';

/** Drill 1 is the worked example; drills 2 to 15 are the practice the student checks. */
export const KEYWORD_EXTRACTION_EXAMPLE = 1;

export const KEYWORD_EXTRACTION_CHOICES: Record<number, string> = {
  1: 'It is used to illustrate the general principle that the argument presupposes.',
  2: 'It is an illustration of a premise that is used to support the argument’s conclusion.',
  3: 'It is used to counter a consideration that might be taken to undermine the argument’s conclusion.',
  4: 'It makes an observation that, according to the argument, is insufficient to justify the claim that the argument concludes is false.',
  5: 'It describes a phenomenon for which the argument’s conclusion is offered as an explanation.',
  6: 'It is a general principle whose validity the argument questions.',
  7: 'It denies a claim that the argument takes to be assumed in the reasoning it rejects.',
  8: 'It is a claim for which no justification is provided but that is required to establish the argument’s main conclusion.',
  9: 'It is a claim for which justification is provided and that, if true, establishes the truth of the argument’s main conclusion.',
  10: 'It is what the author’s argument purports to explain.',
  11: 'It is a hypothesis that the argument attempts to undermine by calling into question the sufficiency of the evidence.',
  12: 'It is the conclusion of the argument as a whole but is not the only explicitly stated conclusion of the argument.',
  13: 'It is a statement that the argument is intended to support but is not the conclusion of the argument as a whole.',
  14: 'It is a statement for which some evidence is provided and that itself is offered as support for the conclusion of the argument as a whole.',
  15: 'It is the conclusion of the argument as a whole and is supported by another statement for which support is offered.',
};

export interface WorkbookDrillAnswer {
  drill: number;
  choice: string;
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
export function workbookDrillAnswers(data: unknown): WorkbookDrillAnswer[] {
  const record = map(data);
  const fields = map(record.fields);
  const checked = map(record.checked);
  return Object.keys(KEYWORD_EXTRACTION_CHOICES)
    .map(Number)
    .filter((n) => n !== KEYWORD_EXTRACTION_EXAMPLE)
    .map((n) => ({
      drill: n,
      choice: KEYWORD_EXTRACTION_CHOICES[n],
      keywords: text(fields[`${n}-keys`]),
      translation: text(fields[`${n}-means`]),
      mustBeTrue: text(fields[`${n}-must`]).split('\n').map((line) => line.trim()).filter(Boolean),
      checked: checked[n] === true || checked[String(n)] === true,
    }))
    .filter((a) => a.keywords || a.translation || a.mustBeTrue.length > 0 || a.checked);
}
