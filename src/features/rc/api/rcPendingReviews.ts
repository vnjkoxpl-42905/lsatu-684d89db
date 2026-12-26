import { supabase } from '@/integrations/supabase/client';

const CHUNK = 100;
const UNAVAILABLE = 'Your section review status could not be loaded.';

/**
 * Finished RC sittings whose blind review is still owed. Reads release metadata
 * only, under the reader's own row policy.
 *
 * A self-chosen section is pending while its review is open. An assigned
 * section is pending until its review is completed, including before it starts.
 * A teacher cannot read which of a student's sittings were assigned, so a
 * teacher sees one as pending only once its review has been started.
 */
export async function pendingRcReviews(ids: Iterable<string | undefined>): Promise<Set<string>> {
  const distinct = [...new Set(Array.from(ids).filter((id): id is string => !!id))];
  const pending = new Set<string>();
  for (let start = 0; start < distinct.length; start += CHUNK) {
    const chunk = distinct.slice(start, start + CHUNK);
    const [selfChosen, sittings, reviews] = await Promise.all([
      supabase.from('self_chosen_rc_reviews_v1' as never)
        .select('sitting_id').in('sitting_id', chunk).in('state', ['pending', 'draft']),
      supabase.from('timed_section_sittings_v1' as never).select('id,kind,source_kind').in('id', chunk),
      supabase.from('timed_section_rc_reviews_v1' as never).select('sitting_id,completed_at').in('sitting_id', chunk),
    ]);
    if (selfChosen.error || sittings.error || reviews.error) throw new Error(UNAVAILABLE);
    for (const row of (selfChosen.data ?? []) as { sitting_id: string }[]) pending.add(row.sitting_id);
    const completed = new Map(((reviews.data ?? []) as { sitting_id: string; completed_at: string | null }[])
      .map((row) => [row.sitting_id, Boolean(row.completed_at)]));
    for (const [id, done] of completed) if (!done) pending.add(id);
    for (const row of (sittings.data ?? []) as { id: string; kind: string; source_kind: string }[]) {
      if (row.kind === 'rc' && row.source_kind === 'assigned-canonical' && !completed.get(row.id)) pending.add(row.id);
    }
  }
  return pending;
}
