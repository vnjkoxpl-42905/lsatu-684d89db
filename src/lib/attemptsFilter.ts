/**
 * Shared PostgREST filter for queries reading from the `attempts` table.
 *
 * Historic blind review rows sit in `attempts` with `br_selected = true`
 * (audit F4). New blind review answers live in `section_review_records`, while
 * historic rows remain untouched. Every client query reading `attempts` must
 * wrap the builder with this helper so blind review rows never count as real
 * attempts in accuracy, freshness, adaptive selection, or teacher metrics.
 */
export function excludeBlindReviewAttempts<
  T extends { not: (column: 'br_selected', operator: 'is', value: true) => T },
>(query: T): T {
  return query.not('br_selected', 'is', true);
}

/**
 * The filter every measuring reader of `attempts` uses: blind review rows and
 * Training Sitting rows both stay out of accuracy, adaptive selection and
 * teacher metrics. `attempts.mode` is NOT NULL, so `neq` drops nothing else.
 * Freshness reads `attempts` without this, because a question answered in
 * training has still been seen.
 */
export function excludeUncountedAttempts<
  T extends { not: (column: 'br_selected', operator: 'is', value: true) => T },
>(query: T): T {
  // `neq` is read structurally: naming it in the constraint makes the
  // Supabase builder's column generics recurse past the compiler's limit.
  const filtered = excludeBlindReviewAttempts(query) as unknown as { neq: (column: string, value: string) => T };
  return filtered.neq('mode', 'training');
}
