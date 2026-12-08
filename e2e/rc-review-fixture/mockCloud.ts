import { selfChosen, sitting } from './selfChosen';
let review = { sitting_id: sitting, answers: [] as unknown[], completed_at: null as string | null, state: 'pending', revision: 0, last_writer: null as string | null };
const selfReviewDb = {
  from(table: string) {
    const row = table === 'timed_section_sittings_v1' ? { kind: 'rc', source_kind: 'manual-canonical' }
      : table === 'self_chosen_rc_reviews_v1' ? review : undefined;
    if (!row) throw new Error(`Unexpected fixture table: ${table}`);
    return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }) };
  },
  async rpc(name: string, args: { p_action: 'save' | 'skip' | 'complete'; p_answers: unknown[]; p_expected_revision: number; p_writer: string }) {
    if (name !== 'save_self_chosen_rc_review_v1') throw new Error(`Unexpected fixture RPC: ${name}`);
    if (review.revision !== args.p_expected_revision && review.last_writer !== args.p_writer) {
      return { data: null, error: { message: 'Review changed elsewhere' } };
    }
    review = { sitting_id: sitting, answers: args.p_answers, state: { save: 'draft', skip: 'skipped', complete: 'completed' }[args.p_action],
      completed_at: args.p_action === 'save' ? null : new Date().toISOString(), revision: review.revision + 1, last_writer: args.p_writer };
    return { data: { review }, error: null };
  },
};
export const supabase = selfChosen ? selfReviewDb : new Proxy({}, { get(_target, key) {
  throw new Error(`Backend access is disabled in the RC acceptance fixture: ${String(key)}`);
} });
