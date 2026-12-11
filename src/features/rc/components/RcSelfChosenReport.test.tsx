import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { buildItems } from '../lib/rcSession';
import type { RcAttempt, RcDrillSession, RcPassage } from '../lib/rcTypes';
import { RcSelfChosenReport } from './RcSelfChosenReport';

const choice = (letter: string, percent: number | null = null) => ({ letter, text: letter, percent });
// Passage 1: Q1 Main point (level 2), Q2 Inference (level 5). Passage 2: Q3 Inference (level 3).
const passages = [
  { passageId: 1, title: 'Tides', preptest: 103, section: 4, difficulty: 3, questions: [
    { questionId: 11, position: 1, correctAnswer: 'A', questionType: 'Main point', difficulty: 2, choices: [choice('A', 62), choice('B', 20)] },
    { questionId: 12, position: 2, correctAnswer: 'C', questionType: 'Inference', difficulty: 5, choices: [choice('A'), choice('C')] },
  ] },
  { passageId: 2, title: 'Glass', preptest: 103, section: 4, difficulty: 4, questions: [
    { questionId: 13, position: 3, correctAnswer: 'D', questionType: 'Inference', difficulty: 3, choices: [choice('D')] },
  ] },
] as unknown as RcPassage[];
const items = buildItems(passages);
const attempt = (questionId: number, selected: string | null, isCorrect: boolean | null, timeMs: number, flagged = false) =>
  [questionId, { sessionId: 's', questionId, passageId: 1, selected, isCorrect, timeMs, flagged, eliminations: [], isFirstAttempt: true }] as [number, RcAttempt];
const attempts = new Map([attempt(11, 'A', true, 60_000), attempt(12, 'B', false, 100_000, true), attempt(13, null, null, 5_000)]);
const session = { id: 's', config: { timing: { mode: 'per_passage_budget', secondsPerPassage: 525 }, timedSectionSittingId: 'sit', clockElapsedSeconds: 1_830 } } as unknown as RcDrillSession;
const review = { sittingId: 'sit', completedAt: 'now', answers: [{ questionId: 11, letter: 'A' as const }, { questionId: 12, letter: 'C' as const }] };

const show = (withReview = true) => render(<MemoryRouter><RcSelfChosenReport session={session} passages={passages} items={items}
  attempts={attempts} review={withReview ? review : null} returnTo="/practice/exams/attempts" /></MemoryRouter>);
const list = () => within(screen.getByRole('region', { name: 'Question review' }));
const row = (number: number) => list().queryByRole('button', { name: new RegExp(`^Q${number}\\b`) });
const filter = (name: RegExp) => screen.getByRole('button', { name });

describe('self-chosen RC report', () => {
  it('shows section totals, marks every answer, and keeps type, level, time and popularity per question', () => {
    show();
    expect(screen.getAllByRole('definition').map(dd => dd.textContent)).toEqual(['2 of 3', '1', '30:30', '1']);
    expect(row(1)).toHaveTextContent(/Main point.*Level 2.*1:00.*A, correct/);
    // 100 seconds against the 75-second pace, then fixed in blind review.
    expect(row(2)).toHaveTextContent(/flagged.*Inference.*Level 5.*0:25 over pace.*Review: C, right.*1:40.*B, missed; correct answer C/);
    expect(row(3)).toHaveTextContent(/0:05.*Blank, missed; correct answer D/);
    expect(row(3)).not.toHaveTextContent('Review:');
    expect(screen.getByText(/1 of 2 right · 2 after review · 1:20 per answer/)).toBeInTheDocument();
    expect(screen.getByText('Difficulty 3')).toBeInTheDocument();
  });

  it('opens what else was saved about a question', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'More about question 1' }));
    expect(screen.getByText(/Kept A/)).toBeVisible();
    expect(within(screen.getAllByRole('group', { name: 'Test takers' })[0]).getByText('62%')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'More about question 2' }));
    expect(screen.getByText(/B to C/)).toBeVisible();
  });

  it('filters by type, difficulty and outcome', () => {
    show();
    const types = within(screen.getByRole('region', { name: 'Missed by question type' })).getAllByRole('button');
    expect(types.map(button => button.textContent)).toEqual(['Inference1 of 1 missed']);
    fireEvent.click(types[0]);
    expect(screen.getByText('2 of 3 questions')).toBeInTheDocument();
    expect(row(1)).toBeNull();
    fireEvent.click(filter(/^Hard/));
    expect(row(2)).not.toBeNull();
    expect(row(3)).toBeNull();
    fireEvent.click(filter(/^Clear filter/));
    expect(screen.getByText('3 of 3 questions')).toBeInTheDocument();
    fireEvent.click(filter(/^Changed in review 1/));
    expect([row(1), row(3)]).toEqual([null, null]);
    expect(row(2)).not.toBeNull();
    fireEvent.click(filter(/^Unanswered 1/));
    expect(row(3)).not.toBeNull();
    expect(row(2)).toBeNull();
  });

  it('leaves every mention of review out when results were opened without it', () => {
    show(false);
    expect(screen.queryByText('Blind review')).toBeNull();
    expect(screen.queryByText(/after review/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Changed in review/ })).toBeNull();
    expect(row(2)).toHaveTextContent(/0:25 over pace.*B, missed; correct answer C/);
    expect(row(2)).not.toHaveTextContent('Review:');
  });
});
