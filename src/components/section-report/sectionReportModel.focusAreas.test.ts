import { describe, expect, it } from 'vitest';
import { buildFocusAreas } from './sectionReportModel';
import { UNANSWERED, type SectionQuestionStat } from '@/lib/sectionHistorySave';

// B2: focus areas come from answered questions only, and a mostly blank
// section has none. The walkthrough built its Top 3 from 22 blanks.

const stat = (qnum: number, qtype: string, over: Partial<SectionQuestionStat> = {}): SectionQuestionStat => ({
  qid: `q${qnum}`,
  qnum,
  qtype,
  difficulty: 3,
  initialAnswer: 'A',
  correctAnswer: 'A',
  initialCorrect: true,
  timeMs: 80_000,
  flagged: false,
  switchCount: 0,
  ...over,
});
const blank = (qnum: number, qtype: string) =>
  stat(qnum, qtype, { initialAnswer: UNANSWERED, initialCorrect: false, timeMs: 0 });

describe('buildFocusAreas', () => {
  it('ranks question types from answered questions only', () => {
    const areas = buildFocusAreas([
      stat(1, 'Flaw'),
      stat(2, 'Flaw', { initialAnswer: 'B', initialCorrect: false }),
      stat(3, 'Strengthen'),
      blank(4, 'Strengthen'),
      blank(5, 'Weaken'),
    ]);

    expect(areas.map((a) => a.qtype)).toEqual(['Flaw', 'Strengthen']);
    // The blank Strengthen does not drag Strengthen to 50%.
    expect(areas.find((a) => a.qtype === 'Strengthen')).toMatchObject({ correct: 1, total: 1, accuracy: 100 });
    // A type with only blanks is not a focus area.
    expect(areas.some((a) => a.qtype === 'Weaken')).toBe(false);
  });

  it('has nothing to rank when most of the section is blank', () => {
    const stats = [
      stat(1, 'Flaw'),
      stat(2, 'Strengthen'),
      stat(3, 'Weaken', { initialAnswer: 'B', initialCorrect: false }),
      ...Array.from({ length: 22 }, (_, i) => blank(i + 4, 'Must Be True')),
    ];
    expect(buildFocusAreas(stats)).toEqual([]);
  });

  it('still ranks when exactly half is blank', () => {
    const areas = buildFocusAreas([stat(1, 'Flaw'), blank(2, 'Flaw')]);
    expect(areas).toHaveLength(1);
  });
});
