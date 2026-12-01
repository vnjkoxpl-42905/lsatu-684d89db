import { describe, expect, it } from 'vitest';
import { launchDrill, launchFromRouteState, parseDrillLaunch, type DrillLaunch } from './drillLaunch';
import { drillRunSpecFromLaunch } from './drillRunSpec';
import type { FullSectionConfig } from '@/types/drill';

/**
 * A Training Sitting's aids ride on the section launch, so they survive the
 * Testing Centre's in-memory handover, the gate's rewrite into the URL, and a
 * reload. Losing them would start a scored section.
 */
const timer = { mode: '35' as const, isPaused: false, elapsedMs: 0, startedAt: 0 };

describe('Training Sitting launch', () => {
  it('survives being written into a link and read back', () => {
    const launch: DrillLaunch = { kind: 'section', pt: 140, section: 1, training: { anticipation: true, lineByLine: false } };
    const url = launchDrill(launch);
    expect(url).toContain('training=predict');
    expect(parseDrillLaunch(new URLSearchParams(url))).toMatchObject(launch);
  });

  it('reads both aids, and ignores unknown or empty values', () => {
    const read = (value: string) => {
      const launch = parseDrillLaunch(new URLSearchParams(`drill=section&pt=140&section=1&training=${value}`));
      return launch?.kind === 'section' ? launch.training : 'not a section';
    };
    expect(read('predict,lines')).toEqual({ anticipation: true, lineByLine: true });
    expect(read('lines')).toEqual({ anticipation: false, lineByLine: true });
    expect(read('nonsense')).toBeUndefined();
    expect(read('')).toBeUndefined();
  });

  it('comes across from the setup screen handover', () => {
    const config: FullSectionConfig = { pt: 140, section: 1, timer, training: { anticipation: false, lineByLine: true } };
    const launch = launchFromRouteState({ mode: 'full-section', config } as never);
    expect(launch).toMatchObject({ kind: 'section', training: { anticipation: false, lineByLine: true } });
  });

  it('reaches the runner config', () => {
    const spec = drillRunSpecFromLaunch({ kind: 'section', pt: 140, section: 1, training: { anticipation: true, lineByLine: true } });
    expect((spec.config as FullSectionConfig).training).toEqual({ anticipation: true, lineByLine: true });
  });

  it('is absent on an ordinary section', () => {
    const config: FullSectionConfig = { pt: 140, section: 1, timer };
    const launch = launchFromRouteState({ mode: 'full-section', config } as never);
    expect(launch).not.toHaveProperty('training');
    expect(launchDrill({ kind: 'section', pt: 140, section: 1 })).not.toContain('training');
  });
});
