import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { useAuth } from "@/contexts/AuthContext";
import { useStudentWorkAccessReceipts } from "@/hooks/useStudentWorkState";
import { supabase } from "@/integrations/supabase/client";
import { classroomWorkIdentity } from "@/lib/studentWorkIdentity";
import { TEACHING_NOTE_TYPES, notesDetailRoute } from "@/lib/myWorkNotesNavigation";
import { teachingNoteText } from "@/components/my-work/teachingNotesArchiveData";
import { canGoLive } from "./gate";
import type { Action, Side } from "./model";

type Page = {
  id: string; student_id: string; title: string; type: string; visible_to_student: boolean;
  status: string; unlock_at: string | null;
};
const fields = "id,student_id,title,type,visible_to_student,status,unlock_at";

export function shareablePage(item: Page, studentId: string, now = Date.now()) {
  return item.student_id === studentId && item.visible_to_student &&
    TEACHING_NOTE_TYPES.some((t) => t === item.type) &&
    ["assigned", "in_progress", "completed"].includes(item.status) &&
    (!item.unlock_at || Date.parse(item.unlock_at) <= now);
}

export function pageId(key: string) {
  return /^page:([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.exec(key)?.[1];
}

/** Only a note ID travels in the event. Each reader uses their own account. */
export function SharedPagePicker({ onSend }: { onSend: (key: string) => void }) {
  const { studentId = "" } = useParams();
  const { user } = useAuth();
  const [search, setSearch] = React.useState("");
  const pages = useQuery({
    queryKey: ["live-shared-pages", user?.id, studentId],
    enabled: !!user && canGoLive(studentId),
    queryFn: async () => {
      const { data, error } = await supabase.from("classroom_items").select(fields)
        .eq("student_id", studentId).eq("visible_to_student", true)
        .in("type", [...TEACHING_NOTE_TYPES]).in("status", ["assigned", "in_progress", "completed"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data.filter((item) => shareablePage(item, studentId));
    },
  });
  const matches = pages.data?.filter((p) => p.title.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <>
      <label className="live-find"><input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Find a shared note" placeholder="Find a shared note or recap" /></label>
      <ul className="live-list">
        {pages.isPending ? <li className="live-none" role="status">Loading notes…</li>
          : pages.isError ? <li className="live-none" role="alert">Notes did not load. <button type="button" className="live-more" onClick={() => void pages.refetch()}>Try again</button></li>
          : !matches?.length ? <li className="live-none">{search ? "No matching notes." : "No notes shared with this student yet."}</li>
          : matches.map((item) => (
            <li key={item.id} className="live-line">
              <button type="button" onClick={() => onSend(`card:page:${item.id}`)}><b>{item.title}</b><em>Open for both</em></button>
            </li>
          ))}
      </ul>
    </>
  );
}

interface PageProps { id: string; side: Side; send: (action: Action) => void }

function usePage(id: string, studentId: string, viewer?: string) {
  return useQuery({
    queryKey: ["live-shared-page", viewer, studentId, id],
    enabled: !!viewer && canGoLive(studentId),
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("classroom_items")
        .select(`${fields},content_markdown,content_html,description,source_table,source_id`)
        .eq("student_id", studentId).eq("id", id).eq("visible_to_student", true).maybeSingle();
      if (error) throw error;
      return data && shareablePage(data, studentId) ? data : null;
    },
  });
}

type PageData = ReturnType<typeof usePage>["data"];
function StudentNote({ page }: { page: NonNullable<PageData> }) {
  const { data, isPending, isError, refetch } = useStudentWorkAccessReceipts();
  if (isPending) return <p role="status">Opening the note…</p>;
  if (isError) return <p role="alert">We couldn’t open the note. <button type="button" className="live-more" onClick={() => void refetch()}>Try again</button></p>;
  const identity = classroomWorkIdentity(page, data.practiceTests);
  if (!data.access.some((row) => row.available && row.source_table === identity?.sourceTable && row.source_id === identity.sourceId)) {
    return <p role="status">This note isn’t available. Ask Joshua to open another one.</p>;
  }
  return <NoteText page={page} student />;
}

function NoteText({ page, student = false }: { page: NonNullable<PageData>; student?: boolean }) {
  // The shared reading copy is inert. Links, embeds and editing stay on the actual Notes page.
  const text = page.content_html ? teachingNoteText(page) : page.content_markdown || page.description;
  return (
    <article className="live-shared-page">
      <h2>{page.title}</h2>
      {page.content_markdown && !page.content_html
        ? <ReactMarkdown skipHtml disallowedElements={["a", "img"]} unwrapDisallowed>{page.content_markdown}</ReactMarkdown>
        : text && <p>{text}</p>}
      {student && <a href={notesDetailRoute(page.id)} target="_blank" rel="noopener noreferrer" className="live-more">Open in My Work in a new tab</a>}
    </article>
  );
}

export function SharedPage({ id, side, send }: PageProps) {
  const { user } = useAuth();
  const { studentId } = useParams();
  const student = side === "s";
  const page = usePage(id, (student ? user?.id : studentId) ?? "", user?.id);
  return (
    <section className="live-side" aria-label="Shared note" data-full>
      <header><p>Shared note</p>{!student && <button type="button" className="q-btn" aria-label="Close shared note" onClick={() => send({ k: "card", id: null })}><X size={18} aria-hidden /></button>}</header>
      <div className="live-card-body" tabIndex={0} role="region" aria-label="Note">
        {page.isPending ? <p role="status">Opening the note…</p>
          : page.isError ? <p role="alert">We couldn’t open the note. <button type="button" className="live-more" onClick={() => void page.refetch()}>Try again</button></p>
          : !page.data ? <p role="status">This note isn’t available.</p>
          : student ? <StudentNote page={page.data} /> : <NoteText page={page.data} />}
      </div>
    </section>
  );
}
