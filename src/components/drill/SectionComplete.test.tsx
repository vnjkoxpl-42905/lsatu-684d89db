import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SectionComplete } from './SectionComplete';

describe('SectionComplete sealed assignment guard (F1)', () => {
  it('hides Peek at score and Skip to results when the section is sealed behind blind review', () => {
    render(
      <SectionComplete
        sealed
        onBlindReview={vi.fn()}
        onSeeResults={vi.fn()}
        onBackHome={vi.fn()}
        score={18}
        total={25}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Peek at score' })).toBeNull();
    expect(screen.getByText(/Your answers are saved\. Finish blind review to see your score\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Skip to results' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Blind review' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to Home' })).toBeTruthy();
  });

  it('shows Peek at score and Skip to results when not sealed', () => {
    render(
      <SectionComplete
        onBlindReview={vi.fn()}
        onSeeResults={vi.fn()}
        score={18}
        total={25}
      />,
    );

    expect(screen.getByRole('button', { name: 'Peek at score' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Skip to results' })).toBeTruthy();
  });
});

describe('SectionComplete peek shows the number missed, not the score', () => {
  const peek = (score: number, total: number) => {
    render(<SectionComplete onBlindReview={vi.fn()} onSeeResults={vi.fn()} score={score} total={total} />);
    fireEvent.click(screen.getByRole('button', { name: 'Peek at score' }));
  };

  it('says how many were missed and never shows the score', () => {
    peek(18, 25);
    expect(screen.getByText('You missed 7.')).toBeTruthy();
    expect(screen.queryByText(/18/)).toBeNull();
    expect(screen.getByText('Under the clock. Blind review is still open.')).toBeTruthy();
  });

  it('says none when nothing was missed', () => {
    peek(25, 25);
    expect(screen.getByText('You missed none.')).toBeTruthy();
  });

  it('counts blanks as missed, because the score only counts correct answers', () => {
    // 3 answered, 2 of them right, 22 blank: 23 missed.
    peek(2, 25);
    expect(screen.getByText('You missed 23.')).toBeTruthy();
  });
});
