import "../home.css";
import * as React from "react";
import { ArrowUpRight } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useInbox } from "@/hooks/useInbox";
import { buildRoster, buildUnreadThreads, filterStudents } from "./teacherHomeModel";
import { clockLabel, eventName, timedEvents } from "./observatoryModel";
import { safeGoogleLink } from "./teachingDeskModel";
import { useTeacherRosterQuery } from "./useTeacherHome";
import { useTeacherAgenda } from "./useTeachingDesk";

// What the teacher toolbar opens. Each part loads its own data when it opens,
// and shares it with Home and the workspace through the query cache.

const AssignmentBuilder = React.lazy(() => import("@/components/teacher/AssignmentBuilder"));

type PanelProps = { actorId: string; go: (path: string) => void };

function useStudents(actorId: string) {
  const roster = useTeacherRosterQuery(actorId, true);
  const students = React.useMemo(() => (roster.data ? buildRoster(roster.data).all : []), [roster.data]);
  return { students, ready: !!roster.data, failed: roster.isError && !roster.data, retry: () => void roster.refetch() };
}

function Failed({ what, retry }: { what: string; retry: () => void }) {
  return <p role="alert">{what} did not load. <button type="button" className="s-text" onClick={retry}>Try again</button></p>;
}

/** Up and Down move between the search box and the rows. */
function walk(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const stops = [...event.currentTarget.querySelectorAll<HTMLElement>("input, .s-row")];
  const next = stops[stops.indexOf(document.activeElement as HTMLElement) + (event.key === "ArrowDown" ? 1 : -1)];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

export function StudentsPanel({ actorId, go, typing }: PanelProps & { typing: boolean }) {
  const { students, ready, failed, retry } = useStudents(actorId);
  const [query, setQuery] = React.useState("");
  const found = filterStudents(students, query).slice(0, 12);
  return (
    <div className="s-teacher-panel" onKeyDown={walk}>
      <input
        type="search"
        aria-label="Search students"
        placeholder="Find a student"
        autoComplete="off"
        autoFocus={typing}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && query.trim() && found[0]) go(found[0].route);
        }}
      />
      {failed ? <Failed what="Your students" retry={retry} />
        : !ready ? <p role="status">Loading students…</p>
        : found.length ? (
          <ul aria-label={query.trim() ? "Matching students" : "Recently active students"}>
            {found.map((student) => (
              <li key={student.id}>
                <button type="button" className="s-row" onClick={() => go(student.route)}>
                  <strong>{student.name}</strong>
                  <small>{student.activityLabel}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : <p role="status">{query.trim() ? `No student matches “${query.trim()}”.` : "No students yet."}</p>}
    </div>
  );
}

export function UnreadPanel({ actorId, go }: PanelProps) {
  const inbox = useInbox();
  const unread = inbox.loaded ? buildUnreadThreads(inbox.conversations, actorId, new Date()) : [];
  return (
    <div className="s-teacher-panel" onKeyDown={walk}>
      {!inbox.loaded ? <p role="status">Loading messages…</p>
        : unread.length ? (
          <ul aria-label="Unread conversations">
            {unread.map((thread) => (
              <li key={thread.id}>
                <button type="button" className="s-row" onClick={() => go(thread.route)}>
                  <strong>{thread.name}</strong>
                  <small>{thread.timeLabel}</small>
                  <span>{thread.snippet}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p>No unread conversations.</p>}
    </div>
  );
}

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short" });

export function CalendarPanel({ actorId, go }: PanelProps) {
  const agenda = useTeacherAgenda(actorId, true);
  const events = agenda.data?.events;
  const upcoming = timedEvents(events).filter(({ end }) => end.getTime() > Date.now()).slice(0, 8);
  return (
    <div className="s-teacher-panel" onKeyDown={walk}>
      {!events ? (agenda.isPending ? <p role="status">Loading your calendar…</p> : <Failed what="Your calendar" retry={() => void agenda.refetch()} />)
        : upcoming.length ? (
          <ul aria-label="Upcoming events">
            {upcoming.map(({ event, start }) => {
              const link = safeGoogleLink(event.calendar_url, "calendar");
              const row = <><strong>{eventName(event)}</strong><small>{weekday.format(start)} {clockLabel(start)}</small></>;
              return (
                <li key={event.id}>
                  {event.student_id ? (
                    <button type="button" className="s-row" onClick={() => go(`/teacher/students/${encodeURIComponent(event.student_id!)}`)}>{row}</button>
                  ) : link ? (
                    <a className="s-row" href={link} target="_blank" rel="noopener noreferrer">{row}</a>
                  ) : <div className="s-row">{row}</div>}
                </li>
              );
            })}
          </ul>
        ) : <p>No events in the next seven days.</p>}
      <a className="s-text" href="https://calendar.google.com/calendar/u/0/r" target="_blank" rel="noopener noreferrer">Google Calendar<ArrowUpRight size={15} aria-hidden="true" /></a>
    </div>
  );
}

export function AssignSheet({ actorId, onClose }: { actorId: string; onClose: () => void }) {
  const { students, ready, failed, retry } = useStudents(actorId);
  const [studentId, setStudentId] = React.useState("");
  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="home-desk-sheet" overlayClassName="home-desk-overlay">
        <SheetHeader>
          <SheetTitle>Assign work</SheetTitle>
          <SheetDescription>Choose a student and the work you want to assign.</SheetDescription>
        </SheetHeader>
        <div className="mt-5 space-y-5">
          {failed ? <Failed what="Your students" retry={retry} /> : null}
          <label className="block space-y-2 text-sm">
            <span>Student</span>
            <select
              className="min-h-11 w-full rounded-md border bg-background px-3"
              value={studentId}
              disabled={!ready}
              onChange={(event) => setStudentId(event.target.value)}
            >
              <option value="">{ready ? "Choose a student" : failed ? "Students did not load" : "Loading students…"}</option>
              {students.map((student) => <option value={student.id} key={student.id}>{student.name}</option>)}
            </select>
          </label>
          {studentId ? (
            <React.Suspense fallback={<p role="status">Loading the assignment form…</p>}>
              <AssignmentBuilder key={studentId} studentId={studentId} adminUserId={actorId} onClose={onClose} />
            </React.Suspense>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
