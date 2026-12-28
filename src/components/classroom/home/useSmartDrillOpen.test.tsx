import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const reads = vi.hoisted(() => ({ warm: vi.fn(), left: vi.fn(), start: vi.fn() }));
const engine = vi.hoisted(() => ({}));
vi.mock('@/contexts/AdaptiveEngineContext', () => ({ useAdaptiveEngine: () => engine }));
vi.mock('@/lib/smartDrillOpen', () => ({ warmSmartDrill: reads.warm, startSmartDrillReads: reads.start }));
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
