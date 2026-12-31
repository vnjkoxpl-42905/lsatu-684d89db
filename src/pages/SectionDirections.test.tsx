vi.mock('@/hooks/useStudentWorkState', () => ({ useLoadedStudentWorkAcknowledgment: vi.fn(), useLoadedPracticeTestAcknowledgment: vi.fn() }));
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import SectionDirectionsPage from './SectionDirections';

const navigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigate };
});

const assignment = vi.fn();
vi.mock('@/hooks/useStudentAssignments', () => ({
  useStudentAssignment: () => assignment(),
}));

const historyId = vi.hoisted(() => vi.fn());
vi.mock('@/lib/sectionHistory', () => ({ fetchAssignedSectionHistoryId: historyId }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'student-1' } }) }));

const settings = vi.fn();
const profileTiming = vi.hoisted(() => ({ status: 'saved' }));
vi.mock('@/contexts/UserSettingsContext', () => ({
  useUserSettings: () => ({ settings: settings(), profileTimingStatus: profileTiming.status }),
}));

function sectionRow(over: Record<string, unknown> = {}) {
  return {
    id: 'hw-9',
    set_id: 'set-1',
    set_title: 'PT156.S4 (LR)',
    set_description: null,
    question_qids: Array.from({ length: 26 }, (_, i) => `PT156-S4-Q${i + 1}`),
    status: 'assigned',
    created_at: '2026-09-11T00:00:00Z',
    ...over,
  };
}

function ReportProbe() {
  const location = useLocation();
  return <p>report {location.pathname}{location.search}</p>;
}

function PageHarness({ client }: { client: QueryClient }) {
  return (
    <QueryClientProvider client={client}><MemoryRouter initialEntries={['/section/hw-9']}>
      <Routes>
        <Route path="/section/:assignmentId" element={<SectionDirectionsPage />} />
        <Route path="/classroom/:assignmentId" element={<p>classroom detail</p>} />
        <Route path="/history" element={<p>history</p>} />
        <Route path="/review/section/:historyId" element={<ReportProbe />} />
      </Routes>
    </MemoryRouter></QueryClientProvider>
  );
}

let client: QueryClient;
function mount() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<PageHarness client={client} />);
}

describe('SectionDirectionsPage', () => {
  beforeEach(() => {
    navigate.mockReset();
    historyId.mockReset();
    profileTiming.status = 'saved';
    settings.mockReturnValue({ defaultTimingMode: '35' });
    assignment.mockReturnValue({ assignment: sectionRow(), loading: false, error: null });
  });

  it('shows the section, the clock, the count, and the LR directions', () => {
    mount();
    expect(screen.getByRole('heading', { name: 'Section 4' })).toBeInTheDocument();
    expect(screen.getByText('Total Section Time - 35 minutes')).toBeInTheDocument();
    expect(screen.getByText('26 Questions')).toBeInTheDocument();
    expect(screen.getByText(/based on the reasoning presented in a brief passage/)).toBeInTheDocument();
  });

  it('offers a way back to home that starts nothing', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Back to home/ }));
    expect(navigate).toHaveBeenCalledWith('/classroom');
  });

  it('starts the section, and only then, on GO TO QUESTIONS', () => {
    mount();
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'GO TO QUESTIONS' }));
    expect(navigate).toHaveBeenCalledTimes(1);
    const url = navigate.mock.calls[0][0] as string;
    expect(url.startsWith('/drill?')).toBe(true);
    const p = new URLSearchParams(url.slice('/drill?'.length));
    expect(p.get('assignment')).toBe('hw-9');
    expect(p.get('timer')).toBeNull();
  });

  it('reads an accommodated clock and carries it onto the launch', () => {
    settings.mockReturnValue({ defaultTimingMode: '52.5' });
    mount();
    expect(screen.getByText('Total Section Time - 52 minutes 30 seconds')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'GO TO QUESTIONS' }));
    const p = new URLSearchParams((navigate.mock.calls[0][0] as string).slice('/drill?'.length));
    expect(p.get('timer')).toBe('52.5');
  });

  it('waits for profile timing before showing or launching the assigned section clock', () => {
    profileTiming.status = 'loading';
    const view = mount();
    const start = screen.getByRole('button', { name: 'GO TO QUESTIONS' });
    expect(start).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Checking profile timing');
    expect(screen.queryByText('Total Section Time - 35 minutes')).not.toBeInTheDocument();
    fireEvent.click(start);
    expect(navigate).not.toHaveBeenCalled();

    settings.mockReturnValue({ defaultTimingMode: '70' });
    profileTiming.status = 'saved';
    view.rerender(<PageHarness client={client} />);
    expect(screen.getByText('Total Section Time - 70 minutes')).toBeInTheDocument();
    expect(start).toBeEnabled();
    fireEvent.click(start);
    expect(navigate).toHaveBeenCalledTimes(1);
    const launchedUrl = navigate.mock.calls[0][0] as string;
    expect(new URLSearchParams(launchedUrl.slice('/drill?'.length)).get('timer')).toBe('70');

    settings.mockReturnValue({ defaultTimingMode: '35' });
    view.rerender(<PageHarness client={client} />);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0][0]).toBe(launchedUrl);
  });

  it.each([
    ['unlimited', 'Untimed section', 'unlimited'],
    ['35', 'Total Section Time - 35 minutes', null],
    ['52.5', 'Total Section Time - 52 minutes 30 seconds', '52.5'],
    ['70', 'Total Section Time - 70 minutes', '70'],
  ])('uses the assigned %s clock before the profile loads', (timing, label, queryTimer) => {
    profileTiming.status = 'loading';
    assignment.mockReturnValue({ assignment: sectionRow({ section_timing_mode: timing }), loading: false, error: null });
    mount();
    expect(screen.getByText(label)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'GO TO QUESTIONS' }));
    const url = new URL(navigate.mock.calls[0][0], 'https://local.test');
    expect(url.searchParams.get('timer')).toBe(queryTimer);
  });

  it('sends a mixed set back to the ordinary assignment page', () => {
    assignment.mockReturnValue({
      assignment: sectionRow({ question_qids: ['PT156-S4-Q1', 'PT101-S2-Q1'] }),
      loading: false,
      error: null,
    });
    mount();
    expect(screen.getByText('classroom detail')).toBeInTheDocument();
  });

  describe('a finished section', () => {
    beforeEach(() => {
      assignment.mockReturnValue({ assignment: sectionRow({ status: 'completed' }), loading: false, error: null });
    });

    it('opens its own report, never the general History page', async () => {
      historyId.mockResolvedValue('hist-7');
      mount();
      expect(await screen.findByText('report /review/section/hist-7?returnTo=%2Fclassroom')).toBeInTheDocument();
      expect(historyId).toHaveBeenCalledWith('student-1', 'hw-9');
      expect(screen.queryByText('history')).not.toBeInTheDocument();
    });

    it('says so when the section has no saved report, and never offers to sit it again', async () => {
      historyId.mockResolvedValue(null);
      mount();
      expect(await screen.findByRole('heading', { name: 'Section finished' })).toBeInTheDocument();
      expect(screen.getByText(/Your answers are still saved/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'GO TO QUESTIONS' })).not.toBeInTheDocument();
    });

    it('offers a retry when the report cannot be found because the read failed', async () => {
      historyId.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('hist-7');
      mount();
      expect(await screen.findByRole('alert')).toHaveTextContent('Your work is still saved');
      fireEvent.click(screen.getByRole('button', { name: 'TRY AGAIN' }));
      expect(await screen.findByText(/report \/review\/section\/hist-7/)).toBeInTheDocument();
    });
  });
});
