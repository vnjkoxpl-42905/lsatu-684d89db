import { listQuestions } from '@/lib/sectionAnalysis';

/**
 * Report text as a student reads it (B6).
 *
 * A report is stored and never regenerated, so sittings saved before B6 still
 * carry rule codes, em dashes and internal caveats in their text. New reports
 * are written clean; these turn the old wording into the same shape on screen
 * without touching what was saved.
 */

/** "R1, R3 and R6 (everything about the clock) — " and its kin, at the start of a line. */
const RULE_PREFIX = /^R\d+(?:(?:, | and )R\d+)*(?: \([^)]*\))?(?: and [^—]*?)? — /;
/** Lines about gaps in the product rather than in the sitting. */
const INTERNAL_CAVEAT = /predates visit tracking|does not yet flag/;

const capitalise = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** "Q4, Q5, Q6 and Q7" as it was stored, before lists were written as ranges. */
const WRITTEN_LIST = /Q\d+(?:, Q\d+)+ and Q\d+|Q\d+ and Q\d+/g;

/** Rewrite a stored, spelled-out question list the way new reports write it. */
function compressLists(text: string): string {
  return text.replace(WRITTEN_LIST, (match) => {
    const nums = [...match.matchAll(/Q(\d+)/g)].map((m) => Number(m[1]));
    const ascending = nums.every((n, i) => i === 0 || n > nums[i - 1]);
    return ascending ? listQuestions(nums) : match;
  });
}

export function cleanReportText(text: string): string {
  let out = text;
  const prefixed = RULE_PREFIX.test(out);
  out = out.replace(RULE_PREFIX, '');
  out = out.replace(/ — /g, ': ').replace(/—|–/g, ': ');
  out = out.replace(/^(Q\d+), with no pattern behind them yet\./, '$1, with no pattern behind it yet.');
  out = compressLists(out);
  return prefixed ? capitalise(out) : out;
}

/** The "Not covered" lines a student should see, cleaned. */
export function visibleNotRun(lines: string[]): string[] {
  return lines.filter((line) => !INTERNAL_CAVEAT.test(line)).map(cleanReportText);
}

/**
 * The question list under a finding, or null when the finding's own text
 * already names every one of them (the walkthrough printed Q4 to Q25 twice).
 */
export function findingQuestions(qnums: number[], detail: string): string | null {
  if (qnums.length === 0) return null;
  const named = new Set<number>();
  for (const match of detail.matchAll(/Q(\d+)(?: to Q(\d+))?/g)) {
    const from = Number(match[1]);
    const to = match[2] ? Number(match[2]) : from;
    for (let n = from; n <= to; n += 1) named.add(n);
  }
  if (qnums.every((n) => named.has(n))) return null;
  const sorted = [...new Set(qnums)].sort((a, b) => a - b);
  return `Questions ${listQuestions(sorted)}`;
}
