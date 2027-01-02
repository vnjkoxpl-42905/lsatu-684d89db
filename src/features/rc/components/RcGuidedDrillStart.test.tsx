import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { rcGuidedConfig, rcGuidedDrill, rcGuidedPassageIds } from '@/lib/rcGuidedDrills';
import type { RcDrillSession } from '../lib/rcTypes';

const m = vi.hoisted(() => ({
  user: 'student', navigate: vi.fn(), list: vi.fn(), open: vi.fn(), complete: vi.fn(), read: vi.fn(), started: vi.fn(), toast: vi.fn(),
}));
vi.mock('react-router-dom', async () => ({ ...await vi.importActual('react-router-dom'), useNavigate: () => m.navigate }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: m.user } }) }));
vi.mock('sonner', () => ({ toast: { error: m.toast } }));
vi.mock('@/lib/guidedDrills', () => ({ markCardRead: m.read, markStarted: m.started }));
vi.mock('../api/rcGuidedRuns', () => ({ listRcGuidedRuns: m.list, openRcGuidedRun: m.open, completeRcGuidedAssignment: m.complete }));
vi.mock('@/components/drill/GuidedDrillLaunchFrame', () => ({
  GuidedDrillLaunchFrame: ({ onStart }: { onStart(): void }) =>
    <div><p>Instructions</p><button onClick={onStart}>Start drill</button></div>,
}));
import { RcGuidedDrillStart } from './RcGuidedDrillStart';

const drill = rcGuidedDrill('w1-04-framework-sampler')!;
const run = (over: Partial<RcDrillSession> = {}, at?: number): RcDrillSession => ({
  id: 'run-1', userId: 'student', status: 'in_progress', excludedFromAnalytics: false, startedAt: '2027-01-02T12:00:00Z', completedAt: null,
  passageIds: rcGuidedPassageIds(drill), config: { ...rcGuidedConfig(drill, 'ga-1'), ...(at !== undefined ? { currentQuestionIndex: at } : {}) }, ...over,
});
const page = (status: 'assigned' | 'started' | 'completed' = 'assigned') => (
  <RcGuidedDrillStart drill={drill} assignment={{ id: 'ga-1', status }} src="/x.html" returnTo="/guided/ga-1" onReturn={vi.fn()} />
);
const PLAYER = '/rc/drill?sessionId=run-1&returnTo=%2Fguided%2Fga-1';

beforeEach(() => {
  vi.resetAllMocks();
  m.user = 'student';
  m.list.mockResolvedValue([]);
  m.open.mockResolvedValue(run());
  m.complete.mockResolvedValue(undefined);
});

describe('starting an RC guided drill', () => {
  it('marks the assignment started and opens its own run in the RC player', async () => {
    render(page());
    const button = await screen.findByRole('button', { name: 'Start drill' });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(m.navigate).toHaveBeenCalledWith(PLAYER));
    expect(m.open).toHaveBeenCalledTimes(1);
    expect(m.open).toHaveBeenCalledWith('student', drill, 'ga-1', expect.any(String));
    expect(m.started).toHaveBeenCalledWith('ga-1');
  });

  it('says where a saved run resumes and does not start the assignment again', async () => {
    m.list.mockResolvedValue([run({}, 2)]);
    render(page('started'));
    expect(await screen.findByText('Your work is saved. Start opens question 3 of 4.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start drill' }));
    await waitFor(() => expect(m.navigate).toHaveBeenCalledWith(PLAYER));
    expect(m.started).not.toHaveBeenCalled();
  });

  it('stays here when Start fails, and tries again with the same run id', async () => {
    m.open.mockRejectedValueOnce(new Error('offline'));
    render(page());
    const button = await screen.findByRole('button', { name: 'Start drill' });
    fireEvent.click(button);
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    expect(m.navigate).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(m.navigate).toHaveBeenCalledTimes(1));
    expect(m.open.mock.calls[1][3]).toBe(m.open.mock.calls[0][3]);
  });

  it('never offers Start when saved work could not be read', async () => {
    m.list.mockRejectedValueOnce(new Error('offline'));
    render(page());
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not check your saved work');
    expect(screen.queryByRole('button', { name: 'Start drill' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Start drill' })).toBeInTheDocument();
  });

  it('shows a finished run, finishes an assignment that was missed, and can run again', async () => {
    m.list.mockResolvedValue([run({ status: 'completed', completedAt: '2027-01-02T12:30:00Z' })]);
    render(page('started'));
    fireEvent.click(await screen.findByRole('button', { name: 'Results and review' }));
    expect(m.navigate).toHaveBeenCalledWith('/rc/results/run-1?returnTo=%2Fguided%2Fga-1');
    expect(m.complete).toHaveBeenCalledWith('student', expect.objectContaining({ id: 'run-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Do this drill again' }));
    await waitFor(() => expect(m.open).toHaveBeenCalledTimes(1));
    expect(m.started).not.toHaveBeenCalled();
  });

  it('drops the last account saved work when the account changes', async () => {
    let late!: (value: RcDrillSession[]) => void;
    m.list.mockImplementationOnce(() => new Promise((resolve) => { late = resolve; }));
    const view = render(page());
    m.user = 'other';
    view.rerender(page());
    await screen.findByRole('button', { name: 'Start drill' });
    await act(async () => late([run({}, 2)]));
    expect(screen.queryByText(/Your work is saved/)).toBeNull();
  });
});
