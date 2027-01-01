vi.mock('@/hooks/useStudentWorkState', () => ({ useLoadedStudentWorkAcknowledgment: vi.fn(), useLoadedPracticeTestAcknowledgment: vi.fn() }));
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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

const findResult = vi.fn();
const hasAnswers = vi.fn();
vi.mock('@/lib/assignedSectionAnswers', () => ({
  assignedAnswersReportId: (id: string) => `assignment-${id}`,
  hasSavedAssignmentAnswers: (...args: unknown[]) => hasAnswers(...args),
}));
vi.mock('@/lib/sectionHistory', () => ({ findAssignedSectionHistoryId: (...args: unknown[]) => findResult(...args) }));

const settings = vi.fn();
const profileTiming = vi.hoisted(() => ({ status: 'saved' }));
vi.mock('@/contexts/UserSettingsContext', () => ({
  useUserSettings: () => ({ settings: settings(), profileTimingStatus: profileTiming.status }),
}));

function sectionRow(over: Record<string, unknown> = {}) {
  return {
    id: 'hw-9',
    student_id: 'student-1',
    set_id: 'set-1',
    set_title: 'PT156.S4 (LR)',
    set_description: null,
    question_qids: Array.from({ length: 26 }, (_, i) => `PT156-S4-Q${i + 1}`),
    status: 'assigned',
    created_at: '2026-09-11T00:00:00Z',
    ...over,
  };
}

function Report() {
  const { pathname, search } = useLocation();
  return <p>{`report ${pathname}${search}`}</p>;
}

let client: QueryClient;

function PageHarness() {
  return (
    <QueryClientProvider client={client}><MemoryRouter initialEntries={['/section/hw-9']}>
      <Routes>
        <Route path="/review/section/:historyId" element={<Report />} />
        <Route path="/section/:assignmentId" element={<SectionDirectionsPage />} />
        <Route path="/classroom/:assignmentId" element={<p>classroom detail</p>} />
        <Route path="/history" element={<p>history</p>} />
      </Routes>
    </MemoryRouter></QueryClientProvider>
  );
}

function mount() {
  return render(<PageHarness />);
}

describe('SectionDirectionsPage', () => {
  beforeEach(() => {
    navigate.mockReset();
    findResult.mockReset();
    hasAnswers.mockReset();
    hasAnswers.mockResolvedValue(false);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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
    view.rerender(<PageHarness />);
    expect(screen.getByText('Total Section Time - 70 minutes')).toBeInTheDocument();
    expect(start).toBeEnabled();
    fireEvent.click(start);
    expect(navigate).toHaveBeenCalledTimes(1);
    const launchedUrl = navigate.mock.calls[0][0] as string;
    expect(new URLSearchParams(launchedUrl.slice('/drill?'.length)).get('timer')).toBe('70');

    settings.mockReturnValue({ defaultTimingMode: '35' });
    view.rerender(<PageHarness />);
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
    beforeEach(() => assignment.mockReturnValue({
      assignment: sectionRow({ status: 'completed', completed_at: '2026-12-20T10:00:00Z' }),
      loading: false,
      error: null,
    }));

    it('opens its own saved result, and comes back to Completed work', async () => {
      findResult.mockResolvedValue('history-7');
      mount();
      expect(await screen.findByText('report /review/section/history-7?returnTo=%2Fmy-work%2Fcompleted')).toBeInTheDocument();
      expect(findResult).toHaveBeenCalledWith('student-1', expect.objectContaining({ id: 'hw-9' }), expect.objectContaining({ pt: 156, section: 4 }));
    });

    it('never offers the questions again', () => {
      findResult.mockReturnValue(new Promise(() => {}));
      mount();
      expect(screen.getByRole('status')).toHaveTextContent('Opening your section');
      expect(screen.queryByRole('button', { name: 'GO TO QUESTIONS' })).not.toBeInTheDocument();
    });

    it('opens an older section from its saved answers when no result row exists', async () => {
      findResult.mockResolvedValue(null);
      hasAnswers.mockResolvedValue(true);
      mount();
      expect(await screen.findByText('report /review/section/assignment-hw-9?returnTo=%2Fmy-work%2Fcompleted')).toBeInTheDocument();
    });

    it('says so when there is nothing saved to show, and never opens History', async () => {
      findResult.mockResolvedValue(null);
      mount();
      expect(await screen.findByText(/no saved answers to show/)).toBeInTheDocument();
      expect(screen.queryByText('history')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'BACK TO COMPLETED WORK' }));
      expect(navigate).toHaveBeenCalledWith('/my-work/completed');
    });

    it('says so and tries again when the result cannot be read', async () => {
      findResult.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('history-7');
      mount();
      expect(await screen.findByRole('alert')).toHaveTextContent('could not be opened');
      fireEvent.click(screen.getByRole('button', { name: 'TRY AGAIN' }));
      expect(await screen.findByText(/report \/review\/section\/history-7/)).toBeInTheDocument();
    });
  });
});
