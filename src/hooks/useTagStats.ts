import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { loadReleasedLrAnswers } from "@/lib/releasedLrAnswers";
import { buildBreakdown, type AttemptLike, type BreakdownRow } from "@/lib/analyticsBreakdowns";

/**
 * Per-tag numbers for the results-page tag popover: the student's accuracy on
 * that question type or feature, and how often it appears on the test.
 *
 * Counts released answers only, so a section waiting for blind review or a
 * practice test still in progress never moves these numbers early.
 */
export function useTagStats(bankReady: boolean) {
  const { user } = useAuth();
  const { data: attempts } = useQuery<AttemptLike[]>({
    queryKey: ["released-lr-answers", user?.id],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async () => (await loadReleasedLrAnswers(user!.id)) as AttemptLike[],
  });

  return React.useMemo(() => {
    const map = new Map<string, BreakdownRow>();
    if (!bankReady || !attempts) return map;
    for (const row of buildBreakdown("questionFeature", attempts)) map.set(row.key, row);
    // A question type wins over a feature of the same name.
    for (const row of buildBreakdown("qtype", attempts)) map.set(row.key, row);
    return map;
  }, [attempts, bankReady]);
}
