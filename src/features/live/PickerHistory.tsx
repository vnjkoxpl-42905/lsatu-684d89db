import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { canGoLive } from "./gate";

/** Used only by teacher pickers. Scope both the reads and cache to this pairing. */
export function usePickerHistory() {
  const { user } = useAuth();
  const { studentId } = useParams();
  const teacherId = user?.id;
  const result = useQuery({
    queryKey: ["live-practice", teacherId, studentId],
    enabled: !!teacherId && canGoLive(studentId),
    staleTime: 90_000,
    queryFn: async () => {
      const { loadPracticeHistory, priorLabel } = await import("./practiceHistory");
      const { partial, index } = await loadPracticeHistory(teacherId!, studentId!);
      return { partial, label: (keys: { id: string; bankId?: string }[]) => priorLabel(index, keys) };
    },
  });
  const notice = (
    <li className="live-set"><span role="status">
      {result.isPending ? "Checking past work…" : result.isError || result.data?.partial
        ? <>Some past work is unavailable. <button type="button" className="live-more" onClick={() => void result.refetch()}>Try again</button></>
        : "Latest results and recent questions"}
    </span></li>
  );
  return { notice, label: result.data?.label };
}
