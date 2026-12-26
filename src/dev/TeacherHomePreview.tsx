/**
 * Dev-only preview of the teacher Home v2 ("observatory") with sample data.
 * Events are placed relative to the real clock, so the orrery and countdown
 * behave as they will live.
 */
import { useState } from "react";
import { useTeacherTranscriptFixture } from "./TeacherTranscriptFixture";
import { tierFlags, type ManagedUser } from "@/lib/adminUsers";
import type { DeskActions, ManualTask } from "@/components/classroom/home/teacher/teachingDeskModel";
import { TeacherHomeView } from "@/components/classroom/home/teacher/TeacherHomeView";
import type { TeacherHomeModel } from "@/components/classroom/home/teacher/teacherHomeModel";
import { EMPTY_DESK, type AgendaEvent } from "@/components/classroom/home/teacher/teachingDeskModel";
import "@/components/classroom/home/home.css";
import "@/components/classroom/classroom.css";

function at(dayOffset: number, hm: string) {
  const [h, m] = hm.split(":").map(Number);
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(h, m, 0, 0);
  return d;
}
function ev(id: string, day: number, start: string, mins: number, name: string | null): AgendaEvent {
  const s = at(day, start);
  return {
    id,
    title: name ? `LSAT session: ${name}` : "Consultation",
    starts_at: s.toISOString(),
    ends_at: new Date(s.getTime() + mins * 60_000).toISOString(),
    status: "confirmed",
    calendar_url: "https://calendar.google.com/calendar/u/0/r",
    student_id: name ? `sample-${name.split(" ")[0].toLowerCase()}` : null,
    student_name: name,
    kind: name ? "session" : "consultation",
  };
}
const EVENTS = [
  ev("s-lydia", 0, "15:00", 60, "Lydia Park"),
  ev("c-today", 0, "19:00", 45, null),
  ev("s-celia", 1, "13:00", 60, "Celia Moreno"),
  ev("s-hana", 1, "16:00", 60, "Hana Ito"),
  ev("s-zoe", 2, "17:00", 60, "Zoë Adams"),
  ev("s-marcus", 3, "10:00", 60, "Marcus Lee"),
];

const task = (id: string, name: string, notes: boolean) => ({
  id, revision: 1, student_id: `sample-${id}`, student_name: name, source_title: `LSAT session: ${name}`,
  starts_at: at(-1, "13:00").toISOString(), ends_at: at(-1, "14:00").toISOString(),
  source_state: "ended" as const, match_state: "matched" as const, transcript_doc_id: notes ? "preview_document_fixture_123" : null, transcript_source: "auto" as const,
  transcript_status: notes ? "linked" as const : "waiting" as const, drive_folder_url: null, local_slug: null,
  recap_done: false, notes_done: notes, work_assigned: false, handled_at: null, kind: "session" as const,
});

const MODEL: TeacherHomeModel = {
  greeting: "Good morning",
  displayName: "Joshua",
  dateline: new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date()),
  unread: {
    state: "ready", total: 3,
    rows: [
      { id: "m1", name: "Celia Moreno", initial: "C", snippet: "Can we move Friday to 5?", timeLabel: "9:12 am", receivedAt: new Date().toISOString(), hasAttachments: false, route: "/inbox" },
      { id: "m2", name: "Ivory Chen", initial: "I", snippet: "Here is my PT 156 review sheet", timeLabel: "Yesterday", receivedAt: new Date().toISOString(), hasAttachments: true, route: "/inbox" },
    ],
  },
  roster: { state: "ready", total: 3, recent: [
    { id: "sample-lydia", name: "Lydia Park", activityLabel: "Active today", route: "/teacher/students/sample-lydia" },
    { id: "sample-celia", name: "Celia Moreno", activityLabel: "Active yesterday", route: "/teacher/students/sample-celia" },
    { id: "sample-hana", name: "Hana Ito", activityLabel: "Active yesterday", route: "/teacher/students/sample-hana" },
  ] },
  sessions: { state: "ready", rows: [] },
  postSession: {
    state: "ready",
    data: {
      settings: { enabled: true, activation_cutoff: "2026-10-01", last_success_at: new Date().toISOString(), last_error: null, drive_root_url: null, catching_up: false },
      tasks: [task("celia", "Celia Moreno", true), task("marcus", "Marcus Lee", false), task("hana", "Hana Ito", false)],
      handled: [], total: 3, handled_total: 3,
    },
  } as TeacherHomeModel["postSession"],
  desk: { ...EMPTY_DESK, actorId: "preview", agenda: { state: "ready", data: { events: EVENTS } },
    results: { state: "ready", data: ["Lydia Park", "Lydia Park", "Hana Ito"].map((name, i) => ({
      id: `sample-result-${i}`, student_id: `sample-${name.split(" ")[0].toLowerCase()}`,
      student_name: name, title: "PT110 · 3", score: "19/26",
      completed_at: at(-i - 1, "13:00").toISOString(),
    })) } } as TeacherHomeModel["desk"],
};

const sampleAccounts = [
  { class_id: "sample-hana", display_name: "Hana Ito", email: "hana@example.test", created_at: at(0, "08:15").toISOString(), access_tier: null },
  { class_id: "sample-celia", display_name: "Celia Moreno", email: "celia@example.test", created_at: at(-1, "13:00").toISOString(), access_tier: null },
  { class_id: "sample-lydia", display_name: "Lydia Park", email: "lydia@example.test", access_tier: "tier_1" },
].map((account) => ({ role: "student", archived_at: null, archived_reason: null, last_seen_at: null,
  ...tierFlags(account.access_tier === "tier_1" ? "tier_1" : "tier_3"), ...account,
})) as ManagedUser[];

const saveSampleAccess: DeskActions["saveHomeAccess"] = async (person, tier, draft) =>
  ({ ...person, ...tierFlags(tier), ...draft, access_tier: tier });

export default function TeacherHomePreview({ onOpen }: { onOpen?: (path: string) => void } = {}) {
  const [accounts, setAccounts] = useState(sampleAccounts);
  const transcript = new URLSearchParams(window.location.search).get("state") === "transcript";
  const additionalTasks = useTeacherTranscriptFixture(transcript);
  const [tasks, setTasks] = useState<ManualTask[]>([]);
  const page = (handled: boolean) => {
    const items = tasks.filter((task) => Boolean(task.handled_at) === handled);
    return { items, total: items.length, next_cursor: null };
  };
  const model: TeacherHomeModel = {
    ...MODEL,
    desk: {
      ...MODEL.desk!,
      manual: { state: "ready", data: page(false) },
      loadManual: async (handled) => page(handled),
      mutateManual: async (task, change) => {
        if (change.action === "create" && change.title) {
          const student = MODEL.roster.recent.find((row) => row.id === change.studentId);
          setTasks((rows) => [...rows, {
            id: crypto.randomUUID(), revision: 1, title: change.title!,
            student_id: student?.id ?? null, student_name: student?.name ?? null,
            kind: "manual", blocker: null, created_at: new Date().toISOString(), handled_at: null,
          }]);
        } else if (task) {
          setTasks((rows) => rows.map((row) => row.id === task.id ? {
            ...row,
            revision: row.revision + 1,
            blocker: change.action === "edit" ? change.blocker ?? null : row.blocker,
            handled_at: change.action === "handle" ? new Date().toISOString()
              : change.action === "reopen" ? null : row.handled_at,
          } : row));
        }
      },
      access: { state: "ready", data: accounts },
      actions: { ...MODEL.desk?.actions, saveHomeAccess: saveSampleAccess } as DeskActions,
      refreshAccess: (person) => {
        if (person) setAccounts((rows) => rows.map((row) => row.class_id === person.class_id ? person : row));
      },
    },
  };
  if (onOpen) return <TeacherHomeView model={model} additionalTasks={additionalTasks} onOpen={onOpen} />;
  return (
    <div className="classroom-root classroom-root-home">
      <main className="classroom-stage">
        <div className="classroom-column">
          <TeacherHomeView model={model} additionalTasks={additionalTasks} onOpen={(r) => console.info("open", r)} />
        </div>
      </main>
    </div>
  );
}
