import { supabase } from '@/integrations/supabase/client';

/** Read release metadata only, under the signed-in owner's row policy. */
export async function pendingRcReviews(ids: Iterable<string | undefined>): Promise<Set<string>> {
  const distinct = [...new Set(Array.from(ids).filter((id): id is string => !!id))];
  const pending = new Set<string>();
  for (let start = 0; start < distinct.length; start += 100) {
    const { data, error } = await supabase.from('self_chosen_rc_reviews_v1' as never)
      .select('sitting_id').in('sitting_id', distinct.slice(start, start + 100)).in('state', ['pending', 'draft']);
    if (error) throw new Error('Your section review status could not be loaded.');
    for (const row of (data ?? []) as { sitting_id: string }[]) pending.add(row.sitting_id);
  }
  return pending;
}
