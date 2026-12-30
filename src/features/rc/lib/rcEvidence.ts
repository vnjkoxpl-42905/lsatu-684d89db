import type { RcPassage } from './rcTypes';
import type { RcTextRange } from './rcHighlightPaint';

/**
 * Where an explanation points in its passage: words it quotes, or a paragraph
 * it names. Nothing is guessed. A quote that is not in the passage, or a
 * paragraph the passage does not have, is left as ordinary text.
 */
export type RcEvidence = { kind: 'quote'; text: string } | { kind: 'paragraph'; number: number };

const PLAIN: Record<string, string> = { '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-', '\u2014': '-', '\u2026': '...' };

/** The text as compared, and where each of its characters sits in the original. */
function fold(source: string): { text: string; origin: number[] } {
  let text = '';
  const origin: number[] = [];
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    // Soft hyphens are invisible, and markdown's own marks never reach the page.
    if (char === '\u00ad' || char === '*' || char === '_') continue;
    if (/\s/.test(char)) {
      if (text.endsWith(' ')) continue;
      text += ' ';
      origin.push(i);
      continue;
    }
    for (const unit of (PLAIN[char] ?? char).toLowerCase()) {
      text += unit;
      origin.push(i);
    }
  }
  return { text, origin };
}

/** One explanation asks about the same passage many times over, so the last one is kept. */
let lastFold: { source: string; folded: ReturnType<typeof fold> } | null = null;
function foldPassage(source: string) {
  if (lastFold?.source !== source) lastFold = { source, folded: fold(source) };
  return lastFold.folded;
}

/** Shorter than this and a phrase could be anywhere, such as "the author". */
const longEnough = (piece: string) => piece.length >= 12 && piece.split(' ').length >= 3;

/**
 * Where `quote` appears in `source`, as offsets into `source`. A quote cut with
 * an ellipsis is found piece by piece. Null when any piece is missing.
 */
export function quoteRanges(source: string, quote: string): RcTextRange[] | null {
  const pieces = fold(quote).text.split(/\.{3,}/)
    .map((piece) => piece.replace(/^[\s"'.,;:()[\]-]+|[\s"'.,;:()[\]-]+$/g, '')).filter(longEnough);
  if (pieces.length === 0) return null;
  const { text, origin } = foldPassage(source);
  const ranges: RcTextRange[] = [];
  let from = 0;
  for (const piece of pieces) {
    const at = text.indexOf(piece, from);
    if (at === -1) return null;
    from = at + piece.length;
    ranges.push({ start: origin[at], end: origin[from - 1] + 1 });
  }
  return ranges;
}

const isHeading = (block: string) => /^(\*{1,4}|_{1,2})[^*_]+\1$/.test(block);

/** A comparative passage counts its paragraphs twice, so "the 2nd paragraph" could mean either half. */
export function namedParagraphs(passage: Pick<RcPassage, 'text'>): number {
  const blocks = passage.text.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean);
  return blocks.some((block) => /^\**Passage [AB]\**$/.test(block)) ? 0 : blocks.filter((block) => !isHeading(block)).length;
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const PARAGRAPH = '\\b(?:[1-6](?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|last|final) paragraph\\b';

/** The paragraph a phrase names, or null when the passage does not have it. */
export function paragraphNumber(phrase: string, count: number): number | null {
  const word = phrase.trim().toLowerCase().split(' ')[0];
  const number = /^(last|final)$/.test(word) ? count : Number.parseInt(word, 10) || ORDINALS.indexOf(word) + 1;
  return number > 0 && number <= count ? number : null;
}

/** Cuts plain text at every quotation and every named paragraph. The odd entries are the ones to look up. */
export const splitEvidence = (text: string) => text.split(new RegExp(`(["\u201c][^"\u201c\u201d]{12,}["\u201d]|${PARAGRAPH})`, 'gi'));
