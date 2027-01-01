import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ScorePrediction } from './ScorePrediction';

describe('ScorePrediction', () => {
  it('says the answers are saved and labels the empty number as a guess', () => {
    render(<ScorePrediction total={25} answered={25} onPredict={vi.fn()} onSkip={vi.fn()} />);
    expect(screen.getByText('Your answers are saved. You answered 25 of 25.')).toBeInTheDocument();
    expect(screen.getByText('Your guess')).toBeInTheDocument();
  });
});
