import { teachingNoteDate } from './teachingNoteDates';
import DOMPurify from 'dompurify';
import type { ClassroomItem } from '@/hooks/useClassroomItems';
import { classroomNotes, isNoteUnread } from '@/components/classroom/classroomData';
import type { TeachingNoteType } from '@/lib/myWorkNotesNavigation';

/** Parse only inert, sanitized content. No authored resources enter the live document. */
export function htmlToArchiveText(html: string): string {
  const template = document.createElement('template');
  template.innerHTML = DOMPurify.sanitize(html, {
    FORBID_TAGS: ['style', 'script', 'img', 'iframe', 'video', 'audio', 'source', 'link', 'object', 'embed', 'svg', 'math'],
    FORBID_ATTR: ['src', 'srcset', 'href', 'style'],
  });
  template.content.querySelectorAll('p,div,br,li,h1,h2,h3,h4,h5,h6,tr,td,th').forEach(node => {
    const heading = /^H[1-6]$/.test(node.tagName);
    node.after(heading && !/[.!?]$/.test(node.textContent?.trim() ?? '') ? '. ' : ' ');
  });
  return (template.content.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function teachingNoteText(item: Pick<ClassroomItem, 'content_html' | 'content_markdown' | 'description'>): string {
  const html = item.content_html && htmlToArchiveText(item.content_html);
  return html || notePreviewText(item.content_markdown) || notePreviewText(item.description);
}

/** Strip common formatting for previews only. The reader keeps the original. */
export function notePreviewText(value?: string | null) {
  return (value ?? '')
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+(?:\[[ xX]\]\s*)?/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/(\*\*|__|[*_\x60])([^\n]+?)\1/g, '$2')
    .replace(/\s+/g, ' ').trim();
}

export function groupNotesByMonth(notes: ClassroomItem[]) {
  const groups = new Map<string, { key: string; label: string; notes: ClassroomItem[] }>();
  for (const note of notes) {
    const { key, month } = teachingNoteDate(note.created_at);
    if (!groups.has(key)) groups.set(key, { key, label: month, notes: [] });
    groups.get(key)!.notes.push(note);
  }
  return [...groups.values()];
}

export function orderedTeachingNotes(items: ClassroomItem[]) {
  const time = (item: ClassroomItem) => {
    const value = Date.parse(item.created_at);
    return Number.isFinite(value) ? value : -Infinity;
  };
  return classroomNotes(items).sort((a, b) => time(b) - time(a) || a.id.localeCompare(b.id));
}

export function archiveShown(value: string | null) {
  return value && /^\d+$/.test(value) ? Math.max(12, Math.min(10000, Number(value))) : 12;
}

export function filterTeachingNotes(notes: ClassroomItem[], text: Map<string, string>, query: string, unreadOnly: boolean, type: TeachingNoteType | '' = '') {
  const term = query.trim().toLocaleLowerCase();
  return notes.filter((note) => {
    if ((type && note.type !== type) || (unreadOnly && !isNoteUnread(note))) return false;
    if (!term) return true;
    const date = teachingNoteDate(note.created_at);
    return [note.title, notePreviewText(note.description), text.get(note.id), notePreviewText(note.content_markdown),
      date.month, date.label, date.key].some(field => field?.toLocaleLowerCase().includes(term));
  });
}

export function nearestArchiveNote(previousIds: string[], openedId: string, currentIds: string[]) {
  if (currentIds.includes(openedId)) return openedId;
  const index = previousIds.indexOf(openedId);
  for (let distance = 1; distance <= previousIds.length; distance++) {
    const next = previousIds[index + distance];
    const before = previousIds[index - distance];
    if (next && currentIds.includes(next)) return next;
    if (before && currentIds.includes(before)) return before;
  }
  return currentIds[0];
}
