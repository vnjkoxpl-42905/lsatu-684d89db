/**
 * Guided drills that run in the Reading Comprehension player. Every other
 * guided drill draws Logical Reasoning questions, so anything that opens, sizes
 * or assigns a guided drill asks here first: one of these must never be given
 * LR questions.
 */
import type { RcDrillConfig, RcDrillSession } from '@/features/rc/lib/rcTypes';

export interface RcGuidedDrill {
  slug: string;
  title: string;
  /** In the order the student meets them, one question from each passage. */
  set: readonly { passageId: number; questionId: number }[];
}

/**
 * Keyed by `guided_drills.slug`. A run in progress is opened for an
 * assignment-only student only while it matches `set`, so once a drill has been
 * assigned, give a changed set a new slug instead of editing it here.
 */
const RC_GUIDED_DRILLS: readonly RcGuidedDrill[] = [
  {
    slug: 'w1-04-framework-sampler',
    title: 'Framework Sampler',
    set: [
      { passageId: 861, questionId: 6479 }, // PT118.S2.P1 Q1
      { passageId: 453, questionId: 3304 }, // PT127.S4.P1 Q7
      { passageId: 549, questionId: 2630 }, // PT128.S1.P2 Q6
      { passageId: 534, questionId: 2757 }, // PT132.S3.P2 Q8
    ],
  },
];

export function rcGuidedDrill(slug: string | null | undefined): RcGuidedDrill | null {
  return RC_GUIDED_DRILLS.find((drill) => drill.slug === slug) ?? null;
}

export const rcGuidedPassageIds = (drill: RcGuidedDrill) => drill.set.map((entry) => entry.passageId);

/** Untimed, with feedback after each answer. */
export function rcGuidedConfig(drill: RcGuidedDrill, assignmentId?: string | null): RcDrillConfig {
  return {
    reveal: 'per_question',
    timing: { mode: 'unlimited' },
    source: 'assignment',
    questionIds: drill.set.map((entry) => entry.questionId),
    guidedDrill: { slug: drill.slug, ...(assignmentId ? { assignmentId } : {}) },
  };
}

/** True when a saved session asks exactly this drill's passages and questions. */
export function matchesRcGuidedDrill(drill: RcGuidedDrill, session: Pick<RcDrillSession, 'passageIds' | 'config'>): boolean {
  const expected = rcGuidedConfig(drill);
  return session.config.guidedDrill?.slug === drill.slug
    && JSON.stringify(session.passageIds) === JSON.stringify(rcGuidedPassageIds(drill))
    && JSON.stringify(session.config.questionIds) === JSON.stringify(expected.questionIds);
}

/** The drill's own page, where a guided session started and where leaving it goes. */
export function rcGuidedHome(config: Pick<RcDrillConfig, 'guidedDrill'>): { href: string; title: string } | null {
  const guided = config.guidedDrill;
  const drill = rcGuidedDrill(guided?.slug);
  if (!guided || !drill) return null;
  return {
    href: guided.assignmentId ? `/guided/${encodeURIComponent(guided.assignmentId)}` : `/guided-drills/${encodeURIComponent(drill.slug)}`,
    title: drill.title,
  };
}
