import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EnhancedBlindReview } from './EnhancedBlindReview';
import type { DrillSession } from '@/types/drill';

const mockGetQuestion = vi.fn();

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/questionLoader', () => ({
  questionBank: {
    getQuestion: (qid: string) => mockGetQuestion(qid),
  },
}));
vi.mock('@/hooks/useQuestionHighlights', () => ({
  useQuestionHighlights: () => ({
    highlightsFor: () => [],
    applySelection: vi.fn(),
    removeHighlight: vi.fn(),
    undo: vi.fn(),
  }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          in: async () => ({ data: [], error: null }),
        }),
      }),
    }),
  },
}));

const session: DrillSession = {
  mode: 'full-section',
  fullSectionConfig: { pt: 130, section: 2, timer: { mode: '35', isPaused: false, elapsedMs: 0, startedAt: 0 } },
  questionQueue: ['retired-qid', 'live-qid'],
  currentIndex: 0,
  attempts: new Map([
    ['retired-qid', { selectedAnswer: 'A', correct: false, timeMs: 30_000, timestamp: 1, reviewDone: false }],
    ['live-qid', { selectedAnswer: 'B', correct: false, timeMs: 30_000, timestamp: 2, reviewDone: false }],
  ]),
};

describe('EnhancedBlindReview (F6)', () => {
  beforeEach(() => {
    mockGetQuestion.mockReset();
  });

  it('never stalls on Loading... when a question was retired from the bank and keeps that question untouched', () => {
    mockGetQuestion.mockImplementation((qid: string) => {
      if (qid === 'live-qid') {
        return {
          qid: 'live-qid',
          pt: 130,
          section: 2,
          qnum: 2,
          qtype: 'Flaw',
          difficulty: 3,
          stimulus: 'Live stimulus text.',
          questionStem: 'Which one is the flaw?',
          answerChoices: {
            A: 'Choice A',
            B: 'Choice B',
            C: 'Choice C',
            D: 'Choice D',
            E: 'Choice E',
          },
          correctAnswer: 'C',
        };
      }
      return undefined;
    });

    const onComplete = vi.fn();
    render(
      <EnhancedBlindReview
        session={session}
        reviewQids={['retired-qid', 'live-qid']}
        onComplete={onComplete}
        onBack={vi.fn()}
      />,
    );

    expect(screen.queryByText('Loading...')).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Skip to recommended' })).toBeNull();
    expect(screen.getByText(/no longer available/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next question' }));
    expect(screen.getByText('Live stimulus text.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'C' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit blind review' }));

    expect(onComplete).toHaveBeenCalledTimes(1);
    const results = onComplete.mock.calls[0][0] as Array<{ qid: string; brAnswer: string }>;
    expect(results.find((r) => r.qid === 'retired-qid')).toBeUndefined();
    expect(results.find((r) => r.qid === 'live-qid')?.brAnswer).toBe('C');
  });

  it('opens on the first recommendation, explains the end of the skip path, and keeps all ovals usable', () => {
    mockGetQuestion.mockImplementation((qid: string) => ({
      qid,
      stimulus: 'Stimulus',
      questionStem: 'Question text',
      answerChoices: { A: 'Choice A', B: 'Choice B' },
    }));
    const reviewQids = ['PT130-S2-Q1', 'PT130-S2-Q2', 'PT130-S2-Q3', 'PT130-S2-Q4', 'PT130-S2-Q5'];
    render(<EnhancedBlindReview
      session={{ ...session, questionQueue: reviewQids }}
      reviewQids={reviewQids}
      recommendations={[
        { qid: reviewQids[1], reason: 'You flagged this.' },
        { qid: reviewQids[3], reason: 'You were down to two.' },
      ]}
      onComplete={vi.fn()}
      onBack={vi.fn()}
    />);

    const toggle = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Skip to recommended' });
    const next = screen.getByRole<HTMLButtonElement>('button', { name: 'Next question' });
    const notice = 'No more recommended questions. Turn off Skip to see the rest.';
    expect(toggle.checked).toBe(true);
    expect(screen.getByLabelText('Breadcrumb')).toHaveTextContent('Question 2 of 5');
    expect(screen.getByText('2 questions worth a second look.')).toBeTruthy();
    expect(screen.getByText('You flagged this.')).toBeTruthy();
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Question 4, recommended' })).toBeTruthy();
    fireEvent.click(next);
    expect(screen.getByLabelText('Breadcrumb')).toHaveTextContent('Question 4 of 5');
    expect(screen.getByText('You were down to two.')).toBeTruthy();
    expect(next).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent(notice);
    fireEvent.click(toggle);
    expect(screen.getByLabelText('Breadcrumb')).toHaveTextContent('Question 4 of 5');
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    fireEvent.click(next);
    expect(screen.getByLabelText('Breadcrumb')).toHaveTextContent('Question 5 of 5');
    fireEvent.click(toggle);
    expect(next).toBeDisabled();
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    for (const number of [1, 2, 3, 4, 5]) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Question ${number}(,|$)`) }));
      expect(screen.getByLabelText('Breadcrumb')).toHaveTextContent(`Question ${number} of 5`);
    }
  });
});
