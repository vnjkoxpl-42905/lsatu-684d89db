import { useMemo, useState } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import ClassroomMarkdown from '@/components/classroom/ClassroomMarkdown';
import { useStudentClassroomItems, type ClassroomItem } from '@/hooks/useClassroomItems';
import { filterTeachingNotes, groupNotesByMonth, notePreviewText, orderedTeachingNotes, teachingNoteText } from '@/components/my-work/teachingNotesArchiveData';
import { teachingNoteDate } from '@/components/my-work/teachingNoteDates';

const labels: Record<string, string> = {
  session_recap: 'Session recap', smartboard_recap: 'Whiteboard recap',
  note: 'Note', announcement: 'Announcement',
};

// A teacher preview never runs a student's interactive exercise or acknowledges it.
export function PostedRecapRow({ recap, text }: { recap: ClassroomItem; text?: string }) {
  const [open, setOpen] = useState(false);
  const fullText = text ?? teachingNoteText(recap);
  const description = notePreviewText(recap.description);
  const hasBody = Boolean(fullText || recap.content_markdown || description);
  return (
    <li className="border-b border-zinc-200 py-3 last:border-0 dark:border-zinc-700 [overflow-wrap:anywhere]">
      <button type="button" className="flex min-h-11 w-full items-center justify-between gap-4 text-left"
        disabled={!hasBody} aria-expanded={hasBody ? open : undefined} onClick={() => setOpen(v => !v)}>
        <span>
          <span className="block text-xs text-zinc-600 dark:text-zinc-300">
            {labels[recap.type]} · {teachingNoteDate(recap.created_at).label}
            {!recap.visible_to_student && <strong> · Hidden from student</strong>}
          </span>
          <strong className="mt-1 block text-base font-medium">{recap.title}</strong>
        </span>
        {hasBody && <ChevronDown aria-hidden size={18} className={open ? 'rotate-180 shrink-0' : 'shrink-0'} />}
      </button>
      {open ? <div className="mt-3 max-w-prose space-y-3 text-sm leading-6">
        {description && description !== fullText && <p>{description}</p>}
        {recap.content_markdown && <ClassroomMarkdown className="[&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5 [&_p]:mb-2 [&_a]:underline">{recap.content_markdown}</ClassroomMarkdown>}
        {fullText && (!recap.content_markdown || fullText !== notePreviewText(recap.content_markdown)) && <p>{fullText}</p>}
      </div> : <p className="mt-1 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-300">{description || fullText}</p>}
    </li>
  );
}

export default function PostedRecapsList({ studentId }: { studentId: string | null }) {
  const { data, isLoading, error } = useStudentClassroomItems(studentId);
  const notes = useMemo(() => orderedTeachingNotes((data ?? []).filter(item => item.student_id === studentId)), [data, studentId]);
  const text = useMemo(() => new Map(notes.map(note => [note.id, teachingNoteText(note)])), [notes]);
  if (!studentId) return null;
  if (isLoading) return <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading notes…</p>;
  if (error) return <p role="alert">Could not load what has been posted.</p>;
  if (!notes.length) return <p>No notes posted yet.</p>;
  return <PostedArchive key={studentId} notes={notes} text={text} />;
}

function PostedArchive({ notes, text }: { notes: ClassroomItem[]; text: Map<string, string> }) {
  const [query, setQuery] = useState('');
  const matches = filterTeachingNotes(notes, text, query, false);
  return <div className="rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
    <input type="search" aria-label="Search posted notes" value={query} onChange={event => setQuery(event.target.value)}
      placeholder="Search by topic or month…" className="min-h-11 w-full rounded-lg border border-zinc-400 bg-transparent px-3 text-sm" />
    {!matches.length && <p role="status" className="mt-4">No matching notes.</p>}
    {groupNotesByMonth(matches).map(group => <section key={group.key}>
      <h3 className="mb-1 mt-5 text-sm font-semibold">{group.label} · {group.notes.length}</h3>
      <ul>{group.notes.map(note => <PostedRecapRow key={note.id} recap={note} text={text.get(note.id)} />)}</ul>
    </section>)}
  </div>;
}
