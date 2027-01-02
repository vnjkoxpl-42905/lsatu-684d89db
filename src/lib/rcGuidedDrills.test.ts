import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { assertRcQuestionLimit, buildItems, rcQuestionLimit } from '@/features/rc/lib/rcSession';
import type { RcPassage } from '@/features/rc/lib/rcTypes';
import { matchesRcGuidedDrill, rcGuidedConfig, rcGuidedDrill, rcGuidedHome, rcGuidedPassageIds } from './rcGuidedDrills';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { resolveGuidedDrillQidsForLevel, type GuidedDrill } from './guidedDrills';

const drill = rcGuidedDrill('w1-04-framework-sampler')!;
const load = (preptest: number) => (JSON.parse(readFileSync(`public/data/rc/RC-PT${preptest}.json`, 'utf8')) as { passages: RcPassage[] }).passages;

describe('Framework Sampler', () => {
  it('asks the one chosen question on each of the four chosen passages', () => {
    const bank = [118, 127, 128, 132].flatMap(load);
    const passages = rcGuidedPassageIds(drill).map((id) => bank.find((p) => p.passageId === id)!);
    const config = rcGuidedConfig(drill);
    assertRcQuestionLimit(passages, config);
    expect(buildItems(passages, rcQuestionLimit(config)).map(({ passage, question }) =>
      [passage.preptest, passage.section, passage.setNumber, question.position, question.questionType, question.correctAnswer, passage.frameworks])).toEqual([
      [118, 2, 1, 1, 'Main Point', 'D', ['Problem / Solution']],
      [127, 4, 1, 7, 'Primary Purpose', 'C', ['Challenge Position']],
      [128, 1, 2, 6, 'Main Point', 'A', ['Old / New']],
      [132, 3, 2, 8, 'Main Point', 'E', ['Present Debate']],
    ]);
  });

  it('is untimed, gives feedback after each answer, and names its assignment', () => {
    expect(rcGuidedConfig(drill, 'ga-1')).toMatchObject({
      reveal: 'per_question', timing: { mode: 'unlimited' }, source: 'assignment',
      guidedDrill: { slug: drill.slug, assignmentId: 'ga-1' },
    });
    expect(rcGuidedHome(rcGuidedConfig(drill, 'ga-1'))).toEqual({ href: '/guided/ga-1', title: 'Framework Sampler' });
    expect(rcGuidedHome(rcGuidedConfig(drill))?.href).toBe('/guided-drills/w1-04-framework-sampler');
    expect(rcGuidedHome({})).toBeNull();
  });

  it('matches only a session that asks exactly its own questions', () => {
    const saved = { passageIds: rcGuidedPassageIds(drill), config: rcGuidedConfig(drill, 'ga-1') };
    expect(matchesRcGuidedDrill(drill, saved)).toBe(true);
    expect(matchesRcGuidedDrill(drill, { ...saved, passageIds: [...saved.passageIds, 999] })).toBe(false);
    expect(matchesRcGuidedDrill(drill, { ...saved, config: { ...saved.config, questionIds: undefined } })).toBe(false);
    expect(matchesRcGuidedDrill(drill, { ...saved, config: { ...saved.config, guidedDrill: undefined } })).toBe(false);
  });

  it('is never given Logical Reasoning questions, even with an empty bank filter', () => {
    expect(resolveGuidedDrillQidsForLevel({ drill: { slug: drill.slug, bank_filter: {} } as GuidedDrill }))
      .toMatchObject({ qids: [], warning: 'empty' });
  });
});

describe('Framework Sampler instructions page', () => {
  const html = readFileSync('public/guided-drill-html/04_framework_sampler_drill.html', 'utf8');
  const copy = html.slice(html.indexOf('<body')).replace(/<[^>]+>/g, ' ');

  it('starts and returns through the app and walks the four steps in order', () => {
    expect(html).toContain('data-start-drill="true"');
    expect(html).toContain('data-return="true"');
    expect([...html.matchAll(/<div data-step="(\d)"/g)].map((m) => m[1])).toEqual(['1', '2', '3', '4']);
    // Every sentence of the practice passage has its own reply.
    expect(html.match(/class="s"/g)).toHaveLength(10);
    expect(html.slice(html.indexOf('const why = ['), html.indexOf('];', html.indexOf('const why = ['))).match(/^ {6}'/gm)).toHaveLength(10);
  });

  it('does not give away which passage uses which framework, or use retired words', () => {
    expect(copy).not.toMatch(/Disaster|Tutuola|Bankruptcy|Bombardment/i);
    expect(copy).not.toMatch(/[\u2013\u2014]|\bprompts?\b|worked example|\bpatterns?\b|\bbriefing\b|\bmanual\b|\bbeats?\b|Logic Games/i);
  });
});
