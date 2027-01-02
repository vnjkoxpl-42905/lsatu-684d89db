import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssignedRcSeal } from '../api/rcAssignedReview';

const saved = vi.hoisted(() => ({
  navigate: vi.fn(), saveSelfChosen: vi.fn(), save: vi.fn(), seal: null as unknown as AssignedRcSeal, limit: undefined as number[] | undefined,
  activity: vi.fn(),
}));
vi.mock('react-router-dom', async () => ({ ...await vi.importActual('react-router-dom'), useNavigate: () => saved.navigate }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('../api/rcProgress', () => ({
  getSession: async () => ({ id: 'assigned-child', userId: 'owner', status: 'completed', passageIds: [1188], config: { timedSectionSittingId: 'sitting-1', timing: { mode: 'unlimited' }, ...(saved.limit ? { questionIds: saved.limit } : {}) } }),
  getSessionReviewActivity: (...args: unknown[]) => saved.activity(...args),
}));
vi.mock('../api/rcAssignedReview', async () => ({
  RcReviewConflictError: (await vi.importActual<typeof import('../api/rcAssignedReview')>('../api/rcAssignedReview')).RcReviewConflictError,
  loadAssignedRcSeal: async () => saved.seal,
  saveAssignedRcReview: (...args: unknown[]) => saved.save(...args),
  saveSelfChosenRcReview: (...args: unknown[]) => saved.saveSelfChosen(...args),
}));
vi.mock('../lib/rcBank', () => ({ loadPassages: async () => [{ passageId: 1188, title: 'P', text: 'Tides follow the moon.', frameworks: [], difficulty: 3,
  questions: [10, 20, 30, 40, 50].map((questionId, index) => ({ questionId, position: index + 1, correctAnswer: 'A', questionType: 'Main point', difficulty: 3, prompt: `Question ${questionId}`,
    choices: [{ letter: 'A', text: 'a' }, { letter: 'B', text: 'b' }] })) }] }));
// The real reader is covered by its own tests; this stand-in exposes what the page passes it.
vi.mock('@/components/timed/RcTimedReader', () => ({
  RcTimedReader: (props: { item: { question: { questionId: number } }; answer: { selected: string | null; flagged: boolean; eliminations: string[] };
    reviewReason?: string; marks: unknown[]; onSelect(letter: string): void; onToggleFlag(): void; onToggleElimination(letter: string): void;
    onMarksChange(next: unknown[]): void }) =>
    <div data-testid="reader">Q{props.item.question.questionId} picked {props.answer.selected ?? 'none'}
      {props.reviewReason && <p>{props.reviewReason}</p>}
      <span data-testid="aids">{props.answer.flagged ? 'flagged' : 'unflagged'} · crossed {props.answer.eliminations.join('') || 'none'} · marks {props.marks.length}</span>
      <button onClick={() => props.onSelect('B')}>Pick B</button>
      <button onClick={() => props.onToggleFlag()}>Toggle flag</button>
      <button onClick={() => props.onToggleElimination('B')}>Cross B</button>
      <button onClick={() => props.onMarksChange([...props.marks, { target: 'passage', start: 0, end: 5, color: 'pink' }])}>Mark</button></div>,
}));
import RcAssignedBlindReview from './RcAssignedBlindReview';
import { RcReviewConflictError } from '../api/rcAssignedReview';

const open = (query = '') => render(<MemoryRouter initialEntries={[`/rc/blind-review/assigned-child${query}`]}><Routes>
  <Route path="/rc/blind-review/:sessionId" element={<RcAssignedBlindReview />} /></Routes></MemoryRouter>);

describe('assigned RC blind review page (B7)', () => {
  beforeEach(() => {
    saved.navigate.mockClear(); saved.save.mockReset(); saved.saveSelfChosen.mockReset();
    saved.activity.mockReset().mockResolvedValue([]);
    saved.save.mockImplementation(async (_s: string, answers: unknown, complete: boolean) => ({ sittingId: 'sitting-1', answers, completedAt: complete ? 'now' : null }));
    saved.seal = { assigned: true, review: null };
  });

  it('takes fresh answers, saves progress on moving on, and never shows correctness', async () => {
    open();
    expect(await screen.findByTestId('reader')).toHaveTextContent('Q10 picked none');
    fireEvent.click(screen.getByRole('button', { name: 'Pick B' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    await waitFor(() => expect(saved.save).toHaveBeenCalledWith('sitting-1', [expect.objectContaining({ questionId: 10, letter: 'B' })], false));
    expect(screen.getByTestId('reader')).toHaveTextContent('Q20 picked none');
    expect(screen.queryByText(/correct|credited/i)).toBeNull();
  });

  it('reviews only the chosen questions of a limited session', async () => {
    saved.limit = [20, 40];
    open();
    expect(await screen.findByTestId('reader')).toHaveTextContent('Q20 picked none');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    expect(screen.getByTestId('reader')).toHaveTextContent('Q40 picked none');
    saved.limit = undefined;
  });

  it('restores saved progress', async () => {
    saved.seal = { assigned: true, review: { sittingId: 'sitting-1', answers: [{ questionId: 10, letter: 'A' }], completedAt: null } };
    open();
    expect(await screen.findByTestId('reader')).toHaveTextContent('Q10 picked A');
  });

  it('uses saved first-pass activity without making correctness a recommendation', async () => {
    saved.activity.mockResolvedValue([
      { question_id: 10, selected: 'B', flagged: false, time_ms: 3_000, eliminations: [] },
      { question_id: 20, selected: 'A', flagged: true, time_ms: 3_000, eliminations: [] },
    ]);
    open();
    expect(await screen.findByText('1 question worth a second look.')).toBeTruthy();
    expect(saved.activity).toHaveBeenCalledWith('assigned-child', 'owner');
    expect(screen.queryByRole('button', { name: /^Question 1,.*recommended/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Question 2, recommended, current' })).toBeTruthy();
    expect(screen.getByText('You flagged this.')).toBeTruthy();
    expect(screen.getByTestId('reader')).toHaveTextContent('Q20 picked none');
  });

  it('opens on the first recommendation, explains the end of the skip path, and keeps all question buttons usable', async () => {
    saved.activity.mockResolvedValue([20, 40].map((question_id) => ({
      question_id, selected: 'A', flagged: true, time_ms: 3_000, eliminations: [],
    })));
    open();
    const reader = await screen.findByTestId('reader');
    const toggle = screen.getByRole('checkbox', { name: 'Skip to recommended' });
    const next = screen.getByRole('button', { name: 'Next' });
    const notice = 'No more recommended questions. Turn off Skip to see the rest.';
    expect(reader).toHaveTextContent('Q20 picked none');
    expect(toggle).toBeChecked();
    expect(screen.queryByText(notice)).not.toBeInTheDocument();

    await act(async () => fireEvent.click(next));
    expect(reader).toHaveTextContent('Q40 picked none');
    expect(next).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent(notice);
    fireEvent.click(toggle);
    expect(reader).toHaveTextContent('Q40 picked none');
    expect(screen.queryByText(notice)).not.toBeInTheDocument();

    await act(async () => fireEvent.click(next));
    expect(reader).toHaveTextContent('Q50 picked none');
    fireEvent.click(toggle);
    expect(next).toBeDisabled();
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    for (const number of [1, 2, 3, 4, 5]) {
      const button = screen.getByRole('button', { name: new RegExp(`^Question ${number}(,|$)`) });
      if (number === 2 || number === 4) expect(button).toHaveAccessibleName(expect.stringContaining('recommended'));
      else expect(button).not.toHaveAccessibleName(expect.stringContaining('recommended'));
      await act(async () => fireEvent.click(button));
      expect(reader).toHaveTextContent(`Q${number * 10} picked none`);
    }
  });

  it('finishes only after confirming, then opens the results', async () => {
    open();
    await screen.findByTestId('reader');
    fireEvent.click(screen.getByRole('button', { name: 'Finish blind review' }));
    expect(screen.getByRole('dialog', { name: 'Finish blind review' })).toHaveTextContent('0 of 5 answered. The rest keep their timed answer.');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Finish' })));
    await waitFor(() => expect(saved.navigate).toHaveBeenCalledWith('/rc/results/assigned-child', { replace: true }));
    expect(saved.save).toHaveBeenLastCalledWith('sitting-1', [], true);
  });

  it('keeps the student here with a retry when the finish does not save', async () => {
    saved.save.mockImplementation(async (_s: string, _a: unknown, complete: boolean) => {
      if (complete) throw new Error("Your blind review didn't save. Try again.");
      return { sittingId: 'sitting-1', answers: [], completedAt: null };
    });
    open();
    await screen.findByTestId('reader');
    fireEvent.click(screen.getByRole('button', { name: 'Finish blind review' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Finish' })));
    expect(await screen.findByRole('alert')).toHaveTextContent("didn't save");
    expect(saved.navigate).not.toHaveBeenCalled();
  });

  it('opens the report when a self-chosen finish committed but its response was lost', async () => {
    saved.seal = { assigned: false, selfChosen: true, review: null };
    saved.activity.mockResolvedValue([10, 20, 30, 40, 50].map(question_id => ({
      question_id, selected: 'A', flagged: false, time_ms: 3_000, eliminations: [],
    })));
    saved.saveSelfChosen.mockImplementation(async (_s: string, answers: unknown, action: string) => {
      if (action === 'complete') {
        saved.seal = { assigned: false, selfChosen: true, review: { sittingId: 'sitting-1', answers: answers as never, completedAt: 'now' } };
        throw new Error("Your blind review didn't save. Try again.");
      }
      return { sittingId: 'sitting-1', answers, completedAt: null };
    });
    open();
    await screen.findByTestId('reader');
    fireEvent.click(screen.getByRole('button', { name: 'Finish blind review' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Finish' })));
    await waitFor(() => expect(saved.navigate).toHaveBeenCalledWith('/rc/results/assigned-child', { replace: true }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps a self-chosen student here when the finish truly did not save', async () => {
    saved.seal = { assigned: false, selfChosen: true, review: null };
    saved.activity.mockResolvedValue([10, 20, 30, 40, 50].map(question_id => ({
      question_id, selected: 'A', flagged: false, time_ms: 3_000, eliminations: [],
    })));
    saved.saveSelfChosen.mockImplementation(async (_s: string, answers: unknown, action: string) => {
      if (action === 'complete') throw new Error("Your blind review didn't save. Try again.");
      return { sittingId: 'sitting-1', answers, completedAt: null };
    });
    open();
    await screen.findByTestId('reader');
    fireEvent.click(screen.getByRole('button', { name: 'Finish blind review' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Finish' })));
    expect(await screen.findByRole('alert')).toHaveTextContent("didn't save");
    expect(saved.navigate).not.toHaveBeenCalled();
  });

  it('stops a stale tab from overwriting a newer save and reloads it onto that save', async () => {
    saved.seal = { assigned: false, selfChosen: true, revision: 2, review: null };
    saved.activity.mockResolvedValue([10, 20, 30, 40, 50].map(question_id => ({
      question_id, selected: 'A', flagged: false, time_ms: 3_000, eliminations: [],
    })));
    saved.saveSelfChosen.mockImplementation(async () => { throw new RcReviewConflictError('changed'); });
    open();
    expect(await screen.findByTestId('reader')).toHaveTextContent('picked A');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Pick B' })));
    expect(saved.saveSelfChosen).toHaveBeenCalledWith('sitting-1', expect.any(Array), 'save', 2, expect.any(String), expect.any(Object));
    expect(await screen.findByRole('alert')).toHaveTextContent('You changed this review in another tab or window.');
    expect(screen.queryByRole('button', { name: 'Try saving again' })).toBeNull();
    const calls = saved.saveSelfChosen.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Finish blind review' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Finish' })));
    expect(saved.saveSelfChosen).toHaveBeenCalledTimes(calls);
    expect(saved.navigate).not.toHaveBeenCalled();
    // The other tab's save: Q20 is B there. Reloading picks it up.
    saved.seal = { assigned: false, selfChosen: true, revision: 3, review: { sittingId: 'sitting-1', completedAt: null, revision: 3,
      answers: [10, 20, 30, 40, 50].map(questionId => ({ questionId, letter: questionId === 20 ? 'C' : 'A' })) } };
    saved.saveSelfChosen.mockImplementation(async (_s: string, answers: unknown) => ({ sittingId: 'sitting-1', answers, completedAt: null, revision: 4 }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Reload review' })));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Pick B' })));
    expect(saved.saveSelfChosen).toHaveBeenLastCalledWith('sitting-1', expect.any(Array), 'save', 3, expect.any(String), expect.any(Object));
  });

  it('sends a stale tab to the results when another tab finished the review', async () => {
    saved.seal = { assigned: false, selfChosen: true, revision: 1, review: null };
    saved.activity.mockResolvedValue([10, 20, 30, 40, 50].map(question_id => ({
      question_id, selected: 'A', flagged: false, time_ms: 3_000, eliminations: [],
    })));
    saved.saveSelfChosen.mockImplementation(async () => { throw new RcReviewConflictError('finished'); });
    open();
    await screen.findByTestId('reader');
    fireEvent.click(screen.getByRole('button', { name: 'Finish blind review' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Finish' })));
    expect(await screen.findByRole('alert')).toHaveTextContent('You finished this review in another tab or window.');
    fireEvent.click(screen.getByRole('button', { name: 'Open results' }));
    expect(saved.navigate).toHaveBeenCalledWith('/rc/results/assigned-child', { replace: true });
  });

  it('saves flags, cross-outs, highlights and position, and restores them on return', async () => {
    saved.seal = { assigned: false, selfChosen: true, revision: 0, review: null };
    saved.activity.mockResolvedValue([10, 20, 30, 40, 50].map(question_id => ({
      question_id, selected: 'A', flagged: question_id === 10, time_ms: 3_000, eliminations: question_id === 10 ? ['C'] : [],
    })));
    saved.saveSelfChosen.mockImplementation(async (_s: string, answers: unknown) => ({ sittingId: 'sitting-1', answers, completedAt: null, revision: 1 }));
    const view = open();
    await screen.findByTestId('reader');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^(Question )?4(\D|$)/ })));
    expect(screen.getByTestId('reader')).toHaveTextContent('Q40 picked A');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Toggle flag' })));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Cross B' })));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Mark' })));
    const workspace = saved.saveSelfChosen.mock.lastCall![5];
    expect(workspace).toEqual({
      position: 3,
      questions: { 10: { flagged: true, eliminations: ['C'] }, 40: { flagged: true, eliminations: ['B'] } },
      marks: { 1188: [{ target: 'passage', start: 0, end: 5, color: 'pink' }] },
    });
    view.unmount();
    // Reopen from the saved draft: Q10's timed flag was later removed in review.
    saved.seal = { assigned: false, selfChosen: true, revision: 1, review: { sittingId: 'sitting-1', completedAt: null, revision: 1,
      answers: [10, 20, 30, 40, 50].map(questionId => ({ questionId, letter: 'A' as const })),
      workspace: { ...workspace, questions: { 40: { flagged: true, eliminations: ['B'] } } } } };
    open();
    expect(await screen.findByTestId('reader')).toHaveTextContent('Q40 picked A');
    expect(screen.getByTestId('aids')).toHaveTextContent('flagged · crossed B · marks 1');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^(Question )?1(\D|$)/ })));
    expect(screen.getByTestId('aids')).toHaveTextContent('unflagged · crossed none · marks 1');
  });

  it('starts a first review from the marks made under time on this device, and a saved draft replaces them', async () => {
    const key = 'lsatu:timed-section-markers:v1:owner:sitting-1';
    localStorage.setItem(key, JSON.stringify({ ownerId: 'owner', sittingId: 'sitting-1', rcMarks: { 1188: [
      { target: 'passage', start: 0, end: 5, color: 'yellow' },
      { target: 'q20:stem', start: 0, end: 8, color: 'orange', kind: 'underline' },
      { target: 'passage', start: 0, end: 500, color: 'yellow' },
    ] } }));
    saved.seal = { assigned: false, selfChosen: true, revision: 0, review: null };
    saved.activity.mockResolvedValue([10, 20, 30, 40, 50].map(question_id => ({ question_id, selected: 'A', flagged: false, time_ms: 3_000, eliminations: [] })));
    saved.saveSelfChosen.mockImplementation(async (_s: string, answers: unknown) => ({ sittingId: 'sitting-1', answers, completedAt: null, revision: 1 }));
    let view = open();
    // The out-of-range mark is dropped; the passage mark and the Q20 underline carry over.
    expect(await screen.findByTestId('aids')).toHaveTextContent('marks 2');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    expect(saved.saveSelfChosen.mock.lastCall![5].marks).toEqual({ 1188: [
      { target: 'passage', start: 0, end: 5, color: 'yellow' }, { target: 'q20:stem', start: 0, end: 8, color: 'orange', kind: 'underline' },
    ] });
    view.unmount();
    // The student cleared every mark in review: the draft says so, and the timed marks stay gone.
    saved.seal = { assigned: false, selfChosen: true, revision: 1, review: { sittingId: 'sitting-1', completedAt: null, revision: 1,
      answers: [], workspace: { position: 0, questions: {}, marks: {} } } };
    view = open();
    expect(await screen.findByTestId('aids')).toHaveTextContent('marks 0');
    view.unmount();
    // Marks saved by another account on this device never appear.
    localStorage.setItem(key, JSON.stringify({ ownerId: 'someone-else', sittingId: 'sitting-1', rcMarks: { 1188: [{ target: 'passage', start: 0, end: 5, color: 'pink' }] } }));
    saved.seal = { assigned: false, selfChosen: true, revision: 0, review: null };
    open();
    expect(await screen.findByTestId('aids')).toHaveTextContent('marks 0');
    localStorage.removeItem(key);
  });

  it('sends a finished review straight to the results', async () => {
    saved.seal = { assigned: true, review: { sittingId: 'sitting-1', answers: [], completedAt: 'then' } };
    open();
    await waitFor(() => expect(saved.navigate).toHaveBeenCalledWith('/rc/results/assigned-child', { replace: true }));
  });

  it('keeps every timed answer and flag through a saved draft and one revision', async () => {
    saved.seal = { assigned: false, selfChosen: true, review: null };
    saved.activity.mockResolvedValue([10, 20, 30, 40, 50].map(question_id => ({
      question_id, selected: 'A', flagged: question_id === 20, time_ms: 3_000, eliminations: [],
    })));
    const view = open('?returnTo=%2Fpractice%2Fexams%2Fattempts');
    expect(await screen.findByTestId('reader')).toHaveTextContent('Q20 picked A');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Pick B' })));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save and leave review' })));
    await waitFor(() => expect(saved.navigate).toHaveBeenCalledWith('/rc/results/assigned-child?returnTo=%2Fpractice%2Fexams%2Fattempts', { replace: true }));
    const expected = [10, 20, 30, 40, 50].map(questionId => expect.objectContaining({
      questionId, letter: questionId === 20 ? 'B' : 'A',
    }));
    expect(saved.saveSelfChosen).toHaveBeenLastCalledWith('sitting-1', expected, 'save', 0, expect.any(String), expect.any(Object));
    view.unmount();
    saved.seal.review = { sittingId: 'sitting-1', answers: saved.saveSelfChosen.mock.lastCall![1], completedAt: null };
    open();
    expect(await screen.findByTestId('reader')).toHaveTextContent('Q20 picked B');
    fireEvent.click(screen.getByRole('button', { name: 'Finish blind review' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Finish' })));
    expect(saved.saveSelfChosen).toHaveBeenLastCalledWith('sitting-1', expected, 'complete', 0, expect.any(String), {});
  });

  it('refuses an ineligible sitting', async () => {
    saved.seal = { assigned: false, review: null };
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('Blind review is unavailable for this section.');
  });
});
