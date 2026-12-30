import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = resolve(__dirname, '../..');
const read = (path: string) => readFileSync(join(src, path), 'utf8');
const desk = readdirSync(join(src, 'pages/teacher/desk')).filter((f) => f.endsWith('.tsx') && !f.includes('.test.'));

// Every panel a teacher room draws. The rooms are light, so a fixed dark
// surface shows up as a black slab with unreadable text.
const ROOM_FILES = [
  'pages/admin/StudentHub.tsx',
  ...desk.map((f) => `pages/teacher/desk/${f}`),
  ...['BootcampReferences', 'BootcampReferenceDetail', 'TeacherAssistant', 'TeacherSessionIngest', 'TeacherTemplates', 'TeacherWeeklyPlans', 'TutorCorpus'].map((f) => `pages/teacher/${f}.tsx`),
  ...['StudentOverview', 'StudentNotes', 'StudentNoteDialog', 'HubStudentList', 'HubWorkspace', 'HubContextPanel', 'LibraryBrowser'].map((f) => `components/hub/${f}.tsx`),
  ...['ActionCard', 'AttachmentBar', 'TAChatView'].map((f) => `components/ta/${f}.tsx`),
  ...['PostedRecapsList', 'RecapComposer', 'SessionBundleReview', 'StudentAssignmentDetail', 'schedule/StudentBookingPanel', 'ai-ta/ActionCard', 'templates/TemplateSuggestionPalette'].map((f) => `components/teacher/${f}.tsx`),
];

describe('teacher rooms stay light', () => {
  it.each(ROOM_FILES)('%s has no fixed dark surface', (path) => {
    expect(read(path).match(/bg-(?:zinc|neutral)-(?:[789]00|950)|bg-\[#[0-4][0-9a-f]{2}(?:[0-9a-f]{3})?\]|text-(?:zinc|neutral)-[1-6]00|prose-invert/g) ?? []).toEqual([]);
  });

  it('sets the room colours where dialogs can inherit them', () => {
    expect(read('components/student693/teacher.css')).toMatch(/body:has\(\[data-teacher693\] \.teacher-workspace\),\s*\[data-teacher693\]\.classroom-root \.teacher-workspace \{/);
  });
});
