import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssignedRcSeal } from '../api/rcAssignedReview';

const saved = vi.hoisted(() => ({ navigate: vi.fn(), attempts: vi.fn(), passages: vi.fn(), seal: null as unknown as AssignedRcSeal }));
vi.mock('../api/rcProtectedRelease', () => ({ assertRcParentReleased: async () => undefined }));
vi.mock('../api/rcAssignedReview', async () => {
  const actual = await vi.importActual<typeof import('../api/rcAssignedReview')>('../api/rcAssignedReview');
  return { isAssignedRcSealed: actual.isAssignedRcSealed, loadAssignedRcSeal: async () => saved.seal };
});
vi.mock('react-router-dom', async () => ({ ...await vi.importActual('react-router-dom'), useNavigate: () => saved.navigate }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('../api/rcProgress', async () => {
  const actual = await vi.importActual<typeof import('../api/rcProgress')>('../api/rcProgress');
  return {
    getSession: async () => actual.toSession({ id: 'assigned-child', passage_ids: [1188], status: 'completed', excluded_from_analytics: false, user_id: 'owner',
      started_at: '2026-11-29T00:00:00Z', completed_at: '2026-11-29T00:35:00Z', timed_section_sitting_id: 'sitting-1',
      config: { mode: 'section', reveal: 'end_of_set', timerSeconds: 2100, source: 'manual', timedSectionSittingId: 'sitting-1', clockElapsedSeconds: 2100 } } as unknown as Parameters<typeof actual.toSession>[0]),
    getSessionAttempts: async () => {
      saved.attempts();
      return [{ questionId: 10, selected: 'B', isCorrect: false, isFirstAttempt: true, timeMs: 1000 }, { questionId: 20, selected: 'A', isCorrect: true, isFirstAttempt: true, timeMs: 1000 }];
    },
    createSession: vi.fn(), setSessionExcluded: vi.fn(),
  };
});
vi.mock('../lib/rcBank', () => ({ loadPassages: async () => {
  saved.passages();
  return [{ passageId: 1188, title: 'Saved passage', frameworks: [], difficulty: 3,
    questions: [10, 20].map((questionId, index) => ({ questionId, position: index + 1, correctAnswer: 'A', questionType: 'Main point', difficulty: 3,
      choices: [{ letter: 'A', text: 'Right' }, { letter: 'B', text: 'Wrong' }] })) }];
} }));
import { StudentDesign } from '@/components/student693/StudentDesign';
import RcResults from './RcResults';

describe.each([['current design', false], ['redesign', true]])('assigned RC results are sealed until blind review (B7), %s', (_name, redesign) => {
  const open = () => render(<StudentDesign.Provider value={redesign}><MemoryRouter initialEntries={['/rc/results/assigned-child']}><Routes><Route path="/rc/results/:sessionId" element={<RcResults />} /></Routes></MemoryRouter></StudentDesign.Provider>);

  beforeEach(() => { saved.navigate.mockClear(); saved.attempts.mockClear(); saved.passages.mockClear(); });

  it('shows only the way into blind review, and loads no result, before the review is finished', async () => {
    saved.seal = { assigned: true, review: { sittingId: 'sitting-1', answers: [{ questionId: 10, letter: 'A' }], completedAt: null } };
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Blind review' }));
    expect(saved.navigate).toHaveBeenCalledWith('/rc/blind-review/assigned-child');
    expect(screen.queryByText('First answers')).not.toBeInTheDocument();
    expect(saved.attempts).not.toHaveBeenCalled();
    expect(saved.passages).not.toHaveBeenCalled();
  });

  it('opens the report with the blind review result once the review is finished', async () => {
    saved.seal = { assigned: true, review: { sittingId: 'sitting-1', answers: [{ questionId: 10, letter: 'A' }, { questionId: 20, letter: 'A' }], completedAt: '2026-11-29T01:00:00Z' } };
    open();
    expect((await screen.findAllByText('First answers')).length).toBeGreaterThan(0);
    expect(screen.getByText('Blind review won back 1')).toBeInTheDocument();
    expect(screen.getByText('You answered 2 of 2 again')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Blind review' })).not.toBeInTheDocument();
  });

  it('keeps the timed result of a question left alone in blind review', async () => {
    saved.seal = { assigned: true, review: { sittingId: 'sitting-1', answers: [{ questionId: 10, letter: 'A' }], completedAt: '2026-11-29T01:00:00Z' } };
    open();
    expect(await screen.findByText('Blind review won back 1')).toBeInTheDocument();
    expect(screen.getByText('You answered 1 of 2 again')).toBeInTheDocument();
    // Question 20 was right and left alone: it is right after review, and it was not changed.
    expect(screen.getByText(/2 after review/)).toBeInTheDocument();
    expect(screen.queryByText('Review: left blank')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Changed in review/ })).toHaveTextContent('1');
  });

  it('counts a right answer changed to a wrong one in blind review as wrong', async () => {
    saved.seal = { assigned: true, review: { sittingId: 'sitting-1', answers: [{ questionId: 20, letter: 'B' }], completedAt: '2026-11-29T01:00:00Z' } };
    open();
    expect(await screen.findByText('Blind review lost 1')).toBeInTheDocument();
  });

  it('leaves a manual section exactly as before', async () => {
    saved.seal = { assigned: false, review: null };
    open();
    expect((await screen.findAllByText('First answers')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Blind review won/)).not.toBeInTheDocument();
  });
});
