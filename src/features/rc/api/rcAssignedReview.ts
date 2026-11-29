import { supabase } from '@/integrations/supabase/client';
import type { TimedLetter } from '@/lib/timedWorkClient';

/**
 * Blind review for an assigned RC section (plan B7, ADR 0037's seal).
 *
 * An assigned section is sealed until the student finishes a blind review:
 * no score, no credited answers. The review lives in its own table,
 * `timed_section_rc_reviews_v1`, written only through
 * `save_timed_rc_review_v1`, which checks ownership, that the sitting is an
 * assigned RC sitting and finished, and the answer shape. The first answers in
 * `rc_attempts` are never touched.
 *
 * The generated Supabase types lag the managed SQL, so the table and function
 * are reached through narrow casts here and nowhere else.
 */

export interface AssignedRcReviewAnswer {
  questionId: number;
  letter: TimedLetter;
  timeMs?: number;
}

export interface AssignedRcReview {
  sittingId: string;
  answers: AssignedRcReviewAnswer[];
  completedAt: string | null;
}

export interface AssignedRcSeal {
  /** True only for a sitting that came from an assignment. Manual sittings are never sealed. */
  assigned: boolean;
  review: AssignedRcReview | null;
}

type Untyped = {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): { maybeSingle(): Promise<{ data: unknown; error: { message: string } | null }> };
    };
  };
  rpc(fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }>;
};
const db = supabase as unknown as Untyped;

const LETTERS = new Set(['A', 'B', 'C', 'D', 'E']);

function toReview(row: unknown): AssignedRcReview | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as { sitting_id?: unknown; answers?: unknown; completed_at?: unknown };
  if (typeof r.sitting_id !== 'string' || !Array.isArray(r.answers)) return null;
  const answers = r.answers.filter((a): a is AssignedRcReviewAnswer =>
    !!a && typeof a === 'object'
    && typeof (a as AssignedRcReviewAnswer).questionId === 'number'
    && LETTERS.has((a as AssignedRcReviewAnswer).letter));
  return {
    sittingId: r.sitting_id,
    answers,
    completedAt: typeof r.completed_at === 'string' ? r.completed_at : null,
  };
}

/** Whether this protected RC sitting is assigned, and its blind review if one exists. */
export async function loadAssignedRcSeal(sittingId: string): Promise<AssignedRcSeal> {
  const sitting = await db.from('timed_section_sittings_v1').select('id,kind,source_kind').eq('id', sittingId).maybeSingle();
  if (sitting.error) throw new Error('Your section could not be checked. Try again.');
  const s = sitting.data as { kind?: string; source_kind?: string } | null;
  if (!s) throw new Error('That section could not be found for this account.');
  const assigned = s.kind === 'rc' && s.source_kind === 'assigned-canonical';
  if (!assigned) return { assigned: false, review: null };
  const review = await db.from('timed_section_rc_reviews_v1').select('sitting_id,answers,completed_at').eq('sitting_id', sittingId).maybeSingle();
  if (review.error) throw new Error('Your blind review could not be loaded. Try again.');
  return { assigned: true, review: toReview(review.data) };
}

/** Sealed means assigned and the blind review is not finished. Fails closed. */
export function isAssignedRcSealed(seal: AssignedRcSeal): boolean {
  return seal.assigned && !seal.review?.completedAt;
}

/** Save progress (`complete` false) or finish the review (`complete` true). A finished review never changes. */
export async function saveAssignedRcReview(
  sittingId: string,
  answers: AssignedRcReviewAnswer[],
  complete: boolean,
): Promise<AssignedRcReview> {
  const payload = answers.map(({ questionId, letter, timeMs }) =>
    timeMs === undefined ? { questionId, letter } : { questionId, letter, timeMs: Math.max(0, Math.round(timeMs)) });
  const { data, error } = await db.rpc('save_timed_rc_review_v1', {
    p_sitting_id: sittingId,
    p_answers: payload,
    p_complete: complete,
  });
  if (error) throw new Error("Your blind review didn't save. Try again.");
  const review = toReview((data as { review?: unknown } | null)?.review);
  if (!review || review.sittingId !== sittingId) throw new Error('Your blind review could not be verified. Try again.');
  if (complete && !review.completedAt) throw new Error('Your blind review could not be finished. Try again.');
  return review;
}
