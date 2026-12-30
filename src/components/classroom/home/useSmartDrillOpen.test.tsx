import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const reads = vi.hoisted(() => ({ warm: vi.fn(), left: vi.fn(), start: vi.fn(), readyRc: vi.fn(), leftRc: vi.fn(), startRc: vi.fn(), openRc: vi.fn() }));
const engine = vi.hoisted(() => ({}));
vi.mock('@/contexts/AdaptiveEngineContext', () => ({ useAdaptiveEngine: () => engine }));
vi.mock('@/contexts/UserSettingsContext', () => ({ useUserSettings: () => ({ settings: { defaultTimingMode: '52.5' }, profileTimingMode: '52.5', profileTimingStatus: 'saved' }) }));
vi.mock('@/lib/smartDrillOpen', () => ({ warmSmartDrill: reads.warm, startSmartDrillReads: reads.start }));
vi.mock('@/features/rc/lib/rcSmartDrillOpen', () => ({
  startsRcSmartDrill: (params: URLSearchParams) => ['section=rc', 'start=1', 'smart=1'].every((pair) => params.get(pair.split('=')[0]) === pair.split('=')[1]),
  readyRcSmartDrill: reads.readyRc, startRcSmartDrillReads: reads.startRc, openReadyRcSmartDrill: reads.openRc,
}));
import { rcSmartDrill } from '@/components/student693/navPeeks';
import { launchDrill } from '@/lib/drillLaunch';
import { useSmartDrillOpen } from './useSmartDrillOpen';

const smart = `/drill?${launchDrill({ kind: 'smart-drill', options: { returnTo: '/classroom' } })}`;
beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); reads.warm.mockReturnValue(reads.left); reads.readyRc.mockReturnValue(reads.leftRc); reads.openRc.mockReturnValue(null); });
afterEach(() => { vi.useRealTimers(); });

it('gets ready only once Home has settled, and only with drill access', () => {
  const hook = renderHook(({ access }) => useSmartDrillOpen('student-a', access), { initialProps: { access: false } });
  vi.advanceTimersByTime(5000);
  expect(reads.warm).not.toHaveBeenCalled();
  hook.rerender({ access: true });
  expect(reads.warm).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1000);
  expect(reads.warm).toHaveBeenCalledExactlyOnceWith('student-a');
  expect(reads.readyRc).toHaveBeenCalledExactlyOnceWith('student-a');
  hook.unmount();
  expect(reads.left).toHaveBeenCalledOnce();
  expect(reads.leftRc).toHaveBeenCalledOnce();
});

it('reads RC history again when the student comes back to Home after a while away', () => {
  const back = () => document.dispatchEvent(new Event('visibilitychange'));
  const hook = renderHook(() => useSmartDrillOpen('student-a', true));
  back();
  expect(reads.readyRc).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1000);
  vi.advanceTimersByTime(30_000);
  back();
  expect(reads.readyRc).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1);
  back();
  expect(reads.readyRc).toHaveBeenCalledTimes(2);
  hook.unmount();
  vi.advanceTimersByTime(60_000);
  back();
  expect(reads.readyRc).toHaveBeenCalledTimes(2);
});

it('starts the reads for the LR Smart Drill link and nothing else', () => {
  const { result } = renderHook(() => useSmartDrillOpen('student-a', true));
  result.current('/classroom/work');
  result.current('/drill?drill=type-drill');
  result.current('/reading/smart?drill=smart-drill');
  expect(reads.start).not.toHaveBeenCalled();
  result.current(smart);
  expect(reads.start).toHaveBeenLastCalledWith('student-a', engine, { pressed: true, resuming: false });
  result.current(`${smart}&run=abc`);
  expect(reads.start).toHaveBeenLastCalledWith('student-a', engine, { pressed: true, resuming: true });
});

it('starts the RC reads for the RC button on Home and nothing else', () => {
  const { result } = renderHook(() => useSmartDrillOpen('student-a', true));
  result.current(smart);
  result.current('/practice/drills?section=rc');
  result.current('/practice/drills?section=rc&passages=1188&start=1');
  result.current('/rc/drill?sessionId=abc');
  expect(reads.startRc).not.toHaveBeenCalled();
  reads.start.mockClear();
  expect(result.current(rcSmartDrill)).toBe(rcSmartDrill);
  expect(reads.startRc).toHaveBeenCalledExactlyOnceWith('student-a');
  expect(reads.start).not.toHaveBeenCalled();
});

it('goes straight to the player when the RC drill could be opened on the press, and only once', () => {
  reads.openRc.mockReturnValue('/rc/drill?sessionId=abc');
  const { result, rerender } = renderHook(() => useSmartDrillOpen('student-a', true));
  expect(result.current(rcSmartDrill)).toBe('/rc/drill?sessionId=abc');
  const [user, link, timing] = reads.openRc.mock.calls[0];
  expect([user, link.get('section'), timing]).toEqual(['student-a', 'rc', { mode: 'per_passage_budget', secondsPerPassage: 788 }]);
  rerender();
  expect(result.current(rcSmartDrill)).toBeNull();
  expect(reads.openRc).toHaveBeenCalledTimes(1);
  expect(reads.startRc).not.toHaveBeenCalled();
  expect(result.current('/schedule')).toBe('/schedule');
});

it('starts nothing before the account is known', () => {
  const { result } = renderHook(() => useSmartDrillOpen(undefined, true));
  result.current(rcSmartDrill);
  expect(reads.startRc).not.toHaveBeenCalled();
});
