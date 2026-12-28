import * as React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import Runner, { standaloneCreationRequest } from './TimedStandaloneSectionRunner';
import type { TimedSectionController, TimedSectionState } from '@/lib/timedSectionController';
import { TimedSectionError } from '@/lib/timedSectionClient';
import { newManualSectionLaunch } from '@/lib/timedSectionAdoption';
const owner = '10000000-0000-4000-8000-000000000001'; const work = '20000000-0000-4000-8000-000000000001';
let actor = owner;
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: actor } }) }));
vi.mock('@/lib/practiceTestStore', () => ({ getPracticeTestDeviceId: () => 'device-a' }));
vi.mock('@/components/drill/official/OfficialDrillFrame', () => ({ default: ({ header, children, isPaused, onResume }: { header: React.ReactNode; children: React.ReactNode; isPaused: boolean; onResume(): void }) => <div>{header}{isPaused ? <button onClick={onResume}>Resume section</button> : children}</div> }));
vi.mock('@/components/timed/RcTimedReader', () => ({
  RcTimedReader: (props: { item: { passage: { text: string }; question: { questionId: number } }; marks: unknown[]; onMarksChange(next: unknown[]): void; onSelect(letter: string): void; onToggleElimination(letter: string): void; onToggleFlag(): void; blocked: boolean }) =>
    <div data-testid="rc-reader">{props.item.passage.text}
      <span data-testid="mark-count">{props.marks.length}</span>
      <button disabled={props.blocked} onClick={() => props.onSelect('B')}>Pick B</button>
      <button disabled={props.blocked} onClick={() => props.onToggleElimination('A')}>Cross A</button>
      <button disabled={props.blocked} onClick={props.onToggleFlag}>Toggle RC flag</button>
      <button onClick={() => props.onMarksChange([...props.marks, { target: 'passage', start: 0, end: 4, color: 'yellow', kind: 'highlight' }])}>Mark text</button>
    </div>,
}));
vi.mock('@/lib/highlightUtils', async importOriginal => ({ ...(await importOriginal<typeof import('@/lib/highlightUtils')>()), captureSelectionAcross: () => nextCapture }));
let nextCapture: { section: 'stimulus'; start: number; end: number; text: string }[] = [];
vi.mock('@/components/drill/question/QuestionPane', () => ({ default: ({ question, onAnswerSelect, interactionLocked, highlights, onTextSelection, onEliminate, onToggleFlag }: { question: { questionStem: string }; onAnswerSelect(answer: string): void; onEliminate(letter: string): void; onToggleFlag(): void; interactionLocked: boolean; highlights: { start: number; end: number }[]; onTextSelection(regions: unknown[]): boolean }) => <div>{question.questionStem}<span data-testid="lr-marks">{highlights.map(value => `${value.start}-${value.end}`).join(',')}</span><button onClick={() => onTextSelection([])}>Drag select</button><button disabled={interactionLocked} onClick={() => onAnswerSelect('A')}>Select A</button><button disabled={interactionLocked} onClick={() => onEliminate('B')}>Toggle cross B</button><button disabled={interactionLocked} onClick={onToggleFlag}>Toggle LR flag</button></div> }));
function state(phase = 'running'): TimedSectionState {
  return { snapshot: { sitting: { id: work, owner_id: owner, pt: 140, section: 1, kind: 'lr', source_kind: 'manual-canonical', phase, budget_ms: 2100000 }, pending: null },
    questions: [{ qid: 'q1', qnum: 1, questionStem: 'Verified question', stimulus: 'Text', answerChoices: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correctAnswer: 'A', qtype: 'Necessary Assumption', difficulty: 3 }],
    passages: [], currentIndex: 0, answers: { q1: { selected: null, timeMs: 0, flagged: false, switchCount: 0, eliminations: [] } },
  } as unknown as TimedSectionState;
}
let controller: Record<string, ReturnType<typeof vi.fn>>;
let queryClient: QueryClient;
beforeEach(() => {
  actor = owner;
  queryClient = new QueryClient();
  localStorage.clear();
  vi.restoreAllMocks();
  controller = { load: vi.fn().mockResolvedValue(state()), clock: vi.fn().mockReturnValue({ writer: 'active', remainingMs: 2100000, elapsedMs: 100 }),
    pending: vi.fn().mockReturnValue(null), rejection: vi.fn().mockReturnValue(null), create: vi.fn().mockResolvedValue(state('ready')),
    control: vi.fn().mockResolvedValue(state('paused')), checkpoint: vi.fn().mockResolvedValue(state()), close: vi.fn().mockResolvedValue(state('complete')),
    retry: vi.fn().mockResolvedValue(state()), recoverRejected: vi.fn().mockResolvedValue(state('paused')), reportHref: vi.fn().mockReturnValue('/review/section/history') };
});
const factory = () => controller as unknown as TimedSectionController;
function tree(query = '') { return <QueryClientProvider client={queryClient}><MemoryRouter initialEntries={[`/testing/sections/${work}${query}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Routes><Route path="/testing/sections/:sittingId" element={<Runner controllerFactory={factory} />} /><Route path="/testing" element={<div>Testing destination</div>} /><Route path="/rc/results/:sessionId" element={<div>RC finish choices</div>} /></Routes></MemoryRouter></QueryClientProvider>; }
function mount(query = '') { return render(tree(query)); }
function mountStart() {
  vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce(work);
  const handoff = newManualSectionLaunch('lr', 140, 1, 'standard', owner);
  function Setup() {
    const navigate = useNavigate();
    return <button onClick={() => navigate(handoff.href, { state: handoff.state })}>Start from setup</button>;
  }
  return render(<React.StrictMode><QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/setup']}><Routes>
    <Route path="/setup" element={<Setup />} />
    <Route path="/testing/sections/:sittingId" element={<Runner controllerFactory={factory} />} />
  </Routes></MemoryRouter></QueryClientProvider></React.StrictMode>);
}
describe('standalone account section runner', () => {
  it('requires a deliberate Start action even when a creation URL is loaded', async () => {
    controller.load.mockRejectedValue(new TimedSectionError('access', 'Unknown account sitting'));
    mount('?kind=lr&pt=140&section=1&pace=standard');
    const start = await screen.findByRole('button', { name: 'Start section' });
    expect(controller.create).not.toHaveBeenCalled(); expect(controller.control).not.toHaveBeenCalled();
    fireEvent.click(start);
    await waitFor(() => expect(controller.control).toHaveBeenCalledWith(expect.anything(), 'start'));
    expect(controller.create).toHaveBeenCalledTimes(1);
  });
  it('uses one setup action and waits for verified questions before starting under Strict Mode', async () => {
    controller.load.mockRejectedValue(new TimedSectionError('access', 'Unknown account sitting'));
    let finishCreate: (ready: TimedSectionState) => void = () => {};
    controller.create.mockReturnValue(new Promise<TimedSectionState>(resolve => { finishCreate = resolve; }));
    controller.control.mockResolvedValue(state());
    mountStart();
    const start = screen.getByRole('button', { name: 'Start from setup' });
    fireEvent.click(start);
    fireEvent.click(start);
    await waitFor(() => expect(controller.create).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('status')).toHaveTextContent('Opening section');
    expect(controller.control).not.toHaveBeenCalled();
    await act(async () => finishCreate(state('ready')));
    await screen.findByText('Verified question');
    expect(controller.control).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'start');
  });
  it('reads an uncertain Start before replaying its exact command without issuing another start', async () => {
    controller.load.mockRejectedValueOnce(new TimedSectionError('access', 'Unknown account sitting')).mockResolvedValue(state());
    controller.control.mockImplementationOnce(async () => {
      controller.pending.mockReturnValue({ operation: 'start' });
      throw new Error('Lost Start response');
    });
    controller.retry.mockImplementation(async () => { controller.pending.mockReturnValue(null); return state(); });
    mountStart();
    fireEvent.click(screen.getByRole('button', { name: 'Start from setup' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('couldn’t confirm whether your timer started');
    expect(controller.retry).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Check and continue' }));
    await screen.findByText('Verified question');
    expect(controller.load).toHaveBeenCalledTimes(2);
    expect(controller.load.mock.invocationCallOrder[1]).toBeLessThan(controller.retry.mock.invocationCallOrder[0]);
    expect(controller.retry).toHaveBeenCalledTimes(1);
    expect(controller.create).toHaveBeenCalledTimes(1);
    expect(controller.control).toHaveBeenCalledTimes(1);
  });
  it('waits for a fresh Start gesture when an uncertain attempt is confirmed ready without a retained command', async () => {
    controller.load.mockRejectedValueOnce(new TimedSectionError('access', 'Unknown account sitting')).mockResolvedValue(state('ready'));
    controller.control.mockRejectedValueOnce(new Error('Start could not be confirmed'));
    mountStart();
    fireEvent.click(screen.getByRole('button', { name: 'Start from setup' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Check and continue' }));
    expect(await screen.findByRole('button', { name: 'Start section' })).toBeEnabled();
    expect(controller.retry).not.toHaveBeenCalled();
    expect(controller.control).toHaveBeenCalledTimes(1);
  });
  it('does not start a matching old history entry', async () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce(work);
    const { href, state: handoffState } = newManualSectionLaunch('lr', 140, 1, 'standard', owner);
    const [pathname, search] = href.split('?');
    controller.load.mockRejectedValue(new TimedSectionError('access', 'Unknown account sitting'));
    render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={[{ pathname, search: '?' + search, state: handoffState }]}><Routes>
      <Route path="/testing/sections/:sittingId" element={<Runner controllerFactory={factory} />} />
    </Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByRole('button', { name: 'Start section' });
    expect(controller.create).not.toHaveBeenCalled();
    expect(controller.control).not.toHaveBeenCalled();
  });
  it('cannot turn an arbitrary unknown sitting URL into a new account record', async () => {
    controller.load.mockRejectedValue(new TimedSectionError('access', 'Unknown sitting')); mount();
    await screen.findByText('We couldn’t open your section.'); expect(screen.queryByRole('button', { name: 'Start section' })).toBeNull(); expect(controller.create).not.toHaveBeenCalled();
  });
  it('records LR visits, picks, cross changes and flags in order with the checkpoint', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Select A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Toggle cross B' }));
    fireEvent.click(screen.getByRole('button', { name: 'Toggle cross B' }));
    fireEvent.click(screen.getByRole('button', { name: 'Toggle LR flag' }));
    fireEvent.click(screen.getByRole('button', { name: 'Toggle LR flag' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));

    await waitFor(() => expect(controller.checkpoint).toHaveBeenCalledTimes(1));
    expect(controller.checkpoint.mock.calls[0][4]).toEqual([
      { t: 100, k: 'visit', q: 'q1' },
      { t: 100, k: 'pick', q: 'q1', v: 'A' },
      { t: 100, k: 'cross', q: 'q1', v: 'B' },
      { t: 100, k: 'uncross', q: 'q1', v: 'B' },
      { t: 100, k: 'flag', q: 'q1' },
      { t: 100, k: 'unflag', q: 'q1' },
    ]);
  });

  it('checkpoints selected answers before pausing', async () => {
    mount(); await screen.findByText('Verified question'); fireEvent.click(screen.getByRole('button', { name: 'Select A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(controller.control).toHaveBeenCalledWith(expect.anything(), 'pause'));
    expect(controller.checkpoint).toHaveBeenCalledWith(expect.anything(), 0, expect.objectContaining({ q1: expect.objectContaining({ selected: 'A' }) }), undefined, expect.any(Array));
    expect(controller.checkpoint.mock.invocationCallOrder[0]).toBeLessThan(controller.control.mock.invocationCallOrder[0]);
  });
  it('does not pause or close after a failed account checkpoint; exposes exact saved retry', async () => {
    controller.checkpoint.mockImplementation(async () => { controller.pending.mockReturnValue({ operation: 'checkpoint' }); throw new Error('Lost reply'); });
    mount(); await screen.findByText('Verified question'); fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await screen.findByText('We couldn’t confirm your last change. Try again before continuing.'); expect(controller.control).not.toHaveBeenCalled(); expect(controller.close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(controller.retry).toHaveBeenCalledTimes(1));
    expect(controller.checkpoint).toHaveBeenCalledTimes(1);
  });
  it('shows a claim screen instead of opening questions for an expired writer', async () => {
    controller.clock.mockReturnValue({ writer: 'claim-required', remainingMs: 2070000 }); mount();
    await screen.findByRole('button', { name: 'Continue on this device' }); expect(screen.queryByText('Verified question')).toBeNull();
    expect(controller.control).not.toHaveBeenCalled();
  });
  it('can reload a paused section after a failed Resume before a command was retained', async () => {
    controller.load.mockResolvedValue(state('paused'));
    controller.control.mockRejectedValueOnce(new Error('Resume unavailable'));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Resume section' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t open your section.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('button', { name: 'Resume section' });
    expect(controller.load).toHaveBeenCalledTimes(2);
    expect(controller.control).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'resume');
  });
  it('peeks at the number missed, not the score, on a finished manual LR section', async () => {
    const done = state('complete'); (done.snapshot.sitting as unknown as { result: unknown }).result = { correct: 0, total: 1, historyId: 'history' };
    controller.close.mockResolvedValue(done);
    mount(); await screen.findByText('Verified question');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Finish section' })));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Confirm finish' })));
    await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Skip' })));
    fireEvent.click(await screen.findByRole('button', { name: 'Peek at score' }));
    expect(screen.getByText('You missed 1.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip to results' })).toBeInTheDocument();
  });
  it('only exposes reports after complete account authority', async () => {
    controller.load.mockResolvedValue(state('complete')); controller.clock.mockReturnValue({ writer: 'terminal', remainingMs: 0 }); mount();
    await screen.findByRole('button', { name: 'View section report' }); expect(controller.close).not.toHaveBeenCalled();
    expect(screen.queryByText('Verified question')).toBeNull();
  });
  it('goes straight to the report when the student pressed View results', async () => {
    controller.load.mockResolvedValue(state('complete')); controller.clock.mockReturnValue({ writer: 'terminal', remainingMs: 0 });
    controller.reportHref.mockReturnValue('/review/section/history');
    render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={[{ pathname: `/testing/sections/${work}`, state: { viewResults: true } }]}><Routes>
      <Route path="/testing/sections/:sittingId" element={<Runner controllerFactory={factory} />} />
      <Route path="/review/section/:historyId" element={<div>Section report</div>} />
    </Routes></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByText('Section report')).toBeInTheDocument();
    expect(controller.close).not.toHaveBeenCalled();
  });
  it('keeps a finished section on screen when its report is not acknowledged yet, and checks again on request', async () => {
    const rc = state('complete'); rc.snapshot.sitting.kind = 'rc';
    controller.load.mockResolvedValue(rc); controller.clock.mockReturnValue({ writer: 'terminal', remainingMs: 0 });
    controller.reportHref.mockImplementation(() => { throw new Error('Completed section has no acknowledged RC report.'); });
    mount();
    expect(await screen.findByRole('heading', { name: 'Section complete' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'View section report' })).toBeNull();
    controller.reportHref.mockReturnValue('/rc/results/rc-session');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check for your report' })));
    expect(await screen.findByText('RC finish choices')).toBeInTheDocument();
    expect(controller.load).toHaveBeenCalledTimes(2);
  });
  it('rejects malformed creation and arbitrary custom durations', () => {
    expect(standaloneCreationRequest(new URLSearchParams('kind=lr&pt=140&section=1&pace=custom'))).toBeNull();
    expect(standaloneCreationRequest(new URLSearchParams('kind=rc&pt=140x&section=1&pace=standard'))).toBeNull();
  });
  function rcState(): TimedSectionState {
    const rc = state(); rc.snapshot.sitting.kind = 'rc';
    rc.questions = [{ ...rc.questions[0], qid: '501', qtype: 'RC' }];
    rc.answers = { '501': { selected: null, timeMs: 0, flagged: false, switchCount: 0, eliminations: [], attemptId: 'attempt-501' } };
    rc.passages = [{ passageId: 7, preptest: 140, section: 1, setNumber: 1, title: 'T', topic: null, format: null, frameworks: [], difficulty: null,
      text: 'Passage body text for the reader.', summaries: {}, questions: [{ questionId: 501, position: 1, questionType: 'Main Point', questionTypeFamily: 'x', difficulty: null,
        prompt: 'Which one best states the main point?', correctAnswer: 'A', hasWrittenExplanation: false, explanationBlocks: null, totalResponses: null, features: [],
        choices: [{ letter: 'A', text: 'a' }, { letter: 'B', text: 'b' }, { letter: 'C', text: 'c' }, { letter: 'D', text: 'd' }, { letter: 'E', text: 'e' }] }] }] as never;
    return rc;
  }
  const assignedId = '60000000-0000-4000-8000-000000000002';
  function mountAssigned() {
    const url = '/testing/sections/assigned/' + assignedId + '/sitting/' + work + '?pace=double-time';
    return render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={[url]}><Routes>
      <Route path="/testing/sections/assigned/:assignmentId/sitting/:sittingId" element={<Runner controllerFactory={factory} />} />
    </Routes></MemoryRouter></QueryClientProvider>);
  }
  it('shows the exact approved clock on a ready assigned RC sitting before the student starts', async () => {
    const rc = rcState();
    Object.assign(rc.snapshot.sitting, { source_kind: 'assigned-canonical', source_key: 'assignment::' + assignedId,
      budget_ms: 3150000, phase: 'ready' });
    controller.load.mockResolvedValue(rc);
    const running = { ...rc, snapshot: { ...rc.snapshot,
      sitting: { ...rc.snapshot.sitting, phase: 'running' as const } } };
    controller.control.mockResolvedValueOnce(running);
    controller.clock.mockImplementation(s => ({ writer: 'active', remainingMs: s.snapshot.sitting.budget_ms }));
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    mountAssigned();
    expect(await screen.findByText(/52:30\./)).toBeInTheDocument();
    expect(controller.control).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start section' })));
    expect(controller.control).toHaveBeenCalledWith(rc, 'start');
    expect(await screen.findByLabelText('Section time remaining')).toHaveTextContent('52:30');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['student-assignments', owner] });
  });
  it('rejects a manual RC sitting on an assigned section URL', async () => {
    controller.load.mockResolvedValue(rcState());
    mountAssigned();
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t open your section.');
    expect(screen.queryByTestId('rc-reader')).not.toBeInTheDocument();
    expect(controller.control).not.toHaveBeenCalled();
  });

  it('mounts the RC reader with display controls for an RC sitting, and still checkpoints answers to the account', async () => {
    const rc = rcState(); controller.load.mockResolvedValue(rc);
    mount();
    expect((await screen.findByTestId('rc-reader')).textContent).toContain('Passage body text for the reader.');
    expect(screen.getByRole('button', { name: 'Text and display' })).toBeInTheDocument();
    expect(screen.getByLabelText('Find text in passage')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Yellow highlighter' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Passage 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Passage only' })).toBeInTheDocument();
    expect(screen.queryByText('Select A')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pick B' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(controller.checkpoint).toHaveBeenCalled());
    expect(controller.checkpoint).toHaveBeenCalledWith(expect.anything(), 0, expect.objectContaining({ '501': expect.objectContaining({ selected: 'B' }) }), undefined, expect.any(Array));
  });
  it('records the protected RC reader actions using the frozen string question id', async () => {
    controller.load.mockResolvedValue(rcState());
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Pick B' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cross A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Toggle RC flag' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));

    await waitFor(() => expect(controller.checkpoint).toHaveBeenCalledTimes(1));
    expect(controller.checkpoint.mock.calls[0][4]).toEqual([
      { t: 100, k: 'visit', q: '501' },
      { t: 100, k: 'pick', q: '501', v: 'B' },
      { t: 100, k: 'cross', q: '501', v: 'A' },
      { t: 100, k: 'flag', q: '501' },
    ]);
  });

  it('keeps RC marks on this device only: stored locally, never sent in the account checkpoint', async () => {
    localStorage.clear();
    controller.load.mockResolvedValue(rcState());
    const view = mount();
    await screen.findByTestId('rc-reader');
    fireEvent.click(screen.getByRole('button', { name: 'Mark text' }));
    expect(screen.getByTestId('mark-count')).toHaveTextContent('1');
    const key = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).find((name) => name.startsWith('lsatu:timed-section-markers:v1:'));
    expect(key).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(key!)!).rcMarks['7']).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(controller.checkpoint).toHaveBeenCalled());
    expect(JSON.stringify(controller.checkpoint.mock.calls[0][2])).not.toContain('"target":"passage"');
    view.unmount();
    mount();
    await screen.findByTestId('rc-reader');
    expect(screen.getByTestId('mark-count')).toHaveTextContent('1');
  });
  it('groups and persists supported display settings without adding answer aids', async () => {
    controller.load.mockResolvedValue(rcState()); const view = mount(); await screen.findByTestId('rc-reader');
    fireEvent.click(screen.getByRole('button', { name: 'Text and display' }));
    fireEvent.click(screen.getByRole('button', { name: 'Wide' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yellow on navy' }));
    fireEvent.click(screen.getByRole('button', { name: /^Paragraph focus/ }));
    view.unmount(); mount(); await screen.findByTestId('rc-reader');
    fireEvent.click(screen.getByRole('button', { name: 'Text and display' }));
    expect(screen.getByRole('button', { name: 'Wide' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Yellow on navy' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^Paragraph focus/ })).toHaveAttribute('aria-pressed', 'true');
    expect(controller.checkpoint).not.toHaveBeenCalled();
  });
  it('discards malformed or foreign stored marks and restores valid display settings', async () => {
    const valid = { target: 'passage', start: 0, end: 4, color: 'yellow', kind: 'highlight' };
    localStorage.setItem(`lsatu:timed-section-markers:v1:${owner}:${work}`, JSON.stringify({ ownerId: owner, sittingId: work,
      fontScale: 1.3, passageOnly: false, rcMarks: { '7': [valid, null, { ...valid, end: 10000 }, { ...valid, target: 'q999:stem' },
        { ...valid, color: 'red' }, { ...valid, kind: 'script' }, { ...valid, start: -1 }, { ...valid, end: 0 }, { ...valid, start: 0.5 }], '999': [valid] } }));
    controller.load.mockResolvedValue(rcState()); mount();
    await screen.findByTestId('rc-reader');
    expect(screen.getByTestId('mark-count')).toHaveTextContent('1');
    fireEvent.click(screen.getByRole('button', { name: 'Text and display' }));
    expect(within(screen.getByRole('group', { name: 'Text size' })).getAllByRole('button').findIndex(option => option.getAttribute('aria-pressed') === 'true')).toBe(2);
  });
  it('reports a local save failure separately and retries without checkpointing account answers', async () => {
    controller.load.mockResolvedValue(rcState()); mount(); await screen.findByTestId('rc-reader');
    const save = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded'); });
    fireEvent.click(screen.getByRole('button', { name: 'Mark text' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Marks and display settings are not saved on this device');
    expect(screen.getByTestId('mark-count')).toHaveTextContent('1');
    expect(controller.checkpoint).not.toHaveBeenCalled();
    save.mockRestore(); fireEvent.click(screen.getByRole('button', { name: 'Retry saving marks' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(JSON.parse(localStorage.getItem(`lsatu:timed-section-markers:v1:${owner}:${work}`)!).rcMarks['7']).toHaveLength(1);
  });
  it('does not overwrite unread stored marks when device storage cannot be read', async () => {
    const read = vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new Error('Storage denied'); });
    const write = vi.spyOn(localStorage, 'setItem');
    controller.load.mockResolvedValue(rcState()); mount(); await screen.findByTestId('rc-reader');
    expect(document.querySelector('.q-screen')).toHaveAttribute('data-subject', 'rc');
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be restored');
    fireEvent.click(screen.getByRole('button', { name: 'Mark text' }));
    expect(screen.getByTestId('mark-count')).toHaveTextContent('0');
    expect(write).not.toHaveBeenCalled();
    read.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving marks' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
  it('refuses annotation callbacks while the account checkpoint is busy', async () => {
    controller.load.mockResolvedValue(rcState()); controller.checkpoint.mockReturnValue(new Promise(() => {}));
    mount(); await screen.findByTestId('rc-reader');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark text' }));
    expect(screen.getByTestId('mark-count')).toHaveTextContent('0');
  });
  it('closes RC at its acknowledged budget boundary after saving current answers', async () => {
    const rc = state(); rc.snapshot.sitting.kind = 'rc'; controller.load.mockResolvedValue(rc);
    controller.clock.mockReturnValue({ writer: 'active', remainingMs: 0, elapsedMs: 2100000 });
    controller.close.mockImplementation(async () => { controller.clock.mockReturnValue({ writer: 'terminal', remainingMs: 0 }); return state('complete'); });
    mount();
    await waitFor(() => expect(controller.close).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(controller.checkpoint.mock.invocationCallOrder[0]).toBeLessThan(controller.close.mock.invocationCallOrder[0]);
  });
  it.each([3150000, 4200000, 2400000])('uses the acknowledged RC budget %i when expiring without overtime', async budgetMs => {
    const rc = rcState(); rc.snapshot.sitting.budget_ms = budgetMs;
    rc.answers[rc.questions[0].qid].selected = 'B';
    controller.load.mockResolvedValue(rc);
    controller.clock.mockReturnValue({ writer: 'active', remainingMs: 0, elapsedMs: budgetMs });
    controller.checkpoint.mockResolvedValue(rc);
    const done = { ...rc, snapshot: { ...rc.snapshot, sitting: { ...rc.snapshot.sitting, phase: 'complete' } } };
    controller.close.mockImplementation(async () => { controller.clock.mockReturnValue({ writer: 'terminal', remainingMs: 0, elapsedMs: budgetMs }); return done; });
    controller.reportHref.mockReturnValue('/rc/results/rc-session');
    mount();
    await screen.findByText('RC finish choices');
    expect(controller.checkpoint).toHaveBeenCalledWith(expect.objectContaining({ snapshot: expect.objectContaining({ sitting: expect.objectContaining({ budget_ms: budgetMs }) }) }), 0, expect.objectContaining({ [rc.questions[0].qid]: expect.objectContaining({ selected: 'B' }) }), undefined, expect.any(Array));
    expect(controller.checkpoint.mock.invocationCallOrder[0]).toBeLessThan(controller.close.mock.invocationCallOrder[0]);
    expect(controller.control).not.toHaveBeenCalled();
    expect(screen.queryByText(/Overtime/)).toBeNull();
  });
  it('withholds automatic RC close after expiry save failure and resumes only after retained-command acknowledgement', async () => {
    const rc = rcState(); controller.load.mockResolvedValue(rc);
    controller.clock.mockReturnValue({ writer: 'active', remainingMs: 0, elapsedMs: rc.snapshot.sitting.budget_ms });
    controller.checkpoint.mockImplementationOnce(async () => { controller.pending.mockReturnValue({ operation: 'checkpoint' }); throw new Error('Expiry checkpoint lost'); }).mockResolvedValue(rc);
    controller.retry.mockImplementation(async () => { controller.pending.mockReturnValue(null); return rc; });
    const done = { ...rc, snapshot: { ...rc.snapshot, sitting: { ...rc.snapshot.sitting, phase: 'complete' } } };
    controller.close.mockImplementation(async () => { controller.clock.mockReturnValue({ writer: 'terminal', remainingMs: 0 }); return done; });
    controller.reportHref.mockReturnValue('/rc/results/rc-session');
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t confirm your last change.');
    expect(controller.close).not.toHaveBeenCalled();
    expect(screen.queryByText('RC finish choices')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('RC finish choices');
    expect(controller.retry).toHaveBeenCalledTimes(1);
    expect(controller.retry.mock.invocationCallOrder[0]).toBeLessThan(controller.close.mock.invocationCallOrder[0]);
    expect(controller.close).toHaveBeenCalledTimes(1);
  });
  it('keeps LR highlights on this device, cuts overlaps, and restores them after a reload', async () => {
    const view = mount();
    await screen.findByText('Verified question');
    fireEvent.click(screen.getByRole('button', { name: 'Yellow highlighter' }));
    nextCapture = [{ section: 'stimulus', start: 0, end: 4, text: 'Text' }];
    fireEvent.click(screen.getByRole('button', { name: 'Drag select' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pink highlighter' }));
    nextCapture = [{ section: 'stimulus', start: 2, end: 6, text: 'xt ab' }];
    fireEvent.click(screen.getByRole('button', { name: 'Drag select' }));
    expect(screen.getByTestId('lr-marks').textContent).toBe('0-2,2-6');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(controller.checkpoint).toHaveBeenCalled());
    expect(JSON.stringify(controller.checkpoint.mock.calls[0][2])).not.toContain('"section":"stimulus"');
    view.unmount();
    mount();
    await screen.findByText('Verified question');
    expect(screen.getByTestId('lr-marks').textContent).toBe('0-2,2-6');
  });
  it('freezes LR regulation answers before permitting overtime answers', async () => {
    const lr = state(); lr.answers.q1.selected = 'A'; controller.load.mockResolvedValue(lr);
    controller.clock.mockReturnValue({ writer: 'active', remainingMs: 0, elapsedMs: 2100001 });
    controller.checkpoint.mockImplementation(async (_state, _index, _answers, regulation) => ({ ...state(), regulationAnsweredQids: regulation }));
    mount();
    await waitFor(() => expect(controller.checkpoint).toHaveBeenCalledWith(expect.anything(), 0, expect.anything(), ['q1'], expect.any(Array)), { timeout: 2000 });
    await screen.findByText('Overtime +0:01');
    expect(controller.close).not.toHaveBeenCalled();
  });
  it('hides the former account section immediately on an account switch', async () => {
    const view = mount(); await screen.findByText('Verified question');
    controller.load.mockReturnValue(new Promise(() => {}));
    actor = '10000000-0000-4000-8000-000000000002'; view.rerender(tree());
    expect(screen.queryByText('Verified question')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Opening section');
    expect(controller.checkpoint).not.toHaveBeenCalled();
  });
  it('explains that the clock stays stopped when creation is unavailable', async () => {
    controller.load.mockRejectedValue(new TimedSectionError('access', 'Unknown account sitting'));
    controller.create.mockRejectedValue(new TimedSectionError('capability', 'The protected section writer is not available.'));
    mount('?kind=lr&pt=140&section=1&pace=standard');
    fireEvent.click(await screen.findByRole('button', { name: 'Start section' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Your timer hasn’t started.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    expect(controller.control).not.toHaveBeenCalled();
  });
  it('resets busy for a new owner while an old owner command remains in flight', async () => {
    let finishOld: (value: TimedSectionState) => void = () => {};
    controller.checkpoint.mockReturnValue(new Promise<TimedSectionState>(resolve => { finishOld = resolve; }));
    const view = mount(); await screen.findByText('Verified question'); fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(controller.checkpoint).toHaveBeenCalledTimes(1));
    const next = state(); actor = '10000000-0000-4000-8000-000000000002'; next.snapshot.sitting.owner_id = actor;
    controller.load.mockResolvedValue(next); view.rerender(tree());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Select A' })).toBeEnabled());
    await act(async () => finishOld(state()));
    expect(screen.getByRole('button', { name: 'Select A' })).toBeEnabled();
    expect(controller.control).not.toHaveBeenCalled();
  });
  it('keeps storage mechanics off the section header (B6)', async () => {
    let acknowledge: (value: TimedSectionState) => void = () => {};
    controller.checkpoint.mockReturnValue(new Promise<TimedSectionState>(resolve => { acknowledge = resolve; }));
    mount(); await screen.findByText('Verified question');
    fireEvent.click(screen.getByRole('button', { name: 'Select A' }));
    expect(screen.queryByText(/Unsaved changes|Saving answers/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.queryByText(/Unsaved changes|Saving answers/)).toBeNull();
    await act(async () => acknowledge(state()));
    expect(screen.queryByText(/Unsaved changes|Saving answers/)).toBeNull();
  });
  it('acknowledges checkpoint and pause before leaving a running section', async () => {
    mount(); await screen.findByText('Verified question');
    fireEvent.click(screen.getByRole('button', { name: 'Testing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await screen.findByText('Testing destination');
    expect(controller.checkpoint.mock.invocationCallOrder[0]).toBeLessThan(controller.control.mock.invocationCallOrder[0]);
    expect(controller.control).toHaveBeenCalledWith(expect.anything(), 'pause');
  });
  it('stays in recovery when the account cannot acknowledge the exit checkpoint', async () => {
    controller.checkpoint.mockRejectedValue(new Error('Exit save failed'));
    mount(); await screen.findByText('Verified question');
    fireEvent.click(screen.getByRole('button', { name: 'Testing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await screen.findByRole('alert'); expect(screen.queryByText('Testing destination')).toBeNull();
    expect(controller.control).not.toHaveBeenCalled();
  });
});

describe('B4: answers never wait on a save', () => {
  const empty = () => ({ selected: null, timeMs: 0, flagged: false, switchCount: 0, eliminations: [] });
  /** Two questions, as the server knows them. */
  function two(currentIndex = 0, answers: Record<string, unknown> = {}): TimedSectionState {
    const base = state();
    return { ...base, currentIndex,
      questions: [
        { ...base.questions[0], qid: 'q1', questionStem: 'First question' },
        { ...base.questions[0], qid: 'q2', qnum: 2, questionStem: 'Second question' },
      ],
      answers: { q1: empty(), q2: empty(), ...answers } } as unknown as TimedSectionState;
  }
  /** A checkpoint that waits until the test says the server replied. */
  function holdCheckpoint() {
    const replies: Array<(value: TimedSectionState) => void> = [];
    controller.checkpoint.mockImplementation(() => new Promise<TimedSectionState>(resolve => { replies.push(resolve); }));
    return replies;
  }

  it('moves to the next question at once, without waiting for the save', async () => {
    controller.load.mockResolvedValue(two());
    holdCheckpoint();
    mount(); await screen.findByText('First question');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Second question')).toBeTruthy();
    expect(controller.checkpoint).toHaveBeenCalledWith(expect.anything(), 1, expect.anything(), undefined, expect.any(Array));
  });

  it('keeps answering live while a checkpoint is in flight', async () => {
    controller.load.mockResolvedValue(two());
    holdCheckpoint();
    mount(); await screen.findByText('First question');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    // The save is in flight: Finish waits for it, the answers do not.
    expect(screen.getByRole('button', { name: 'Finish section' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Select A' })).not.toBeDisabled();
  });

  it('keeps a change made during an in-flight checkpoint and sends it in the next one', async () => {
    controller.load.mockResolvedValue(two());
    const replies = holdCheckpoint();
    mount(); await screen.findByText('First question');

    // Move on, which starts a save, then answer while it is in flight.
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select A' }));

    // The server acknowledges the two visits with Q2 still blank. The newer
    // pick remains queued as both answer state and an event.
    const acknowledged = two(1);
    const firstEvents = controller.checkpoint.mock.calls[0][4];
    expect(firstEvents.map(({ k, q }) => [k, q])).toEqual([['visit', 'q1'], ['visit', 'q2']]);
    acknowledged.snapshot.sitting.snapshot = { events: firstEvents };
    await act(async () => replies[0](acknowledged));

    expect(screen.getByText('Second question')).toBeTruthy();
    await waitFor(() => expect(controller.checkpoint).toHaveBeenCalledTimes(2));
    const [, index, sent, , recorded] = controller.checkpoint.mock.calls[1];
    expect(index).toBe(1);
    expect(sent.q2).toMatchObject({ selected: 'A' });
    expect(recorded).toEqual([...firstEvents, { t: 100, k: 'pick', q: 'q2', v: 'A' }]);
  });

  it('keeps the question the student moved to when an older save replies', async () => {
    controller.load.mockResolvedValue(two());
    const replies = holdCheckpoint();
    mount(); await screen.findByText('First question');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    // The first save was sent with index 1; the student is back on Q1.
    await act(async () => replies[0](two(1)));

    expect(screen.getByText('First question')).toBeTruthy();
    await waitFor(() => expect(controller.checkpoint).toHaveBeenCalledTimes(2));
    expect(controller.checkpoint.mock.calls[1][1]).toBe(0);
  });

  it('still blocks after a failed checkpoint and offers "Try saving again"', async () => {
    controller.load.mockResolvedValue(two());
    controller.checkpoint.mockRejectedValue(new Error('Save failed'));
    mount(); await screen.findByText('First question');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('We couldn’t save your last change.');
    expect(screen.getByRole('button', { name: 'Try saving again' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Select A' })).toBeNull();
  });

  it('makes Finish wait for the save in flight', async () => {
    controller.load.mockResolvedValue(two());
    const replies = holdCheckpoint();
    mount(); await screen.findByText('First question');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('button', { name: 'Finish section' })).toBeDisabled();

    await act(async () => replies[0](two(1)));
    controller.checkpoint.mockResolvedValue(two(1));
    fireEvent.click(screen.getByRole('button', { name: 'Finish section' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm finish' }));
    await waitFor(() => expect(controller.close).toHaveBeenCalled());
    const lastCheckpoint = Math.max(...controller.checkpoint.mock.invocationCallOrder);
    expect(lastCheckpoint).toBeLessThan(controller.close.mock.invocationCallOrder[0]);
  });
});

describe('B5: confirm before leaving a timed section', () => {
  it('asks before leaving a running section', async () => {
    mount(); await screen.findByText('Verified question');
    fireEvent.click(screen.getByRole('button', { name: 'Testing' }));

    const dialog = screen.getByRole('dialog', { name: 'Leave section' });
    expect(dialog).toHaveTextContent('Leave this section? Your clock pauses, and you can pick up where you left off.');
    expect(controller.checkpoint).not.toHaveBeenCalled();
    expect(controller.control).not.toHaveBeenCalled();
  });

  it('stays on Keep working', async () => {
    mount(); await screen.findByText('Verified question');
    fireEvent.click(screen.getByRole('button', { name: 'Testing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep working' }));

    expect(screen.queryByRole('dialog', { name: 'Leave section' })).toBeNull();
    expect(screen.getByText('Verified question')).toBeTruthy();
    expect(controller.control).not.toHaveBeenCalled();
  });

  it('pauses and leaves on Leave', async () => {
    mount(); await screen.findByText('Verified question');
    fireEvent.click(screen.getByRole('button', { name: 'Testing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));

    await screen.findByText('Testing destination');
    expect(controller.control).toHaveBeenCalledWith(expect.anything(), 'pause');
  });

  it('leaves a paused section at once', async () => {
    controller.load.mockResolvedValue(state('paused'));
    mount(); await screen.findByRole('button', { name: 'Resume section' });
    fireEvent.click(screen.getByRole('button', { name: 'Testing' }));

    await screen.findByText('Testing destination');
    expect(screen.queryByRole('dialog', { name: 'Leave section' })).toBeNull();
  });
});
