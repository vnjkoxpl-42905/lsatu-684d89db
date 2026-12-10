vi.mock('@/hooks/useStudentWorkState', () => ({ useLoadedStudentWorkAcknowledgment: vi.fn(), useLoadedPracticeTestAcknowledgment: vi.fn() }));
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
const mocks = vi.hoisted(() => ({ load: vi.fn(), pending: vi.fn(), review: vi.fn() }));
vi.mock('@/lib/practiceTestStore', () => ({ loadAccountPracticeTestRun: mocks.load }));
vi.mock('@/lib/timedWorkClient', () => ({ TimedWorkClient: class { readPending() { return mocks.pending(); } } }));
vi.mock('./TimedPracticeTestRun', () => ({ default: () => <p>Protected parent</p> }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('@/contexts/QuestionBankContext', () => ({ useQuestionBank: () => ({ isLoading: false }) }));
vi.mock('@/hooks/useUserPermissions', () => ({ useUserPermissions: () => ({ loading: false, has_drill_access: true }) }));
vi.mock('@/components/drill/SectionReviewWalk', () => ({ default: ({ session, initialIndex }: { session: { questionQueue: string[] }; initialIndex: number }) => <div data-testid="walk">{session.questionQueue[initialIndex]}</div> }));
// Partial: the page's import graph now reads other questionLoader exports (CANONICAL_QTYPES) at load.
vi.mock('@/lib/questionLoader', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/questionLoader')>()), questionBank: { getQuestion: () => null } }));
vi.mock('@/lib/practiceTestReview', () => ({ loadPracticeTestReview: mocks.review }));
import PracticeTestRunPage from './PracticeTestRun';
const run = { id: 'run', userId: 'owner', pt: 101, pace: 'standard', sectionSeconds: 2100, legs: [{ kind: 'lr', section: 1, questionCount: 1, correct: 1, completedAt: '2026-09-30T00:00:00Z' }], currentLeg: 1, status: 'complete', breakAfterLeg: 2, breakTaken: true, createdAt: '2026-09-30T00:00:00Z' };
function mount(path = '/testing/test/run') { render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[path]}><Routes><Route path="/testing/test/:runId" element={<PracticeTestRunPage />} /></Routes></MemoryRouter></QueryClientProvider>); }
beforeEach(() => { vi.clearAllMocks(); mocks.pending.mockReturnValue(null); mocks.review.mockResolvedValue([]); });
afterEach(cleanup);
describe('official practice test dispatch', () => {
  it('routes protected rows before mounting a legacy writer', async () => { mocks.load.mockResolvedValue({ ...run, status: 'in-progress', timedContractVersion: 1 }); mount(); expect(await screen.findByText('Protected parent')).toBeTruthy(); expect(mocks.review).not.toHaveBeenCalled(); });
  it('retains the recovery door for creation without an account row', async () => { mocks.pending.mockReturnValue({ operation: 'create' }); mount(); expect(await screen.findByText('Protected parent')).toBeTruthy(); expect(mocks.load).not.toHaveBeenCalled(); });
  it('routes an existing retained checkpoint to protected recovery before a failed account lookup', async () => { mocks.pending.mockReturnValue({ operation: 'checkpoint' }); mount(); expect(await screen.findByText('Protected parent')).toBeTruthy(); expect(mocks.load).not.toHaveBeenCalled(); });
  it('preserves legacy completed reports', async () => { mocks.load.mockResolvedValue(run); mount(); expect(await screen.findByText('Score report')).toBeTruthy(); await waitFor(() => expect(mocks.review).toHaveBeenCalled()); });
  it('excludes earlier in-progress sittings and unsupported contracts from writing', async () => { mocks.load.mockResolvedValue({ ...run, status: 'in-progress' }); mount(); expect(await screen.findByText(/This earlier sitting remains saved/)).toBeTruthy(); expect(screen.queryByText(/Begin section/)).toBeNull(); expect(mocks.review).not.toHaveBeenCalled(); });
  it('fails closed on account read failure', async () => { mocks.load.mockRejectedValue(new Error('Account unavailable')); mount(); expect(await screen.findByRole('alert')).toHaveTextContent('Account unavailable'); expect(screen.queryByText('Protected parent')).toBeNull(); });
  it('lands a Review queue link on its question and keeps the practice link', async () => {
    mocks.load.mockResolvedValue(run);
    mocks.review.mockResolvedValue([{ legIndex: 0, available: true, questions: [
      { id: 'PT101-S1-Q1', number: 1, type: 'Flaw', selected: 'B', correctAnswer: 'B', correct: true, timeMs: 1000, flagged: null, blindReviewAnswer: null, href: '/drill?q=1' },
      { id: 'PT101-S1-Q2', number: 2, type: 'Weaken', selected: null, correctAnswer: 'C', correct: null, timeMs: null, flagged: null, blindReviewAnswer: null, href: '/drill?q=2' },
    ] }]);
    mount('/testing/test/run?leg=0&q=PT101-S1-Q2&returnTo=%2Freview%2Fto-review');
    expect(await screen.findByTestId('walk')).toHaveTextContent('PT101-S1-Q2');
    expect(screen.getByRole('link', { name: 'Practice this question' })).toHaveAttribute('href', '/drill?q=2');
    fireEvent.click(screen.getByRole('button', { name: 'Back to results' }));
    await waitFor(() => expect(screen.queryByTestId('walk')).toBeNull());
    expect(screen.getByRole('button', { name: 'Review PT101.S1.Q2' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to Review' })).toBeTruthy();
  });
  it('names the test once and offers a retry when the questions fail to load', async () => {
    mocks.load.mockResolvedValue(run);
    mocks.review.mockRejectedValueOnce(new Error('offline'));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['PrepTest 101']);
    await waitFor(() => expect(mocks.review).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText('Question results could not be loaded.')).toBeNull());
    // Nothing loaded to review, so nothing offers to review it.
    expect(screen.queryByRole('button', { name: /Review (missed )?questions/ })).toBeNull();
  });
});
