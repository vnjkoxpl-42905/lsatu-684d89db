import { useQuery } from "@tanstack/react-query";
import {
  GraduationCap,
  Mail,
  CalendarDays,
  Clock,
  BarChart3,
  AlertTriangle,
  Activity,
  Shield,
  Loader2,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { excludeUncountedAttempts } from "@/lib/attemptsFilter";
import { formatLastActiveLabel, isUserOnline } from "@/lib/presence";
import { formatRelativeShort } from "@/lib/time";
import { getWAJEntries } from "@/lib/wajService";
import {
  useAdminTAAssignmentsForStudent,
  type StudentTAAssignment,
  type TAAssignmentStatus,
} from "@/hooks/useStudentAssignments";
import {
  useSelectedHubStudent,
  useStudentEmail,
  type HubStudentRow,
} from "@/hooks/useHubStudents";

interface Props {
  studentId: string | null;
}

// Same words as the switches on the People page (src/lib/adminUsers.ts).
const FLAG_LABELS: Record<string, string> = {
  has_drill_access: "Drill",
  has_practice_access: "Practice tests",
  has_activity_access: "Activities",
  has_bootcamp_access: "Bootcamps",
  has_journal_access: "Wrong answers",
  has_flagged_access: "Flagged questions",
  has_analytics_access: "Progress and history",
  has_export_access: "Export",
  has_classroom_access: "Classroom",
  has_chat_access: "Messages",
  has_schedule_access: "Schedule and booking",
  has_ta_access: "TA worksheets",
};

const FLAG_KEYS = Object.keys(FLAG_LABELS) as (keyof HubStudentRow)[];

/**
 * Overview tab. Pulls the student's row out of the shared useHubStudents
 * cache (already loaded for the left panel, so this reuses data) and
 * fetches an attempts count and a count of visible journal entries per student.
 *
 * The ta_assignments detail strip is mounted unchanged — it has its own
 * query + collapse state.
 */
export default function StudentOverview({ studentId }: Props) {
  const student = useSelectedHubStudent(studentId);
  const studentsLoading = !student && !!studentId;

  // Narrow per-student RPC: used as a fallback when the roster's email
  // field is empty/"unknown" (profile row without a matching auth.users
  // entry, or caller without admin role at roster-fetch time).
  const needsEmailFallback =
    !!student && (!student.email || student.email === "unknown");
  const emailFallback = useStudentEmail(needsEmailFallback ? studentId : null);

  const { data: attemptsCount, isLoading: attemptsLoading } = useQuery<number>({
    queryKey: ["hub-overview-attempts", studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { count, error } = await excludeUncountedAttempts(
        supabase
          .from("attempts")
          .select("*", { count: "exact", head: true }),
      ).eq("class_id", studentId as string);
      if (error) throw error;
      return count ?? 0;
    },
  });

  const { data: wajCount, isLoading: wajLoading } = useQuery<number>({
    queryKey: ["hub-overview-waj", studentId],
    enabled: !!studentId,
    queryFn: async () => (await getWAJEntries(studentId!)).length,
  });

  if (!studentId) {
    return (
      <EmptyState icon={GraduationCap} message="Select a student to view their profile." />
    );
  }

  if (studentsLoading && !student) {
    return <OverviewSkeleton />;
  }

  if (!student) {
    return (
      <EmptyState
        icon={AlertTriangle}
        message="Student not found in the managed user list."
      />
    );
  }

  const lastSeen = formatLastActiveLabel(student.last_seen_at);
  const isOnline = isUserOnline(student.last_seen_at);

  const activeFlags = FLAG_KEYS.filter((k) => Boolean(student[k]));

  const resolvedEmail: string | null =
    student.email && student.email !== "unknown"
      ? student.email
      : ((emailFallback.data as string | null | undefined) ?? null);

  return (
    <div className="flex flex-col divide-y divide-border/30">
      <ProfileCard
        name={student.display_name?.trim() || "Unnamed student"}
        email={resolvedEmail}
        role={student.role}
        isOnline={isOnline}
        lastSeen={lastSeen}
      />

      <AssignmentsSection studentId={studentId} />

      <section className="p-4 space-y-3">
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
          Quick analytics
        </div>
        <div className="grid grid-cols-2 gap-2">
          <StatCard
            icon={Activity}
            label="Practice attempts"
            value={attemptsLoading ? "…" : (attemptsCount ?? 0).toLocaleString()}
          />
          <StatCard
            icon={BarChart3}
            label="WAJ items"
            value={wajLoading ? "…" : wajCount?.toLocaleString() ?? "—"}
          />
        </div>
      </section>

      <section className="p-4 space-y-2">
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Shield className="h-3 w-3" />
          Active feature flags
        </div>
        {activeFlags.length === 0 ? (
          <div className="text-[12px] text-muted-foreground">
            No feature flags enabled.
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {activeFlags.map((k) => (
              <span
                key={k}
                className="inline-flex items-center rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-foreground"
              >
                {FLAG_LABELS[k] ?? String(k)}
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ProfileCard({
  name,
  email,
  role,
  isOnline,
  lastSeen,
}: {
  name: string;
  email: string | null;
  role: string;
  isOnline: boolean;
  lastSeen: string;
}) {
  return (
    <section className="p-4 space-y-2">
      <div className="flex items-center gap-2.5">
        <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center">
          <GraduationCap className="h-5 w-5 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="text-sm font-medium text-foreground truncate">{name}</div>
            {isOnline && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Online
              </span>
            )}
          </div>
          <div className="text-[11px] text-muted-foreground truncate">
            {role === "admin" ? "Admin" : "Student"}
          </div>
        </div>
      </div>
      <dl className="space-y-1 pt-1">
        {email && email !== "unknown" && (
          <MetaRow icon={Mail} label="Email" value={email} />
        )}
        <MetaRow icon={Activity} label="Status" value={isOnline ? "Online now" : "Offline"} />
        <MetaRow icon={Clock} label="Activity" value={lastSeen} />
      </dl>
    </section>
  );
}

function MetaRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Mail;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-2 text-[12px]">
      <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      <span className="text-muted-foreground w-20 shrink-0">{label}</span>
      <span className="text-foreground truncate">{value}</span>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Activity;
  label: string;
  value: string | number;
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground uppercase tracking-wider">
        <Icon className="h-3 w-3" />
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold text-foreground">{value}</div>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col divide-y divide-border/30">
      <section className="p-4 space-y-2.5">
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-2.5 w-1/4" />
          </div>
        </div>
        <Skeleton className="h-2.5 w-2/3" />
        <Skeleton className="h-2.5 w-1/2" />
      </section>
      <section className="p-4 space-y-2">
        <Skeleton className="h-2.5 w-20" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </section>
      <section className="p-4 space-y-2">
        <Skeleton className="h-2.5 w-24" />
        <div className="grid grid-cols-2 gap-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      </section>
    </div>
  );
}

function EmptyState({
  icon: Icon = CalendarDays,
  message,
}: {
  icon?: typeof CalendarDays;
  message: string;
}) {
  return (
    <div className="flex items-center justify-center h-full p-8 text-center">
      <div className="max-w-xs space-y-2">
        <Icon className="h-8 w-8 text-muted-foreground mx-auto" />
        <div className="text-sm text-muted-foreground">{message}</div>
      </div>
    </div>
  );
}

const STATUS_BADGE: Record<TAAssignmentStatus, { label: string; cls: string }> = {
  assigned: { label: "Assigned", cls: "bg-muted text-foreground" },
  viewed: { label: "Viewed", cls: "bg-amber-500/15 text-amber-800" },
  completed: { label: "Completed", cls: "bg-emerald-500/15 text-emerald-800" },
};

/**
 * Flat assignment list (replaces the collapsed StudentTAAssignmentsStrip
 * for the Overview tab — the strip stayed collapsed by default and
 * duplicated the count pill already shown in the left-list row).
 * Sorted newest-first via the existing hook; renders at most 20 rows
 * with an "and N more" tail so the tab doesn't grow unbounded.
 */
function AssignmentsSection({ studentId }: { studentId: string }) {
  const { assignments, loading } = useAdminTAAssignmentsForStudent(studentId);
  const HEAD = 20;
  const head = assignments.slice(0, HEAD);
  const rest = Math.max(0, assignments.length - HEAD);

  return (
    <section className="p-4 space-y-2">
      <div className="flex items-center gap-2">
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
          Assignments
        </div>
        {assignments.length > 0 && (
          <span className="text-[11px] text-muted-foreground">
            · {assignments.length}
          </span>
        )}
      </div>
      {loading && assignments.length === 0 ? (
        <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
        </div>
      ) : assignments.length === 0 ? (
        <div className="text-[12px] text-muted-foreground">
          No TA assignments yet.
        </div>
      ) : (
        <ul className="space-y-1">
          {head.map((a) => (
            <AssignmentRow key={a.id} assignment={a} />
          ))}
          {rest > 0 && (
            <li className="text-[11px] text-muted-foreground pt-1">
              and {rest} more…
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function AssignmentRow({ assignment }: { assignment: StudentTAAssignment }) {
  const badge = STATUS_BADGE[assignment.status];
  const when = assignment.assigned_at
    ? formatRelativeShort(assignment.assigned_at)
    : "";
  return (
    <li className="rounded-md border border-border bg-card px-2.5 py-1.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] text-foreground truncate">
            {assignment.title}
          </div>
          {when && (
            <div className="text-[10.5px] text-muted-foreground mt-0.5">{when}</div>
          )}
        </div>
        <span
          className={
            "shrink-0 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium " +
            badge.cls
          }
        >
          {badge.label}
        </span>
      </div>
    </li>
  );
}
