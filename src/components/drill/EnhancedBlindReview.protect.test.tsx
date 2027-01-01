import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EnhancedBlindReview } from './EnhancedBlindReview';
import type { DrillSession } from '@/types/drill';

const from = vi.hoisted(() => vi.fn());
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from } }));
vi.mock('@/lib/questionLoader', () => ({
  questionBank: { getQuestion: (qid: string) => ({
    qid, pt: 130, section: 2, qnum: 1, qtype: 'Flaw', difficulty: 3, stimulus: 'Stimulus', questionStem: 'Which one?',
    answerChoices: { A: 'Choice A', B: 'Choice B', C: 'Choice C', D: 'Choice D', E: 'Choice E' }, correctAnswer: 'C',
  }) },
}));
vi.mock('@/hooks/useQuestionHighlights', () => ({
  useQuestionHighlights: () => ({ highlightsFor: () => [], applySelection: vi.fn(), removeHighlight: vi.fn(), undo: vi.fn() }),
}));

const session: DrillSession = {
  mode: 'full-section',
  fullSectionConfig: { pt: 130, section: 2, timer: { mode: '35', isPaused: false, elapsedMs: 0, startedAt: 0 } },
  questionQueue: ['q1'], currentIndex: 0,
  attempts: new Map([['q1', { selectedAnswer: 'A', correct: false, timeMs: 1, timestamp: 1, reviewDone: false }]]),
};
const onBack = vi.fn();
const open = (sealed?: boolean) => render(<EnhancedBlindReview session={session} reviewQids={['q1']} sealed={sealed} onComplete={vi.fn()} onBack={onBack} />);
const leave = () => fireEvent.click(screen.getByRole('button', { name: 'Section complete' }));
const closingTab = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; };

describe('EnhancedBlindReview protects the review', () => {
  beforeEach(() => { onBack.mockClear(); from.mockReset(); });

  it('has no Actual tab while the timed answers are sealed', () => {
    open(true);
    expect(screen.queryByRole('tab', { name: 'Actual' })).not.toBeInTheDocument();
    expect(screen.getByText(/Your timed answers are saved and stay hidden until you submit\./)).toBeInTheDocument();
  });

  it('keeps the Actual tab when the timed answers are already open', () => {
    open();
    expect(screen.getByRole('tab', { name: 'Actual' })).toBeInTheDocument();
    expect(screen.queryByText(/timed answers are saved/)).not.toBeInTheDocument();
  });

  it('leaves at once when nothing has been answered', () => {
    open(true);
    expect(closingTab()).toBe(false);
    leave();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('asks before an answer is lost, and keeps it when the student stays', () => {
    open(true);
    fireEvent.click(screen.getByRole('button', { name: 'C' }));
    expect(closingTab()).toBe(true);
    leave();
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    leave();
    fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('never reads or writes the saved bookmarks when a question is flagged', () => {
    open(true);
    const flag = screen.getAllByRole('button', { name: /flag/i })[0];
    fireEvent.click(flag);
    fireEvent.click(flag);
    expect(from).not.toHaveBeenCalled();
  });
});
