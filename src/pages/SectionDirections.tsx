import * as React from "react";
import { useLoadedStudentWorkAcknowledgment } from '@/hooks/useStudentWorkState';
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useStudentAssignment } from "@/hooks/useStudentAssignments";
import { useUserSettings } from "@/contexts/UserSettingsContext";
import { singleSectionOf } from "@/lib/drillRunSpec";
import { launchDrill } from "@/lib/drillLaunch";
import { assignedRcSectionRoute, readSectionTimingMode, SECTION_DIRECTIONS, sectionMinutes } from "@/lib/sectionDirections";
import { SectionDirectionsCard } from "@/components/drill/official/SectionDirectionsCard";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { fetchAssignedSectionHistoryId } from "@/lib/sectionHistory";
import "./section-directions.css";

/**
 * The screen before an assigned section, laid out the way LawHub lays out its
 * own: a white card on a blue-grey field, the section number, the clock, the
 * question count, the official directions, and one button.
 *
 * Nothing is timed here. The clock starts when GO TO QUESTIONS is pressed,
 * which is also when the assignment becomes "in progress", so a student who
 * opens this and walks away has lost nothing.
 *
 * It takes the whole screen on purpose. The Classroom rail and the list of
 * other work are exactly what a student should not be looking at in the
 * minute before a timed section.
 */
export default function SectionDirectionsPage() {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const navigate = useNavigate();
  const { settings, profileTimingStatus } = useUserSettings();
  const { assignment, loading, error } = useStudentAssignment(assignmentId);

  const section = React.useMemo(
    () => (assignment ? singleSectionOf(assignment.question_qids ?? []) : null),
    [assignment],
  );
  const assignedTimingMode = readSectionTimingMode(assignment?.section_timing_mode);
  const checkingProfileTiming = assignedTimingMode === null && profileTimingStatus === "loading";
  useLoadedStudentWorkAcknowledgment({sourceTable:'homework_assignments',sourceId:assignment?.id,studentId:assignment?.student_id,ready:!!assignment && !!section && !loading && !error && !checkingProfileTiming});

  if (loading && !assignment) {
    return (
      <main className="section-directions" aria-busy="true">
        <p className="section-directions-status" role="status">
          Loading your section…
        </p>
      </main>
    );
  }

  if (error || !assignment || !assignmentId) {
    return (
      <main className="section-directions">
        <div className="section-directions-card">
          <h1 className="section-directions-title">Section not found</h1>
          <p className="section-directions-body">
            This assignment could not be loaded. Open your Classroom and try again from there.
          </p>
        </div>
        <button
          type="button"
          className="section-directions-go"
          onClick={() => navigate("/classroom")}
        >
          BACK TO CLASSROOM
        </button>
      </main>
    );
  }

  if (assignment.section_kind === "rc") {
    return <Navigate to={assignedRcSectionRoute(assignmentId)} replace />;
  }

  // Not one section (a mixed set, or a set that was edited after assigning):
  // the ordinary assignment page knows what to do with it.
  if (!section) {
    return <Navigate to={`/classroom/${encodeURIComponent(assignmentId)}`} replace />;
  }

  // Finished work is a record, not a door. Open that record.
  if (assignment.status === "completed") {
    return <FinishedSection assignmentId={assignmentId} />;
  }

  const timingMode = assignedTimingMode ?? settings.defaultTimingMode;
  const minutes = sectionMinutes(timingMode);
  const questionCount = assignment.question_qids.length;
  const directions = SECTION_DIRECTIONS.lr;

  const goToQuestions = () => {
    if (checkingProfileTiming) return;
    const timerMode = timingMode === "35" ? undefined : timingMode;
    const query = launchDrill({
      kind: "assignment",
      assignmentId,
      timerMode,
      options: { returnTo: "/classroom" },
    });
    navigate(`/drill?${query}`);
  };

  return (
    <main className="section-directions" aria-busy={checkingProfileTiming}>
      <button
        type="button"
        className="section-directions-back"
        onClick={() => navigate("/classroom")}
      >
        ← Back to home
      </button>
      {checkingProfileTiming ? <div className="section-directions-card">
        <h1 className="section-directions-title">Section {section.section}</h1>
        <p className="section-directions-status" role="status">Checking profile timing…</p>
      </div> : <SectionDirectionsCard
        sectionNumber={section.section}
        minutes={minutes}
        questionCount={questionCount}
        directions={directions}
      />}
      <button
        type="button"
        className="section-directions-go"
        onClick={goToQuestions}
        disabled={checkingProfileTiming}
        autoFocus
      >
        GO TO QUESTIONS
      </button>
    </main>
  );
}

/** A finished section opens its own report, which handles blind review still to do. */
function FinishedSection({ assignmentId }: { assignmentId: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const saved = useQuery({
    queryKey: ["assigned-section-history", user?.id, assignmentId],
    queryFn: () => fetchAssignedSectionHistoryId(user!.id, assignmentId),
    enabled: !!user?.id,
  });

  if (saved.data) {
    return <Navigate to={`/review/section/${encodeURIComponent(saved.data)}?returnTo=%2Fclassroom`} replace />;
  }

  if (saved.isPending || (saved.isError && saved.isFetching)) {
    return (
      <main className="section-directions" aria-busy="true">
        <p className="section-directions-status" role="status">
          Opening your section…
        </p>
      </main>
    );
  }

  return (
    <main className="section-directions">
      <button
        type="button"
        className="section-directions-back"
        onClick={() => navigate("/classroom")}
      >
        ← Back to home
      </button>
      <div className="section-directions-card" role={saved.isError ? "alert" : undefined}>
        <h1 className="section-directions-title">
          {saved.isError ? "Your section did not open" : "Section finished"}
        </h1>
        <p className="section-directions-body">
          {saved.isError
            ? "Your work is still saved. Check your connection and try again."
            : "You finished this section before section reports were added, so it has no report to open. Your answers are still saved."}
        </p>
      </div>
      {saved.isError ? (
        <button type="button" className="section-directions-go" onClick={() => void saved.refetch()}>
          TRY AGAIN
        </button>
      ) : null}
    </main>
  );
}
