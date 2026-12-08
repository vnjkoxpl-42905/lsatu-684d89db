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
  /** Self-chosen reviews only: the write count the next save must build on. */
  revision?: number;
  /** Self-chosen drafts only: saved flags, cross-outs, highlights and position, unparsed. */
  workspace?: unknown;
}

export interface AssignedRcSeal {
  assigned: boolean;
  selfChosen?: boolean;
  skipped?: boolean;
  /** Self-chosen reviews only: the revision a save from this read must name. */
  revision?: number;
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
  const r = row as { sitting_id?: unknown; answers?: unknown; completed_at?: unknown; revision?: unknown; workspace?: unknown };
  if (typeof r.sitting_id !== 'string' || !Array.isArray(r.answers)) return null;
  const answers = r.answers.filter((a): a is AssignedRcReviewAnswer =>
    !!a && typeof a === 'object'
    && typeof (a as AssignedRcReviewAnswer).questionId === 'number'
    && LETTERS.has((a as AssignedRcReviewAnswer).letter));
  return {
    sittingId: r.sitting_id,
    answers,
    completedAt: typeof r.completed_at === 'string' ? r.completed_at : null,
    ...(Number.isSafeInteger(r.revision) && (r.revision as number) >= 0 ? { revision: r.revision as number } : {}),
    ...(r.workspace !== undefined ? { workspace: r.workspace } : {}),
  };
}

/**
 * Another tab or window wrote this self-chosen review after this one last read
 * it. `finished` means that write finished or skipped the review.
 */
export class RcReviewConflictError extends Error {
  constructor(readonly kind: 'changed' | 'finished') {
    super(kind === 'finished'
      ? "You finished this review in another tab or window. Changes made here weren't saved."
      : "You changed this review in another tab or window. Reload to continue from your latest save. Changes made here after that weren't saved.");
    this.name = 'RcReviewConflictError';
  }
}

/** Resolve the sitting's review gate, preserving previously revealed manual sections. */
export async function loadAssignedRcSeal(sittingId: string): Promise<AssignedRcSeal> {
  const sitting = await db.from('timed_section_sittings_v1').select('id,kind,source_kind').eq('id', sittingId).maybeSingle();
  if (sitting.error) throw new Error('Your section could not be checked. Try again.');
  const s = sitting.data as { kind?: string; source_kind?: string } | null;
  if (!s) throw new Error('That section could not be found for this account.');
  const assigned = s.kind === 'rc' && s.source_kind === 'assigned-canonical';
  if (!assigned) {
    if (s.kind !== 'rc' || s.source_kind !== 'manual-canonical') return { assigned: false, review: null };
    const row = await db.from('self_chosen_rc_reviews_v1').select('sitting_id,answers,completed_at,state,revision,workspace')
      .eq('sitting_id', sittingId).maybeSingle();
    if (row.error) throw new Error('Your blind review could not be loaded. Try again.');
    if (!row.data) return { assigned: false, review: null };
    const state = (row.data as { state?: unknown }).state;
    const review = toReview(row.data);
    if (!review || review.sittingId !== sittingId || review.revision === undefined || !['pending', 'draft', 'completed', 'skipped'].includes(String(state))
      || (state === 'completed' || state === 'skipped') !== Boolean(review.completedAt)) {
      throw new Error('Your blind review could not be verified. Try again.');
    }
    return { assigned: false, selfChosen: true, skipped: state === 'skipped', revision: review.revision,
      review: state === 'completed' || state === 'draft' ? review : null };
  }
  const review = await db.from('timed_section_rc_reviews_v1').select('sitting_id,answers,completed_at').eq('sitting_id', sittingId).maybeSingle();
  if (review.error) throw new Error('Your blind review could not be loaded. Try again.');
  return { assigned: true, review: toReview(review.data) };
}

/** Assigned and newly completed manual sittings stay sealed until their review decision. */
export function isAssignedRcSealed(seal: AssignedRcSeal): boolean {
  return Boolean((seal.assigned || seal.selfChosen) && !seal.skipped && !seal.review?.completedAt);
}

/**
 * Write a self-chosen review. `expectedRevision` is the revision this tab last
 * read or wrote, and `writer` identifies this tab, so a stale tab is refused
 * with RcReviewConflictError instead of overwriting a newer save.
 */
export async function saveSelfChosenRcReview(
  sittingId: string, answers: AssignedRcReviewAnswer[], action: 'save' | 'complete' | 'skip',
  expectedRevision: number, writer: string, workspace: object = {},
): Promise<AssignedRcReview> {
  const payload = answers.map(({ questionId, letter, timeMs }) =>
    timeMs === undefined ? { questionId, letter } : { questionId, letter, timeMs: Math.max(0, Math.round(timeMs)) });
  const { data, error } = await db.rpc('save_self_chosen_rc_review_v1', {
    p_sitting_id: sittingId, p_answers: payload, p_action: action,
    p_expected_revision: expectedRevision, p_writer: writer, p_workspace: workspace,
  });
  if (error?.message?.includes('Review changed elsewhere')) throw new RcReviewConflictError('changed');
  if (error?.message?.includes('Review already finished')) throw new RcReviewConflictError('finished');
  if (error) throw new Error("Your blind review didn't save. Try again.");
  const row = (data as { review?: { state?: unknown } } | null)?.review;
  const review = toReview(row);
  const expectedState = { save: 'draft', complete: 'completed', skip: 'skipped' }[action];
  if (!review || review.sittingId !== sittingId || review.revision === undefined || row?.state !== expectedState
    || Boolean(review.completedAt) !== (action !== 'save')) {
    throw new Error('Your blind review could not be verified. Try again.');
  }
  return review;
}

export function skipSelfChosenRcReview(sittingId: string, expectedRevision: number, writer: string) {
  return saveSelfChosenRcReview(sittingId, [], 'skip', expectedRevision, writer);
}

/** Read only the pending IDs needed to suppress premature scores in history. */
export async function loadPendingSelfChosenRcSittingIds(sittingIds: string[]): Promise<Set<string>> {
  const pending = new Set<string>();
  const ids = [...new Set(sittingIds)];
  const table = supabase as unknown as {
    from(name: string): {
      select(columns: string): { in(column: string, values: string[]): {
        in(column: string, values: string[]): Promise<{ data: { sitting_id: string }[] | null; error: unknown }>;
      } };
    };
  };
  for (let offset = 0; offset < ids.length; offset += 100) {
    const { data, error } = await table.from('self_chosen_rc_reviews_v1').select('sitting_id')
      .in('sitting_id', ids.slice(offset, offset + 100)).in('state', ['pending', 'draft']);
    if (error || !data) throw new Error('Your blind review status could not be checked. Try again.');
    for (const row of data) pending.add(row.sitting_id);
  }
  return pending;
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
