import { useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { quickNoteSource } from '@/components/my-work/personalNotes'
import { textToNoteBody } from '@/components/my-work/studentNoteText'
import { createPage, type JournalPage } from '@/lib/journalService'

type Draft = { text: string; path: string }
export const personalNotesKey = (actorId: string) => ['my-work', 'student-notes', actorId]

/**
 * The unsaved note. The toolbar owns it, not the panel, so closing the panel keeps the words and lets a save
 * finish. The draft lasts for this browser tab, one per account, and only a confirmed save clears it.
 */
export function useQuickNote(actorId: string) {
  const key = 'lsatu.quicknote.' + actorId
  const loc = useLocation()
  const client = useQueryClient()
  const saving = useRef(false)
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem(key) || 'null')
      if (typeof stored?.text === 'string' && typeof stored.path === 'string') return stored
    } catch { /* A fresh draft is still available. */ }
    return { text: '', path: '' }
  })
  const [saved, setSaved] = useState<JournalPage | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const source = quickNoteSource(draft.text.trim() ? draft.path : loc.pathname + loc.search)

  function update(text: string) {
    const next = { text, path: text.trim() ? source?.href ?? '' : '' }
    setDraft(next)
    setSaved(null)
    try { sessionStorage.setItem(key, JSON.stringify(next)); setError('') }
    catch { setError('Copy your draft before leaving this page.') }
  }

  async function save() {
    if (!draft.text.trim() || saving.current) return
    saving.current = true
    setPending(true)
    try {
      const page = await createPage({
        expectedOwnerId: actorId, title: Array.from(draft.text.trim().split('\n')[0]).slice(0, 64).join(''),
        body: textToNoteBody(draft.text), properties: { origin: 'my_work_note', quickNote: true, source: source?.href ?? '' },
      })
      if (page.user_id !== actorId) throw new Error('Account changed')
      // An older request can finish after the student has reopened the editor.
      try {
        if (sessionStorage.getItem(key) === JSON.stringify(draft)) sessionStorage.removeItem(key)
      } catch { /* The saved copy is confirmed. Leave recovery data intact. */ }
      setDraft({ text: '', path: '' })
      setError('')
      setSaved(page)
      const queryKey = personalNotesKey(actorId)
      // Do not seed a never-loaded notebook with only one page.
      client.setQueryData<JournalPage[]>(queryKey, old => old && [page, ...old.filter(item => item.id !== page.id)])
      void client.invalidateQueries({ queryKey })
    } catch { setError('Could not confirm the save. Check your notes before trying again.') }
    finally { saving.current = false; setPending(false) }
  }

  return { text: draft.text, source, saved, error, pending, update, save, forgetSaved: () => setSaved(null) }
}
export type QuickNote = ReturnType<typeof useQuickNote>
