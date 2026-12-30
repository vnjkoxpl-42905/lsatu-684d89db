import { teacherRooms } from "@/lib/teacherRooms";
import { roleKnown } from "@/components/student693/role";
import { ToolbarScope } from "@/components/student693/Toolbar";
import { StudentDesign, TeacherDesign } from "@/components/student693/StudentDesign";
import { StudentHeader, type Entry } from "@/components/student693/StudentHeader";
import { assignmentDetail } from "@/components/student693/searchGroups";
import { navPeeks } from "@/components/student693/navPeeks";
import "@/components/student693/student.css";
import "@/components/student693/surfaces.css";
import "@/components/student693/material.css";
import "@/components/student693/analytics.css";
import { reviewRailLanding } from '@/lib/railCatalog';
import { notesArchiveOrigin, notesDetailRoute, validateNotesReturnTo } from "@/lib/myWorkNotesNavigation";
import * as React from "react";
import { useMotionValue } from "framer-motion";
import NotificationBell from "@/components/notifications/NotificationBell";
import { X } from "lucide-react";
import { toast } from "sonner";
import {
  Outlet,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { supabase } from "@/integrations/supabase/client";
import { useClassroomItems } from "@/hooks/useClassroomItems";
import { useFlagged } from "@/hooks/useFlagged";
import { useJournalEntries } from "@/hooks/useJournalEntries";
import { useUnreadMessageCount } from "@/hooks/useUnreadMessageCount";
import { useNotifications } from "@/hooks/useNotifications";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { useRailPrefs } from "@/hooks/useRailPrefs";
import { useClassroomOverlayMotion } from "@/hooks/useClassroomOverlayMotion";
import { resolveRailGroups, type RailItem } from "@/lib/railCatalog";
import { destinationLandingPath, practiceExamLandingPath } from "@/lib/destinationAccess";
import { groupAssignedCourses } from "@/components/my-work/assignedCourses";
import { preloadDrillHub, preloadTestingCentre } from "@/lib/routePreload";
import { flagLabel } from "@/lib/flaggedService";
import { reviewReturnTo } from "@/components/review/ReviewReturnLink";
import {
  groupNotes,
  isNoteUnread,
  type ClassroomWorkRow,
} from "@/components/classroom/classroomData";
import {
  useAssignedTodoFeed,
  routeWithReturnTo,
} from "@/hooks/useAssignedTodoFeed";
import AppLoading, { AppNotice } from "@/components/common/AppLoading";
import OpeningDrill, { startsRcDrill } from "@/components/common/OpeningDrill";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import { useDialogOverlay } from "@/components/classroom/shell/useDialogOverlay";
import { useReadingCenterAccess } from '@/hooks/useReadingCenterAccess';
import "@/components/classroom/classroom.css";
import "@/styles/classroom-motion.css";
import { ClassroomMotionContent } from "./ClassroomMotionContent";
import { useNoteReaderTransition } from '@/hooks/useNoteReaderTransition';
import { ClassroomLayoutContext, type ClassroomSection } from "./classroomLayoutContext";

const SECTION_TITLES: Record<ClassroomSection, string> = {
  notes: "Notes and recaps",
  work: "Assigned work",
  flagged: "Flagged",
  journal: "Wrong answers",
};

function useRetainedValue<T>(value: T, canReplace: boolean) {
  const ref = React.useRef(value);
  if (canReplace) ref.current = value;
  return ref.current;
}

function sectionFromPath(pathname: string): ClassroomSection | null {
  if (pathname === "/journal" || pathname.startsWith("/journal/")) {
    return "journal";
  }
  // Flagged lives outside the /classroom path but inside the same frame.
  if (pathname === "/flagged" || pathname.startsWith("/flagged/")) {
    return "flagged";
  }
  if (
    pathname === "/classroom/recaps" ||
    pathname.startsWith("/classroom/item/")
  ) {
    return "notes";
  }
  if (
    pathname.startsWith("/classroom/ta/") ||
    (/^\/classroom\/[^/]+$/.test(pathname) &&
      pathname !== "/classroom/drill" &&
      pathname !== "/classroom/uploads" &&
      pathname !== "/classroom/account" &&
      pathname !== "/classroom/admissions" &&
      pathname !== "/classroom/recaps")
  ) {
    return "work";
  }
  return null;
}

function PanelWash() {
  return (
    <div className="classroom-panel-wash" aria-hidden="true">
      <i className="classroom-panel-wash-light" />
      <i className="classroom-panel-wash-dark" />
    </div>
  );
}

/** The bar across the top of every classroom page, with what this account can open. */
function ClassroomHeader({
  teacher,
  displayName,
  activeSection,
  onHome,
}: {
  teacher: boolean;
  displayName: string;
  activeSection: ClassroomSection | null;
  onHome: () => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, setTheme } = useTheme();
  const { user, signOut } = useAuth();
  const permissions = useUserPermissions();
  const readingCenter = useReadingCenterAccess(!teacher);
  const readingCenterAssigned = !teacher && readingCenter.allowed;
  const destinationPermissions = { ...permissions, readingCenterAssigned,
    readingCenterChecking: !teacher && readingCenter.isPending };
  const unreadMessages = useUnreadMessageCount();
  const workFeed = useAssignedTodoFeed();
  const sidebarNotes = useClassroomItems();
  const bellMouseX = useMotionValue(Infinity);
  const { notifications, markSignupNotificationsRead } = useNotifications();
  const unreadStudentSignups = React.useMemo(
    () =>
      notifications.filter(
        (notification) => notification.type === "signup" && !notification.read
      ).length,
    [notifications],
  );
  const { prefs: railPrefs } = useRailPrefs();

  const go = (path: string) => {
    React.startTransition(() => navigate(path));
  };

  const handleSignOut = () => {
    void signOut({ keepSavedEmail: true }).then(({ error }) => {
      if (error) toast.error("Sign out failed. Please try again.");
    });
  };

  // Students opens the roster and full-stage student analytics.
  const openStudents = () => {
    go("/student-analytics");
  };

  React.useEffect(() => {
    if (
      (location.pathname.startsWith("/teacher/students") || location.pathname.startsWith("/student-analytics")) &&
      unreadStudentSignups > 0
    ) {
      void markSignupNotificationsRead();
    }
  }, [
    location.pathname,
    markSignupNotificationsRead,
    unreadStudentSignups,
  ]);

  // An assigned tool belongs beside My Work. Preserve all other customized
  // entries; this temporarily restores its parent destination without saving prefs.
  const displayedRailPrefs = readingCenterAssigned
    ? { ...railPrefs, hidden: railPrefs.hidden.filter((id) => id !== 'my-work') }
    : railPrefs;
  const personalAnalyticsPath = "/review/analytics";
  const showPersonalAnalytics = !teacher && permissions.has_analytics_access;
  const personalAnalyticsActive = location.pathname === personalAnalyticsPath;
  const testingActive = location.pathname.startsWith("/practice/exams") || location.pathname.startsWith("/testing");
  const railGroups = resolveRailGroups(displayedRailPrefs).map((group) => ({
    ...group,
    items: group.items.filter((item) => (item.id !== "schedule" && item.id !== "my-work") || !teacher),
  }));

  // Behavior stays here (it needs closures over routing + section state); the
  // catalog owns which pages exist and in what order.
  const railBehavior = (
    item: RailItem,
  ): { active: boolean; onClick: () => void; onPrefetch?: () => void } => {
    switch (item.id) {
      case "home":
        return {
          active: location.pathname === "/classroom" && !activeSection,
          onClick: onHome,
        };
      case "my-work":
        return {
          active: location.pathname.startsWith("/my-work") || activeSection === "notes" || activeSection === "work",
          onClick: () => go(destinationLandingPath("my-work", destinationPermissions)),
        };
      case "practice":
        return {
          active: (location.pathname.startsWith("/practice") && !location.pathname.startsWith("/practice/exams")) || location.pathname === "/classroom/drill" || location.pathname === "/sets",
          // Drills first when the account has them; practice-only accounts land on their exams.
          onClick: () => go(destinationLandingPath("practice", permissions)),
          onPrefetch: preloadDrillHub,
        };
      case "testing":
        return {
          active: testingActive,
          onPrefetch: preloadTestingCentre,
          onClick: () => go(practiceExamLandingPath(permissions)),
        };
      case "review":
        return {
          active: (location.pathname.startsWith("/review") && !(showPersonalAnalytics && personalAnalyticsActive)) || location.pathname.startsWith("/progress") || location.pathname === "/analytics" || location.pathname === "/history" || activeSection === "journal" || activeSection === "flagged",
          onClick: () => go(reviewRailLanding(railPrefs, teacher || permissions.has_analytics_access)),
        };
      case "progress":
        return {
          active: location.pathname.startsWith("/progress") || location.pathname.startsWith("/analytics") || location.pathname.startsWith("/history"),
          onClick: () => go(destinationLandingPath("progress", permissions)),
        };
      case "schedule":
        // The student Schedule and Book tabs share this rail destination.
        // Teachers reach each student's schedule through the Students dossier.
        return {
          active: location.pathname === "/schedule" || location.pathname === "/booking",
          onClick: () => go("/schedule"),
        };
    }
  };

  const routes: Entry[] = railGroups.flatMap(group=>group.items.map(item=>({
    id:item.id,label:item.label,...railBehavior(item),
    ...(item.id==="testing"?{searchText:"testing centre full sections and practice tests"}:{}),
    ...(item.id==="my-work"?{searchText:"my work courses bootcamps activities assigned library"}:{}),
  })))
  if (teacher) {
    const path = location.pathname;
    const whiteboard = path.startsWith("/teacher/whiteboard");
    const teaching: Entry[] = [
      { id: "workspace", label: "Teacher Workspace", active: path.startsWith("/teacher/") && !whiteboard, onClick: () => go("/teacher/today") },
      { id: "students", label: "Students", count: unreadStudentSignups, active: path.startsWith("/student-analytics"), onClick: openStudents },
      { id: "whiteboard", label: "Whiteboard", active: whiteboard, onClick: () => go("/teacher/whiteboard") },
    ];
    // The student catalogue closed with Library. Joshua opens all of it here.
    const items = [...teaching, ...routes,
      { id: "library", label: "Library", searchText: "library bootcamps courses activities", active: false, onClick: () => go("/teacher/library/bootcamps") },
      { id: "admissions", label: "Admissions", active: path === "/classroom/admissions", onClick: () => go("/classroom/admissions") },
    ];
    if (routes.some(item => item.id === "testing")) {
      items.push(
        { id: "attempts", label: "Attempts", onClick: () => go("/practice/exams/attempts") },
        { id: "exams", label: "All Exams", onClick: () => go("/practice/exams/all") },
      );
    }
    return <StudentHeader key={user?.id} teacher actorId={user?.id} notesAllowed={false}
      name={displayName || "Teacher"} email={user?.email} items={items} reading chat drill
      unread={unreadMessages} dark={theme === "dark"} onTheme={() => setTheme(theme === "dark" ? "light" : "dark")}
      onSignOut={handleSignOut} bell={<NotificationBell mouseX={bellMouseX} quiet />} go={go}
      index={teacherRooms.map(({ label, to }) => ({ id: to, label: "Workspace · " + label, onClick: () => go(to) }))} />;
  }
  const assignments=(workFeed.failed || workFeed.loading?[]:workFeed.rows).filter(row=>
    row.sourceTable==="reading_center"?readingCenterAssigned:permissions.has_classroom_access)
  // A direct guided assignment can be opened with drill or bootcamp access
  // even when the full classroom work list is unavailable.
  const directGuided = !permissions.has_classroom_access && (permissions.has_drill_access || permissions.has_bootcamp_access)
    && !workFeed.loading && !workFeed.failed
    ? workFeed.rows.filter(row=>row.sourceTable==="guided_drill_assignments" && row.route.startsWith("/guided/"))
    : []
  const work=routes.find(x=>x.id==="my-work")
  const openWork=assignments.filter(r=>r.status!=="completed")
  if(work) work.count=openWork.length
  const workEntry=(row:typeof assignments[number]):Entry=>({id:"work:"+row.key,label:row.title,detail:assignmentDetail(row),onClick:()=>go(routeWithReturnTo(row.route,location.pathname))})
  // Dated work first, soonest at the top.
  const nextWork=[...openWork].sort((a,b)=>(a.dueAt??"9").localeCompare(b.dueAt??"9")).slice(0,3).map(workEntry)
  const notes=groupNotes(permissions.has_classroom_access&&!sidebarNotes.isError?sidebarNotes.data??[]:[])
  if(showPersonalAnalytics)routes.push({id:"analytics",label:"Analytics",active:personalAnalyticsActive,onClick:()=>go(personalAnalyticsPath)})
  return <StudentHeader key={user?.id} actorId={user?.id} notesAllowed={permissions.has_classroom_access} name={displayName} email={user?.email} items={routes} reading={readingCenterAssigned}
    chat={permissions.has_chat_access} unread={unreadMessages} drill={permissions.has_drill_access}
    dark={theme==="dark"} onTheme={()=>setTheme(theme==="dark"?"light":"dark")} onSignOut={handleSignOut}
    bell={<NotificationBell mouseX={bellMouseX} quiet/>} go={go} peeks={navPeeks(destinationPermissions,openWork.length,groupAssignedCourses(assignments).length)} nextWork={nextWork}
    index={[
      ...[...assignments,...directGuided].map(workEntry),
      ...[...notes.unread,...notes.read].map(n=>({id:"note:"+n.id,label:n.title,onClick:()=>go(notesDetailRoute(n.id, "/my-work/notes"))})),
    ]}/>
}

function StateSkeleton() {
  return (
    <div className="classroom-list-state" aria-label="Loading">
      <span />
      <span />
      <span />
    </div>
  );
}

function StandardSectionList({
  section,
  activeId,
  onClose,
}: {
  section: Exclude<ClassroomSection, "journal">;
  activeId: string | undefined;
  onClose?: () => void;
}) {
  const navigate = useNavigate();
  const { pathname, search, state: navigationState } = useLocation();
  const itemsQuery = useClassroomItems();
  const flaggedPermissions = useUserPermissions();
  const flaggedQuery = useFlagged({ enabled: !flaggedPermissions.loading && (flaggedPermissions.is_admin || flaggedPermissions.has_flagged_access) });
  const [flagFilter, setFlagFilter] = React.useState("");

  const retainedItems = useRetainedValue(
    itemsQuery.data ?? [],
    !itemsQuery.error,
  );

  // Unread first, then read, each newest first. Same ordering as the Notes and
  // recaps page, so the panel and the page never disagree about what is next.
  const noteRows = React.useMemo(() => {
    const { unread, read } = groupNotes(retainedItems);
    return [...unread, ...read];
  }, [retainedItems]);
  const unreadNotes = React.useMemo(
    () => noteRows.filter(isNoteUnread).length,
    [noteRows],
  );
  // Assigned work reads the same feed Classroom Home does. It used to build its
  // own rows from classroom_items + homework + TA, which left the two lists
  // disjoint: Home showed guided drills and activities this panel never had,
  // and this panel showed bootcamp modules Home never had.
  const { rows: feedRows, loading: feedLoading, failed: feedFailed, retry: retryFeed } = useAssignedTodoFeed();
  const workRows = React.useMemo<ClassroomWorkRow[]>(
    () =>
      feedRows.map((row) => ({
        key: row.key,
        sourceTable: row.sourceTable,
        sourceId: row.refId,
        title: row.title,
        status: row.status,
        date: row.dueAt ?? row.createdAt,
        route: routeWithReturnTo(row.route, pathname),
      })),
    [feedRows, pathname],
  );
  const flagRows = React.useMemo(() => {
    const rows = flaggedQuery.data ?? [];
    const needle = flagFilter.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (row) =>
        flagLabel(row).toLowerCase().includes(needle) ||
        row.qid.toLowerCase().includes(needle),
    );
  }, [flagFilter, flaggedQuery.data]);

  const loading =
    section === "notes"
      ? itemsQuery.isLoading
      : section === "flagged"
        ? flaggedQuery.isLoading
        : feedLoading;
  const error =
    section === "notes"
      ? itemsQuery.error
      : section === "flagged"
        ? flaggedQuery.error
        : feedFailed && !feedRows.length;

  const retry = () => {
    if (section === "flagged") {
      void flaggedQuery.refetch();
      return;
    }
    if (section === "work") retryFeed();
    else void itemsQuery.refetch();
  };

  const openRow = (route: string) => {
    onClose?.();
    const returnTo = validateNotesReturnTo(new URLSearchParams(search).get('returnTo'));
    const origin = section === 'notes' ? notesArchiveOrigin(navigationState, returnTo) : null;
    navigate(route, { state: origin ? { notesArchiveOrigin: origin } : null });
  };

  return (
    <div className="classroom-section-card">
      <PanelWash />
      <div className="classroom-panel-inner">
        <div className="classroom-section-heading">
          <h2>
            {SECTION_TITLES[section]}
            {section === "notes" && unreadNotes > 0 ? (
              <span className="classroom-unread-count">{unreadNotes}</span>
            ) : null}
          </h2>
          {onClose ? (
            <button type="button" onClick={onClose} aria-label="Close section list">
              <X size={16} />
            </button>
          ) : null}
        </div>

        {section === "flagged" && !error ? (
          <input
            type="search"
            className="classroom-panel-search"
            value={flagFilter}
            onChange={(event) => setFlagFilter(event.target.value)}
            placeholder="Search by question"
            aria-label="Search flagged questions"
          />
        ) : null}

        {loading &&
        (section === "notes"
          ? noteRows.length === 0
          : section === "flagged"
            ? flagRows.length === 0
            : workRows.length === 0) ? (
          <StateSkeleton />
        ) : null}

        {error ? (
          <div className="classroom-list-error">
            <p>Could not load this list.</p>
            <button type="button" className="classroom-button" onClick={retry}>
              Try again
            </button>
          </div>
        ) : null}

        <div className="classroom-panel-list">
          {section === "notes"
            ? noteRows.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  data-note-target-id={item.id}
                  className={`classroom-panel-item${activeId === item.id ? " classroom-panel-item-active" : ""}`}
                  onClick={() => openRow(notesDetailRoute(item.id, validateNotesReturnTo(new URLSearchParams(search).get("returnTo"))))}
                >
                  <h3>
                    {isNoteUnread(item) ? (
                      <span className="classroom-unread-dot" aria-hidden="true" />
                    ) : null}
                    {item.title}
                    {isNoteUnread(item) ? <span className="sr-only"> (unread)</span> : null}
                  </h3>
                  <time>{new Date(item.created_at).toLocaleDateString("en-CA", { day: "2-digit", month: "short", year: "numeric" })}</time>
                </button>
              ))
            : null}

          {section === "work"
            ? workRows.map((row: ClassroomWorkRow) => (
                <button
                  type="button"
                  key={row.key}
                  className={`classroom-panel-item${activeId === row.sourceId ? " classroom-panel-item-active" : ""}`}
                  onClick={() => openRow(row.route)}
                >
                  <h3>{row.title}</h3>
                  <time>{row.status.replace("_", " ")}</time>
                </button>
              ))
            : null}

          {section === "flagged"
            ? flagRows.map((row) => (
                <button
                  type="button"
                  key={row.id}
                  className={`classroom-panel-item${activeId === row.qid ? " classroom-panel-item-active" : ""}`}
                  onClick={() => openRow(`/flagged/${encodeURIComponent(row.qid)}`)}
                >
                  <h3>{flagLabel(row)}</h3>
                  <time>
                    {row.flagged_at
                      ? new Date(row.flagged_at).toLocaleDateString("en-CA", { day: "2-digit", month: "short", year: "numeric" })
                      : row.qtype}
                  </time>
                </button>
              ))
            : null}

        </div>

        {/* Every section owes an empty state. Flagged and the journal had one;
            notes and work did not, so a student with nothing yet saw a heading
            over blank space in the list and the same in the stage beside it. */}
        {section === "notes" && !loading && !error && noteRows.length === 0 ? (
          <p className="classroom-panel-empty">
            Notes and recaps from your sessions with Joshua will show up here.
          </p>
        ) : null}

        {section === "work" && !loading && !error && workRows.length === 0 ? (
          <p className="classroom-panel-empty">
            Nothing assigned yet.
          </p>
        ) : null}

        {section === "flagged" &&
        !loading &&
        !error &&
        flagRows.length === 0 ? (
          <p className="classroom-panel-empty">
            {flagFilter.trim()
              ? "No flagged question matches that."
              : "Nothing flagged yet. Flag a question while you are drilling when you want to come back to it."}
          </p>
        ) : null}

      </div>
    </div>
  );
}

function JournalSectionList({
  activeId,
  onClose,
}: {
  activeId: string | undefined;
  onClose?: () => void;
}) {
  const navigate = useNavigate();
  const query = useJournalEntries();
  const [filter, setFilter] = React.useState("");
  const rows = React.useMemo(() => {
    const source = query.data ?? [];
    const needle = filter.trim().toLowerCase();
    if (!needle) return source;
    return source.filter(
      (row) =>
        row.label.toLowerCase().includes(needle) ||
        row.qid.toLowerCase().includes(needle),
    );
  }, [filter, query.data]);

  const openRow = (qid: string) => {
    onClose?.();
    navigate(`/journal/${encodeURIComponent(qid)}`);
  };

  return (
    <div className="classroom-section-card">
      <PanelWash />
      <div className="classroom-panel-inner">
        <div className="classroom-section-heading">
          <h2>{SECTION_TITLES.journal}</h2>
          {onClose ? (
            <button type="button" onClick={onClose} aria-label="Close section list">
              <X size={16} />
            </button>
          ) : null}
        </div>

        {!query.error ? (
          <input
            type="search"
            className="classroom-panel-search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter by question ID"
            aria-label="Filter wrong answers"
          />
        ) : null}

        {query.isLoading && rows.length === 0 ? <StateSkeleton /> : null}

        {query.error ? (
          <div className="classroom-list-error">
            <p>Could not load this list.</p>
            <button
              type="button"
              className="classroom-button"
              onClick={() => void query.refetch()}
            >
              Try again
            </button>
          </div>
        ) : null}

        <div className="classroom-panel-list">
          {rows.map((row) => (
            <button
              type="button"
              key={row.qid}
              className={`classroom-panel-item${activeId === row.qid ? " classroom-panel-item-active" : ""}`}
              onClick={() => openRow(row.qid)}
            >
              <h3>{row.note?.title?.trim() || row.label}</h3>
              <time>
                {row.first_missed
                  ? new Date(row.first_missed).toLocaleDateString("en-CA", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })
                  : row.qtype}
              </time>
            </button>
          ))}
        </div>

        {!query.isLoading && !query.error && rows.length === 0 ? (
          <p className="classroom-panel-empty">
            {filter.trim()
              ? "No wrong answer matches that."
              : "You have no wrong answers yet."}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function SectionList({
  section,
  activeId,
  onClose,
}: {
  section: ClassroomSection;
  activeId: string | undefined;
  onClose?: () => void;
}) {
  if (section === "journal") {
    return <JournalSectionList activeId={activeId} onClose={onClose} />;
  }
  return (
    <StandardSectionList
      section={section}
      activeId={activeId}
      onClose={onClose}
    />
  );
}

// The Review tabs show their list in the page itself.
export function ReviewIndexList({ section }: { section: "journal" | "flagged" }) {
  return <div className="student-destination-review-list"><SectionList section={section} activeId={undefined} /></div>;
}

/** Keep slow route loads inside the classroom shell. */
function StageFallback() {
  const [showStatus, setShowStatus] = React.useState(false);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setShowStatus(true), 280);
    return () => window.clearTimeout(timer);
  }, []);
  return <div className="classroom-stage-pending">
    {showStatus && <span className="classroom-stage-loading" role="status">Loading page</span>}
  </div>;
}

/** One page that fails to draw must not take the header, and the way to every other page, with it. */
function Stage({ context }: { context: React.ContextType<typeof ClassroomLayoutContext> }) {
  const { key, search } = useLocation();
  return (
    <ErrorBoundary resetKey={key} onError={reportToWindow} fallback={(retry) => (
      <div className="classroom-stage-failed" role="alert">
        <h1>This page did not load</h1>
        <p>Your work is safe. Try again, or open another page from the bar above.</p>
        <button type="button" onClick={retry}>Try again</button>
      </div>
    )}>
      <React.Suspense fallback={startsRcDrill(search) ? <OpeningDrill /> : <StageFallback />}>
        <ClassroomMotionContent><Outlet context={context} /></ClassroomMotionContent>
      </React.Suspense>
    </ErrorBoundary>
  );
}

// main.tsx reloads once when a page's file is gone after a deploy. It listens on
// window, where a caught error never arrives by itself.
const reportToWindow = (error: Error) => window.reportError?.(error);

export default function ClassroomLayout() {
  const { user, authReady } = useAuth();
  const permissions = useUserPermissions();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const transitionRoot = React.useRef<HTMLDivElement>(null);
  useNoteReaderTransition(transitionRoot, location.pathname, location.key);
  const params = useParams();
  const [profileReady, setProfileReady] = React.useState(false);
  const [displayName, setDisplayName] = React.useState("");
  const [testDate, setTestDate] = React.useState<string | null>(null);
  const [onboarded, setOnboarded] = React.useState(false);
  // Kept with its owner, so a second account on this device never inherits the first one's answer.
  const [tour, setTour] = React.useState<{ id: string; seen: boolean } | null>(null);
  const userId = user?.id;
  // The same answer keeps the same object, so reading the profile again redraws nothing.
  const saveTour = React.useCallback((id: string, seen: boolean) => setTour((was) => was?.id === id && was.seen === seen ? was : { id, seen }), []);
  const setTourSeen = React.useCallback((seen: boolean) => { if (userId) saveTour(userId, seen); }, [userId, saveTour]);
  const [selectedSection, setSelectedSection] =
    React.useState<ClassroomSection | null>(null);
  const [sectionOverlayOpen, setSectionOverlayOpen] = React.useState(false);

  React.useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    return () => {
      document.documentElement.classList.remove("dark");
    };
  }, [theme]);

  React.useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    void (async () => {
      const { data: profile, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("class_id", user.id)
        .maybeSingle();
      if (cancelled) return;
      // A brand-new signup has no profile row and no name yet: they land here
      // anyway and pick the name up as step one of the orientation card. The
      // header falls back to their email until the card writes a real name.
      const profileWithTestDate = profile as typeof profile & {
        test_date?: string | null;
      };
      setDisplayName(profile?.display_name ?? "");
      setTestDate(profileWithTestDate?.test_date ?? null);
      setOnboarded(!!profile?.onboarding_completed_at);
      // A failed read says nothing about the tour, so it does not start one.
      if (!error) saveTour(user.id, !!profile?.has_seen_tour);
      setProfileReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, saveTour]);

  const pathSection = sectionFromPath(location.pathname);
  const drillHub = location.pathname === "/classroom/drill" || location.pathname === "/practice/drills";
  const destinationName = location.pathname.startsWith("/my-work") ? "My Work"
    : location.pathname.startsWith("/practice") ? "Practice"
    : location.pathname.startsWith("/review") ? "Review"
    : location.pathname.startsWith("/progress") ? "Review"
    : location.pathname.startsWith("/testing") ? "Testing Centre"
    : null;
  // Messages owns the whole stage: no section list, and none of
  // the reading-column padding. Like the drill hub it also has to suppress a
  // remembered section, or arriving from Notes would leave that list open.
  const messagesStage =
    location.pathname === "/inbox" || location.pathname.startsWith("/inbox/");
  // The teacher workspace draws its own section list inside this stage. Same
  // deal as Messages: full height, no reading column, no section list here.
  const workspaceStage =
    location.pathname === "/teacher" || location.pathname.startsWith("/teacher/");
  const studentsStage =
    location.pathname === "/student-analytics" || location.pathname.startsWith("/student-analytics/");
  // Booking a session is the second tab of the same Schedule page.
  const scheduleStage = location.pathname === "/schedule" || location.pathname === "/booking";
  const requestedSection =
    drillHub || destinationName || messagesStage || workspaceStage || studentsStage || scheduleStage ? null : pathSection ?? selectedSection;
  const activeSection = requestedSection &&
    (requestedSection !== 'work' && requestedSection !== 'notes' ||
      (!permissions.loading && (permissions.is_admin || permissions.has_classroom_access)))
    ? requestedSection : null;

  const closeSectionOverlay = React.useCallback(() => setSectionOverlayOpen(false), []);
  const sectionOverlayMotion = useClassroomOverlayMotion(Boolean(activeSection) && sectionOverlayOpen, "right");
  const overlaySection = useRetainedValue(activeSection, Boolean(activeSection));
  const sectionOverlayDialog = useDialogOverlay({
    open: sectionOverlayMotion.present,
    onClose: closeSectionOverlay,
    label: overlaySection ? SECTION_TITLES[overlaySection] : "Section list",
  });

  React.useEffect(() => {
    if (pathSection) setSelectedSection(pathSection);
    // The drill hub used to clear the remembered section here. `activeSection`
    // above already derives to null whenever `drillHub` is true, so the write
    // changed nothing on screen and only bought a second render pass at the
    // worst possible moment — mid-navigation. Clearing it also meant Notes →
    // Drill → Notes forgot where the student had been.
    if (location.pathname === "/classroom") {
      setSectionOverlayOpen(false);
    }
  }, [location.pathname, pathSection]);

  // Keyboard and touch students never hover, so they would pay the chunk fetch
  // on click. Warming it once the classroom is idle costs nothing visible and
  // makes the first Drill click as immediate as a hovered one.
  React.useEffect(() => {
    const idle = window.requestIdleCallback?.bind(window);
    if (!idle) {
      const timer = window.setTimeout(preloadDrillHub, 1500);
      return () => window.clearTimeout(timer);
    }
    const handle = idle(() => preloadDrillHub());
    return () => window.cancelIdleCallback?.(handle);
  }, []);

  // "Home" has to clear the remembered section as well as navigate — on
  // /classroom the path carries no section, so without this the third column
  // stays open and Home can never become the active item.
  const goHome = React.useCallback(() => {
    setSelectedSection(null);
    setSectionOverlayOpen(false);
    if (location.pathname !== "/classroom") navigate("/classroom");
  }, [location.pathname, navigate]);

  const openSection = React.useCallback((section: ClassroomSection) => {
    setSelectedSection(section);
    const breakpoint =
      section === "journal" ? "(max-width: 1399px)" : "(max-width: 1279px)";
    if (window.matchMedia(breakpoint).matches) {
      setSectionOverlayOpen(true);
    }
  }, []);

  // Nothing is drawn until this account's role is known: a guess would show a
  // teacher the student page, or either of them a frame that is about to change.
  if (!authReady || !user) return <AppLoading />;
  if (!roleKnown(permissions, user.id)) {
    if (!permissions.isError) return <AppLoading label="Opening your classroom" />;
    return (
      <AppNotice alert title="Your classroom did not load">
        <p>Your account and your work are safe. Check your connection and try again.</p>
        <div className="app-notice-actions">
          <button type="button" onClick={permissions.retry}>Try again</button>
        </div>
      </AppNotice>
    );
  }
  if (!profileReady) return <AppLoading label="Opening your classroom" />;

  const activeId = params.itemId ?? params.assignmentId ?? params.qid;
  const contextValue = {
    displayName,
    setDisplayName,
    testDate,
    setTestDate,
    openSection,
    onboarded,
    tourSeen: tour?.id === userId ? tour?.seen : undefined,
    setTourSeen,
  };
  // Until the orientation card captures a name, the header shows the address
  // they signed up with rather than an empty row and a blank avatar.
  const headerName = displayName || user.email || "";
  const journalDetail = /^\/journal\/[^/]+$/.test(location.pathname);
  const reviewFromQueue = /^\/(?:journal|flagged)\/[^/]+$/.test(location.pathname) && !!reviewReturnTo(location.search);
  // Home is a dashboard, not a reading column: it needs the whole stage
  // rather than the 720px measure every other reading surface uses.
  const homeStage = location.pathname === "/classroom";
  const rootClass = studentsStage ? "classroom-root classroom-root-students"
    : activeSection === "journal"
      ? `classroom-root classroom-root-journal${
          journalDetail ? " classroom-root-journal-detail" : ""
        }`
      : drillHub
        ? "classroom-root classroom-root-drill"
        : messagesStage
          ? "classroom-root classroom-root-messages"
        : workspaceStage
            ? "classroom-root classroom-root-workspace"
            : destinationName
              ? "classroom-root classroom-root-destination"
            : homeStage
              ? "classroom-root classroom-root-home"
              : scheduleStage
                ? "classroom-root classroom-root-schedule"
                : "classroom-root";

  const teacher = permissions.is_admin;
  return (
    <TeacherDesign.Provider value={teacher}>
    <StudentDesign.Provider value={!teacher}>
    <ToolbarScope>
    <ClassroomLayoutContext.Provider value={contextValue}>
      <div ref={transitionRoot} data-note-transition-mode={location.pathname.startsWith('/classroom/item/') ? 'reader' : location.pathname === '/my-work/notes' ? 'archive' : undefined} data-teacher693={teacher ? "" : undefined} data-student693={teacher ? undefined : ""} className={`${rootClass}${reviewFromQueue ? " classroom-root-review-return" : ""}`}>
        {activeSection && activeId && <button type="button" className="s-open-list" aria-haspopup="dialog" aria-expanded={sectionOverlayOpen} onClick={()=>setSectionOverlayOpen(true)}>All {SECTION_TITLES[activeSection].toLowerCase()}</button>}
        <aside className="classroom-sidebar">
          <ClassroomHeader teacher={teacher} displayName={headerName} activeSection={activeSection} onHome={goHome} />
        </aside>

        {activeSection && !reviewFromQueue ? (
          <aside data-note-transition-rail className="classroom-section-list">
            <SectionList section={activeSection} activeId={activeId} />
          </aside>
        ) : null}

        {journalDetail ? <Stage context={contextValue} />
          : messagesStage ? <main className="classroom-messages-stage"><Stage context={contextValue} /></main>
          : workspaceStage ? <main className="classroom-workspace-stage"><Stage context={contextValue} /></main>
          : (
            <main data-note-transition-stage className="classroom-stage">
              <div className="classroom-column"><Stage context={contextValue} /></div>
            </main>
          )}

        {overlaySection && sectionOverlayMotion.present ? (
          <div className="classroom-section-overlay" ref={sectionOverlayMotion.ref} style={{ overflow: "hidden" }}>
            <button
              type="button"
              className="classroom-overlay-backdrop"
              onClick={() => setSectionOverlayOpen(false)}
              aria-label="Close section list"
              tabIndex={-1}
            />
            <aside {...sectionOverlayDialog}>
              <SectionList
                section={overlaySection}
                activeId={activeId}
                onClose={() => setSectionOverlayOpen(false)}
              />
            </aside>
          </div>
        ) : null}
      </div>
    </ClassroomLayoutContext.Provider>
    </ToolbarScope>
    </StudentDesign.Provider>
    </TeacherDesign.Provider>
  );
}

export { SectionList as ClassroomSectionList };
