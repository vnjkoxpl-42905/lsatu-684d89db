import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EnhancedBlindReview } from './EnhancedBlindReview';
import type { DrillSession } from '@/types/drill';

// B3: the flag and the cross-offs a student left on a question carry into
// blind review. The walkthrough's Q2 was flagged with three choices crossed
// off, and blind review showed neither, on the BR tab or the Actual tab.

const supabaseCalls = vi.hoisted(() => [] as string[]);

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/useQuestionHighlights', () => ({
  useQuestionHighlights: () => ({
    highlightsFor: () => [],
    applySelection: vi.fn(),
    removeHighlight: vi.fn(),
    undo: vi.fn(),
  }),
}));
vi.mock('@/lib/questionLoader', () => ({
  questionBank: {
    getQuestion: (qid: string) => ({
      qid,
      pt: 152,
      section: 2,
      qnum: Number(qid.slice(-1)),
      qtype: 'Flaw',
      difficulty: 3,
      stimulus: `Stimulus for ${qid}.`,
      questionStem: 'Which one is the flaw?',
      answerChoices: { A: 'Choice A', B: 'Choice B', C: 'Choice C', D: 'Choice D', E: 'Choice E' },
      correctAnswer: 'D',
    }),
  },
}));
vi.mock('@/integrations/supabase/client', () => {
  // A flag on q1 from another day. Blind review must not show it.
  const rows = { data: [{ qid: 'PT152-S2-Q1' }], error: null };
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'limit', 'delete', 'insert']) {
    chain[m] = (..._args: unknown[]) => {
      supabaseCalls.push(m);
      return chain;
    };
  }
  chain.then = (resolve: (v: unknown) => unknown) => resolve(rows);
  return {
    supabase: {
      from: (table: string) => {
        supabaseCalls.push(`from:${table}`);
        return chain;
      },
    },
  };
});

const QIDS = ['PT152-S2-Q1', 'PT152-S2-Q2'];

const session = (): DrillSession =>
  ({
    mode: 'full-section',
    fullSectionConfig: { pt: 152, section: 2, timer: { mode: '35', isPaused: true, elapsedMs: 0, startedAt: 0 } },
    questionQueue: QIDS,
    currentIndex: 0,
    attempts: new Map([
      ['PT152-S2-Q1', { selectedAnswer: 'A', correct: false, timeMs: 30_000, timestamp: 1 }],
      ['PT152-S2-Q2', { selectedAnswer: 'B', correct: false, timeMs: 30_000, timestamp: 2 }],
    ]),
  }) as unknown as DrillSession;

/** Q2 as the walkthrough left it: flagged, A, C and E crossed off. */
const sittingMarks = () => [
  { qid: 'PT152-S2-Q1', flagged: false },
  { qid: 'PT152-S2-Q2', flagged: true, eliminations: ['A', 'C', 'E'] },
];

const renderReview = (marks = sittingMarks()) =>
  render(
    <EnhancedBlindReview
      session={session()}
      reviewQids={QIDS}
      sittingMarks={marks}
      onComplete={vi.fn()}
      onBack={vi.fn()}
    />,
  );

const goToQ2 = () => fireEvent.click(screen.getByRole('button', { name: 'Next question' }));
const tab = (name: 'Actual' | 'BR') => fireEvent.click(screen.getByRole('tab', { name }));

describe('blind review keeps the flag and cross-offs from the sitting (B3)', () => {
  beforeEach(() => {
    supabaseCalls.length = 0;
  });

  it('opens a flagged question with three cross-offs showing both, on BR and on Actual', () => {
    renderReview();
    goToQ2();

    expect(screen.getByRole('button', { name: 'Remove flag' }).getAttribute('aria-pressed')).toBe('true');
    for (const key of ['A', 'C', 'E']) {
      expect(screen.getByRole('button', { name: `Restore choice ${key}` })).toBeTruthy();
    }

    tab('Actual');
    // The timed answer was B, so A, C and E show as the sitting left them.
    for (const key of ['A', 'C', 'E']) {
      expect(screen.getByRole('button', { name: `Restore choice ${key}` })).toBeTruthy();
    }
  });

  it('lets the student change cross-offs in BR without changing the sitting', () => {
    const marks = sittingMarks();
    renderReview(marks);
    goToQ2();

    fireEvent.click(screen.getByRole('button', { name: 'Restore choice C' }));
    expect(screen.getByRole('button', { name: 'Cross out choice C' })).toBeTruthy();

    tab('Actual');
    expect(screen.getByRole('button', { name: 'Restore choice C' })).toBeTruthy();
    expect(marks[1].eliminations).toEqual(['A', 'C', 'E']);
  });

  it('does not show a flag from another day, and does not read the flag list to start', () => {
    renderReview();

    expect(screen.getByRole('button', { name: 'Flag question' }).getAttribute('aria-pressed')).toBe('false');
    expect(supabaseCalls).not.toContain('from:flagged_questions');
  });

  it('marks flagged questions in the navigator', () => {
    renderReview();
    expect(screen.getByRole('button', { name: /^Question 2, flagged/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Question 1, flagged/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Question 1, current/ })).toBeTruthy();
  });

  it('falls back to the session attempts when no saved marks are given', () => {
    const s = session();
    s.attempts.set('PT152-S2-Q2', {
      ...s.attempts.get('PT152-S2-Q2')!,
      brMarked: true,
      eliminations: ['E'],
    } as never);
    render(<EnhancedBlindReview session={s} reviewQids={QIDS} onComplete={vi.fn()} onBack={vi.fn()} />);
    goToQ2();
    expect(screen.getByRole('button', { name: 'Remove flag' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Restore choice E' })).toBeTruthy();
  });
});
