import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const reads = vi.hoisted(() => ({ warm: vi.fn(), left: vi.fn(), start: vi.fn(), warmRc: vi.fn(), startRc: vi.fn() }));
const engine = vi.hoisted(() => ({}));
vi.mock('@/contexts/AdaptiveEngineContext', () => ({ useAdaptiveEngine: () => engine }));
vi.mock('@/lib/smartDrillOpen', () => ({ warmSmartDrill: reads.warm, startSmartDrillReads: reads.start }));
vi.mock('@/features/rc/lib/rcSmartDrillOpen', () => ({
  startsRcSmartDrill: (params: URLSearchParams) => ['section=rc', 'start=1', 'smart=1'].every((pair) => params.get(pair.split('=')[0]) === pair.split('=')[1]),
  warmRcSmartDrill: reads.warmRc, startRcSmartDrillReads: reads.startRc,
}));
import { rcSmartDrill } from '@/components/student693/navPeeks';
import { launchDrill } from '@/lib/drillLaunch';
import { useSmartDrillOpen } from './useSmartDrillOpen';

const smart = `/drill?${launchDrill({ kind: 'smart-drill', options: { returnTo: '/classroom' } })}`;
beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); reads.warm.mockReturnValue(reads.left); });
afterEach(() => { vi.useRealTimers(); });

it('gets ready only once Home has settled, and only with drill access', () => {
  const hook = renderHook(({ access }) => useSmartDrillOpen('student-a', access), { initialProps: { access: false } });
  vi.advanceTimersByTime(5000);
  expect(reads.warm).not.toHaveBeenCalled();
  hook.rerender({ access: true });
  expect(reads.warm).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1000);
  expect(reads.warm).toHaveBeenCalledExactlyOnceWith('student-a');
  expect(reads.warmRc).toHaveBeenCalledOnce();
  hook.unmount();
  expect(reads.left).toHaveBeenCalledOnce();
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
  result.current(rcSmartDrill);
  expect(reads.startRc).toHaveBeenCalledExactlyOnceWith('student-a', { pressed: true });
  expect(reads.start).not.toHaveBeenCalled();
});

it('starts nothing before the account is known', () => {
  const { result } = renderHook(() => useSmartDrillOpen(undefined, true));
  result.current(rcSmartDrill);
  expect(reads.startRc).not.toHaveBeenCalled();
});
