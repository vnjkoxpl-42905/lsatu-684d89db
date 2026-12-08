import { describe, expect, it } from 'vitest';
import { buildReviewWorkspace, readReviewWorkspace } from './rcReviewWorkspace';
import type { RcSessionItem } from './rcSession';

// Two passages: 7 holds questions 1 and 2, 8 holds question 3.
const items = [[7, 1], [7, 2], [8, 3]].map(([passageId, questionId]) =>
  ({ passage: { passageId }, question: { questionId } })) as unknown as RcSessionItem[];
const blank = { selected: null, flagged: false, eliminations: [] };

describe('blind review workspace', () => {
  it('keeps only flags and cross-outs that exist, never crossing out the chosen answer', () => {
    const workspace = buildReviewWorkspace(items, {
      1: { selected: 'B', flagged: true, eliminations: ['E', 'B', 'A', 'A'] },
      2: { ...blank },
      3: { selected: null, flagged: false, eliminations: ['C'] },
    }, { 7: [{ target: 'passage', start: 2, end: 9, color: 'yellow' }], 99: [{ target: 'passage', start: 0, end: 1, color: 'pink' }] }, 2);
    expect(workspace).toEqual({
      position: 2,
      questions: { 1: { flagged: true, eliminations: ['A', 'E'] }, 3: { eliminations: ['C'] } },
      marks: { 7: [{ target: 'passage', start: 2, end: 9, color: 'yellow' }] },
    });
  });

  it('reads back what it wrote after a JSON round trip', () => {
    const marks = { 8: [{ target: 'q3:stem' as const, start: 0, end: 4, color: 'orange' as const, kind: 'underline' as const }] };
    const stored = JSON.parse(JSON.stringify(buildReviewWorkspace(items, { 2: { selected: 'A', flagged: true, eliminations: ['D'] } }, marks, 1)));
    const read = readReviewWorkspace(stored, items)!;
    expect(read.position).toBe(1);
    expect([...read.aids]).toEqual([[2, { flagged: true, eliminations: ['D'] }]]);
    expect(read.marks).toEqual(marks);
  });

  it('drops anything that does not belong to this section', () => {
    const read = readReviewWorkspace({
      position: 3,
      questions: { 1: { flagged: 'yes', eliminations: ['Z', 'C'] }, 42: { flagged: true }, 2: 'flagged' },
      marks: {
        7: [
          { target: 'passage', start: 5, end: 5, color: 'yellow' },
          { target: 'passage', start: 0, end: 3, color: 'green' },
          { target: 'q3:A', start: 0, end: 3, color: 'pink' },
          { target: 'q1:F', start: 0, end: 3, color: 'pink' },
          { target: 'q2:C', start: 0, end: 3, color: 'pink', kind: 'scribble' },
          { target: 'q2:C', start: 1, end: 3, color: 'pink' },
        ],
        8: 'not a list', 12: [{ target: 'passage', start: 0, end: 3, color: 'pink' }],
      },
    }, items)!;
    expect(read.position).toBeNull();
    expect([...read.aids]).toEqual([[1, { flagged: false, eliminations: ['C'] }]]);
    expect(read.marks).toEqual({ 7: [{ target: 'q2:C', start: 1, end: 3, color: 'pink' }] });
  });

  it('treats a draft without saved aids as having none to restore', () => {
    expect(readReviewWorkspace({}, items)).toBeNull();
    expect(readReviewWorkspace(null, items)).toBeNull();
    expect(readReviewWorkspace({ questions: [] }, items)).toBeNull();
  });
});
