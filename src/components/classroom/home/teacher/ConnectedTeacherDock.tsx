import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useInbox } from "@/hooks/useInbox";
import { buildRoster, buildUnreadThreads } from "./teacherHomeModel";
import { useTeacherRosterQuery } from "./useTeacherHome";
import { useTeacherAgenda } from "./useTeachingDesk";
import "./observatory.css";
import { TeacherDock } from "./TeacherDock";

// Keep the launcher independent of the Home task board. Fetch panel data only on demand.
export default function ConnectedTeacherDock({ actorId }: { actorId: string }) {
  const navigate = useNavigate();
  const [panel, setPanel] = useState<string | null>(null);
  const roster = useTeacherRosterQuery(actorId, panel === "search" || panel === "stu");
  const agenda = useTeacherAgenda(actorId, panel === "cal");
  const inbox = useInbox();
  return <TeacherDock
    initiallyExpanded
    actorId={actorId}
    onPanel={setPanel}
    students={roster.data ? buildRoster(roster.data).all : []}
    rosterReady={!!roster.data}
    rosterError={roster.isError}
    unread={inbox.loaded ? buildUnreadThreads(inbox.conversations, actorId, new Date()) : []}
    unreadTotal={inbox.loaded ? inbox.unreadCount : null}
    events={agenda.data?.events}
    onOpen={route => navigate(route)}
  />;
}
