import { useAuth } from "@/contexts/AuthContext";
import { StudentAnalyticsView, type StudentPanel } from "@/pages/teacher/students/DossierAnalytics";

/**
 * A student's own results, reading only their own rows. Drills open in the
 * student's own review.
 */
export default function MyAnalytics({ panel, days }: { panel?: StudentPanel; days?: number }) {
  const { user } = useAuth();
  if (!user) return null;
  const name = (user.user_metadata as { display_name?: string; full_name?: string } | null)?.display_name
    ?? (user.user_metadata as { full_name?: string } | null)?.full_name ?? null;
  return (
    <StudentAnalyticsView
      studentId={user.id}
      studentName={name}
      audience="student"
      panel={panel}
      days={days}
      runHref={(id) => `/practice/drills/runs/${id}?view=review`}
    />
  );
}
