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
const cells = (question: string) => within(screen.getByRole('rowheader', { name: new RegExp(`^${question}\\b`) }).closest('tr')!).getAllByRole('cell').map(cell => cell.textContent);

describe('self-chosen RC report', () => {
  it('shows section totals, marks every answer, and keeps type, level, time and popularity per question', () => {
    show();
    expect(screen.getAllByRole('definition').map(dd => dd.textContent)).toEqual(['1 / 3', '2 / 3', '1', '30:30', '1']);
    expect(screen.getByRole('rowheader', { name: /^Q1\b/ })).toHaveTextContent('Main point · Level 2');
    expect(cells('Q1')).toEqual(['A, right', 'A, right', 'A62% chose it', '1:00']);
    // 100 seconds against the 75-second pace.
    expect(cells('Q2')).toEqual(['B, missed', 'C, rightChanged', 'C', '1:40+0:25 over the 1:15 pace']);
    expect(cells('Q3')).toEqual(['Blank, missed', 'Blank, missed', 'D', '0:05']);
    expect(screen.getByRole('img', { name: 'Flagged' }).closest('tr')).toHaveTextContent('Q2');
    expect(screen.getByText(/Timed 1\/2 · Reviewed 2\/2 · 2:40 recorded · difficulty 3/)).toBeInTheDocument();
  });

  it('lists the weakest question types first and filters by type, difficulty and outcome', () => {
    show();
    const types = within(screen.getByRole('heading', { name: 'By question type' }).parentElement!).getAllByRole('button');
    expect(types.map(button => button.textContent)).toEqual(['Inference 0/2', 'Main point 1/1']);
    fireEvent.click(types[0]);
    expect(screen.getByRole('status')).toHaveTextContent('2 of 3 questions · Inference');
    expect(screen.queryByRole('rowheader', { name: /^Q1\b/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Harder/ }));
    expect(screen.getAllByRole('table')).toHaveLength(1);
    expect(screen.getByRole('rowheader', { name: /^Q2\b/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Changed in review' }));
    expect(screen.getByRole('status')).toHaveTextContent('1 of 3 questions · changed in review');
    fireEvent.click(screen.getByRole('button', { name: 'Changed in review' }));
    expect(screen.getByRole('status')).toHaveTextContent('All 3 questions');
    expect(screen.getAllByRole('table')).toHaveLength(2);
  });

  it('leaves review columns and the review filter out when results were opened without blind review', () => {
    show(false);
    expect(screen.queryByText('Blind review score')).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Reviewed' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Changed in review' })).toBeNull();
    expect(cells('Q2')).toEqual(['B, missed', 'C', '1:40+0:25 over the 1:15 pace']);
  });
});
