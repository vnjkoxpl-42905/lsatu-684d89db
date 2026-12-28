/**
 * The clock an RC Smart Drill starts with, for the press on Home that skips the
 * builder. The builder works the same thing out in RcHubSurface; a test there
 * keeps the two the same.
 */
import { profilePassageSeconds, type TimingMode } from '@/lib/studySettings';
import { RC_STANDARD_SECONDS_PER_PASSAGE, type RcDrillConfig } from './rcTypes';

export interface RcTimingChoice {
  /** The pace in the student's settings. */
  defaultTimingMode: TimingMode;
  /** The pace saved to their account, if they saved one. */
  profileTimingMode: TimingMode | null;
  profileTimingStatus: string;
}

/** Null when the builder has to decide: the account's choice is still loading, or this device's cannot be read. */
export function rcSmartDrillTiming(actorId: string, choice: RcTimingChoice): RcDrillConfig['timing'] | null {
  if (choice.profileTimingStatus === 'loading') return null;
  const pace = profilePassageSeconds(choice.defaultTimingMode) ?? RC_STANDARD_SECONDS_PER_PASSAGE;
  const standard = { mode: 'per_passage_budget' as const, secondsPerPassage: pace };
  let device: { mode?: unknown; seconds?: unknown } | null = null;
  try {
    const stored = localStorage.getItem(`lsatu:rc-timing-default:v1:${actorId}`);
    if (stored) device = JSON.parse(stored) as { mode?: unknown; seconds?: unknown };
    if (stored && (!device || !['untimed', 'standard', 'custom'].includes(String(device.mode))
      || !Number.isSafeInteger(device.seconds) || Number(device.seconds) < 60 || Number(device.seconds) > 3600)) return null;
  } catch { return null; }
  if (choice.profileTimingMode) return choice.profileTimingMode === 'unlimited' ? { mode: 'unlimited' } : standard;
  if (device?.mode === 'standard') return standard;
  if (device?.mode === 'custom') return { mode: 'per_passage_budget', secondsPerPassage: Number(device.seconds) };
  return { mode: 'unlimited' };
}
