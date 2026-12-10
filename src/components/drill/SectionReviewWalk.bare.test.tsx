import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SectionReviewWalk from './SectionReviewWalk';

const question = (n: number) => ({
  qid: `q${n}`, pt: 154, section: 1, qnum: n + 10, qtype: 'Flaw', difficulty: 3,
  stimulus: `Stimulus ${n}.`, questionStem: `Stem ${n}`, correctAnswer: 'D',
  answerChoices: { A: 'Alpha', B: 'Bravo', C: 'Charlie', D: 'Delta', E: 'Echo' },
});
const bank = vi.hoisted(() => ({ get: vi.fn() }));
const written = vi.hoisted(() => ({ value: true }));
vi.mock('@/lib/questionLoader', () => ({ questionBank: { getQuestion: bank.get } }));
vi.mock('@/hooks/useLrExplanation', async (original) => ({
  ...(await original<typeof import('@/hooks/useLrExplanation')>()),
  useLrExplanation: () => ({ data: {
    hasAuthored: written.value,
    choices: 'ABCDE'.split('').map((letter) => ({ letter, tag: letter === 'D' ? 'Correct' : 'Too Strong', studentPercent: 20, isCorrect: letter === 'D', text: '' })),
    styles: written.value ? [{ style: 'standard', label: 'Standard', steps: [{ position: 1, label: 'Conclusion', body: 'The step.' }],
      notesByLetter: { A: 'Note for A', B: 'Note for B', C: 'Note for C', D: 'Note for D', E: 'Note for E' } }] : [],
  } }),
}));
vi.mock('@/hooks/useQuestionHighlights', () => ({ useQuestionHighlights: () => ({ highlightsFor: () => [], applySelection: vi.fn(), removeHighlight: vi.fn() }) }));

const session = { questionQueue: ['q1', 'q2'], attempts: new Map([['q1', { selectedAnswer: 'C' }], ['q2', { selectedAnswer: null }]]) };
const br = [{ qid: 'q1', preAnswer: 'C', preCorrect: false, brAnswer: 'B', brRationale: '', brTimeMs: 0, brTouched: true, brChanged: true, correct: false }] as never;
const view = (index = 0, props = {}) => (
  <SectionReviewWalk bare session={session} brResults={br} initialIndex={index} variant="drill" initialTab="actual" useQuestionNumbers onBack={() => {}} {...props} />
);
const notes = () => screen.queryAllByText(/^Note for/).map((n) => n.textContent);
const choice = (letter: string) => screen.getByRole('button', { name: letter });

beforeEach(() => { written.value = true; bank.get.mockImplementation((qid: string) => question(Number(qid.slice(1)))); });

describe('SectionReviewWalk, bare', () => {
  it('opens on the saved answer with why it was wrong and why the right one is right', () => {
    render(view());
    expect(notes()).toEqual(['Note for C', 'Note for D']);
    expect(screen.getAllByText('20% of students')).toHaveLength(5);
    expect(screen.getByRole('img', { name: 'Your answer, incorrect' })).toBeInTheDocument();
    expect(screen.getByText('11.')).toBeInTheDocument();
    // The page around it has the frame, the flag and the step buttons.
    for (const name of [/Flag question/, /Next/, /Section results/]) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(screen.queryByText(/Current question wording/)).not.toBeInTheDocument();
  });

  it('gives nothing away in Try again until the student asks', () => {
    render(view());
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(notes()).toEqual([]);
    expect(screen.queryByText('20% of students')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Argument breakdown' })).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Correct answer' })).not.toBeInTheDocument();
    expect(choice('A')).toBeEnabled();
    fireEvent.click(choice('A'));
    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }));
    expect(notes()).toEqual(['Note for A', 'Note for D']);
    expect(choice('A')).toBeDisabled();
  });

  it('opens the notes that go with the blind review answer', () => {
    render(view());
    fireEvent.click(screen.getByRole('button', { name: 'Blind review' }));
    expect(notes()).toEqual(['Note for B', 'Note for D']);
    expect(screen.getByRole('img', { name: 'Blind review answer, incorrect' })).toBeInTheDocument();
  });

  it('follows the index at once and starts each question on its saved answer', () => {
    const { rerender } = render(view());
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    rerender(view(1));
    expect(screen.getByText('Stem 2')).toBeInTheDocument();
    const views = within(screen.getByRole('group', { name: 'Answer shown' }));
    expect(views.getByRole('button', { name: 'First answer' })).toHaveAttribute('aria-pressed', 'true');
    // This one was never blind reviewed.
    expect(views.queryByRole('button', { name: 'Blind review' })).not.toBeInTheDocument();
    expect(notes()).toEqual(['Note for D']);
  });

  it('names the student to a teacher, and says so when nothing is written', () => {
    written.value = false;
    render(view(0, { pickLabel: "Student's answer" }));
    expect(screen.getByText("Student's answer")).toBeInTheDocument();
    expect(screen.queryByText('Your answer')).not.toBeInTheDocument();
    expect(screen.getByText('No written explanation for this question yet.')).toBeInTheDocument();
  });

  it('says the text is gone without bringing back the exam frame', () => {
    bank.get.mockReturnValue(null);
    render(view());
    expect(screen.getByText('Question text is no longer available.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
