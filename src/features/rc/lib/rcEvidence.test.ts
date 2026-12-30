import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { namedParagraphs, paragraphNumber, quoteRanges, splitEvidence } from './rcEvidence';
import type { RcPassage } from './rcTypes';

const text = 'In 1963, a “three-week-long” protest began.\n\nIt effectively aroused co\u00adoperation, the ministers’ greatest goal, and later ended.';
const found = (quote: string) => quoteRanges(text, quote)?.map(({ start, end }) => text.slice(start, end)) ?? null;

describe('finding the words an explanation quotes', () => {
  it('looks past case, curly quotes, soft hyphens and markdown marks, and returns the original offsets', () => {
    expect(found('*It **effectively** aroused cooperation*')).toEqual(['It effectively aroused co\u00adoperation']);
    expect(found("the ministers' greatest goal,")).toEqual(['the ministers’ greatest goal']);
  });
  it('finds each piece of a shortened quote, in order', () => {
    expect(found('a three-week-long protest … the ministers’ greatest goal')).toBeNull();
    expect(found('It effectively aroused… the ministers’ greatest goal')).toEqual(['It effectively aroused', 'the ministers’ greatest goal']);
    expect(found('the ministers’ greatest goal... It effectively aroused')).toBeNull();
  });
  it('never links words the passage does not have, or a phrase too short to mean one place', () => {
    expect(found('It effectively aroused opposition')).toBeNull();
    expect(found('greatest goal')).toBeNull();
  });
});

describe('finding the paragraph an explanation names', () => {
  it('counts paragraphs, not the line about the source', () => {
    expect(namedParagraphs({ text: '*Adapted from an article.*\n\nOne *Title* here.\n\nTwo.' })).toBe(2);
  });
  it('stays out of comparative passages, where each half has its own 2nd paragraph', () => {
    expect(namedParagraphs({ text: '**Passage A**\n\nOne.\n\n**Passage B**\n\nTwo.' })).toBe(0);
  });
  it('reads the ways a paragraph is named, and ignores one that is not there', () => {
    expect(['1st paragraph', 'Second paragraph', 'final paragraph', 'last paragraph', '5th paragraph'].map((name) => paragraphNumber(name, 4))).toEqual([1, 2, 4, 4, null]);
    expect(splitEvidence('See the 3rd paragraph: “a phrase quoted here” again.').filter((_, index) => index % 2)).toEqual(['3rd paragraph', '“a phrase quoted here”']);
  });
});

it('every quotation it links in the real bank is really in that passage', () => {
  let linked = 0;
  for (const file of readdirSync('public/data/rc').filter((name) => /^RC-PT/.test(name))) {
    const { passages } = JSON.parse(readFileSync(`public/data/rc/${file}`, 'utf8')) as { passages: RcPassage[] };
    for (const passage of passages) for (const question of passage.questions) for (const { explanation } of question.choices) {
      for (const [, quote] of (explanation ?? '').matchAll(/\*([^*]{12,})\*/g)) {
        const ranges = quoteRanges(passage.text, quote);
        if (!ranges) continue;
        linked += 1;
        expect(ranges.every(({ start, end }) => start >= 0 && end > start && end <= passage.text.length)).toBe(true);
      }
    }
  }
  expect(linked).toBeGreaterThan(500);
});
