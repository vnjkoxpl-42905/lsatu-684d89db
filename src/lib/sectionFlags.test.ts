import { describe, expect, it, vi } from 'vitest';
import { emptySectionFlags, toggleSectionFlag, sectionFlaggedQids } from './sectionFlags';
import { buildSectionStats } from './sectionHistorySave';
import type { DrillSession } from '@/types/drill';

// PR 2: a flag on the legacy section runner is saved with the sitting.
// Both the flag button and the B-key Blind Review Mark count, a blank
// flagged question counts, and a flag from another day never does.

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/wajService', () => ({ logWrongAnswer: vi.fn() }));
vi.mock('@/lib/questionLoader', () => ({
  questionBank: {
    getQuestion: (qid: string) => ({
      qid, pt: 152, section: 2, qnum: Number(qid.slice(1)), qtype: 'Flaw', difficulty: 3, correctAnswer: 'A',
    }),
  },
}));

function session(sectionFlaggedQids?: string[]): DrillSession {
  return {
    mode: 'full-section',
    questionQueue: ['q1', 'q2', 'q3'],
    currentIndex: 0,
    attempts: new Map([
      ['q1', { selectedAnswer: 'A', correct: true, timeMs: 60_000, timestamp: 1 }],
      ['q2', { selectedAnswer: 'B', correct: false, timeMs: 60_000, timestamp: 2 }],
    ]),
    ...(sectionFlaggedQids ? { sectionFlaggedQids } : {}),
  } as unknown as DrillSession;
}

const flaggedRows = (s: DrillSession) =>
  buildSectionStats(s).filter((stat) => stat.flagged).map((stat) => stat.qid);

describe('this sitting\'s flags (PR 2)', () => {
  it('saves a question flagged with the flag button', () => {
    const flags = toggleSectionFlag(emptySectionFlags(), 'q1', 'button', true);
    expect(flaggedRows(session(sectionFlaggedQids(flags)))).toEqual(['q1']);
  });

  it('saves a question marked with the B key', () => {
    const flags = toggleSectionFlag(emptySectionFlags(), 'q2', 'b-key', true);
    expect(flaggedRows(session(sectionFlaggedQids(flags)))).toEqual(['q2']);
  });

  it('saves a flagged question the student left blank', () => {
    const flags = toggleSectionFlag(emptySectionFlags(), 'q3', 'button', true);
    const stats = buildSectionStats(session(sectionFlaggedQids(flags)));
    expect(stats.find((stat) => stat.qid === 'q3')).toMatchObject({ initialAnswer: expect.anything(), flagged: true });
    // A flag is not an answer: the blank question is still unanswered.
    expect(session(sectionFlaggedQids(flags)).attempts.has('q3')).toBe(false);
  });

  it('saves false after flag then unflag', () => {
    let flags = toggleSectionFlag(emptySectionFlags(), 'q1', 'button', true);
    flags = toggleSectionFlag(flags, 'q1', 'button', false);
    expect(flaggedRows(session(sectionFlaggedQids(flags)))).toEqual([]);
  });

  it('keeps the flag while either mark is still on', () => {
    let flags = toggleSectionFlag(emptySectionFlags(), 'q1', 'button', true);
    flags = toggleSectionFlag(flags, 'q1', 'b-key', true);
    flags = toggleSectionFlag(flags, 'q1', 'button', false);
    expect(sectionFlaggedQids(flags)).toEqual(['q1']);
    flags = toggleSectionFlag(flags, 'q1', 'b-key', false);
    expect(sectionFlaggedQids(flags)).toEqual([]);
  });

  it('saves false for a question flagged on another day and not in this sitting', () => {
    // The flag list from other days never reaches the sitting's flags; only
    // presses during this sitting do. Nothing pressed, nothing saved.
    expect(flaggedRows(session(sectionFlaggedQids(emptySectionFlags())))).toEqual([]);
    expect(flaggedRows(session())).toEqual([]);
  });

  it('does not change the state it was given', () => {
    const before = emptySectionFlags();
    toggleSectionFlag(before, 'q1', 'button', true);
    expect(sectionFlaggedQids(before)).toEqual([]);
  });
});
