import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format, isThisYear, isToday } from 'date-fns'
import { ChevronDown } from 'lucide-react'
import { personalNotePath } from '@/components/my-work/personalNotes'
import { noteBodyToText } from '@/components/my-work/studentNoteText'
import { listPages } from '@/lib/journalService'
import { personalNotesKey, type QuickNote } from './useQuickNote'

const day = (value: string) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : isToday(date) ? 'Today' : format(date, isThisYear(date) ? 'MMM d' : 'MMM d, yyyy')
}

/** Write a note and read back the latest ones, without leaving the page. */
export function NotesPanel({ actorId, note, go }: { actorId: string; note: QuickNote; go: (path: string) => void }) {
  const [reading, setReading] = useState<string | null>(null)
  const notes = useQuery({ queryKey: personalNotesKey(actorId), queryFn: listPages, staleTime: 60_000 })
  const recent = (notes.data ?? [])
    .filter(page => page.user_id === actorId && page.type === 'doc' && !page.is_archived)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 4)

  return <div className="s-notes-panel">
    <textarea aria-label="New note" autoFocus readOnly={note.pending} value={note.text}
      placeholder="What do you want to remember or ask at your next lesson?"
      onChange={e => note.update(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) { e.preventDefault(); void note.save() }
      }}/>
    {note.error && <p role="alert">{note.error}</p>}
    <div className="s-note-actions">
      {note.saved
        ? <span><span role="status">Saved to Personal notes</span> <button type="button" className="s-text" onClick={() => go(personalNotePath(note.saved!.id))}>Open note</button></span>
        : <span>{note.source ? 'From ' + note.source.label : ''}</span>}
      <button type="button" className="s-save" aria-keyshortcuts="Control+Enter Meta+Enter" onClick={() => void note.save()}
        disabled={!note.text.trim() || note.pending}>{note.pending ? 'Saving…' : 'Save note'}</button>
    </div>
    <h3>Recent notes</h3>
    {notes.isError && !notes.data
      ? <p role="alert">Your saved notes did not load. <button type="button" className="s-text" onClick={() => void notes.refetch()}>Try again</button></p>
      : notes.isPending ? <p role="status">Loading your notes…</p>
      : !recent.length ? <p>Notes you save will show here.</p>
      : <ul>{recent.map(page => {
        const open = reading === page.id
        return <li key={page.id}>
          <button type="button" aria-expanded={open} onClick={() => setReading(open ? null : page.id)}>
            <strong>{page.title || 'Untitled note'}</strong><time dateTime={page.updated_at}>{day(page.updated_at)}</time>
            <ChevronDown size={16} aria-hidden="true"/>
          </button>
          {open && <div>
            <p>{noteBodyToText(page.body) || 'This note is empty.'}</p>
            <button type="button" className="s-text" onClick={() => go(personalNotePath(page.id))}>Edit this note</button>
          </div>}
        </li>
      })}</ul>}
  </div>
}
