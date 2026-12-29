import type { DeskIconName } from '@/components/student693/DeskIcon';

/** A message the app wrote when Joshua sent work, read back into its parts. */
export interface WorkMessage {
  /** Homework, Note, Section and so on. */
  kind: string;
  title: string;
  /** What was sent word for word, for matching against the work itself. */
  sentTitle: string;
  details: string;
  route: string;
  action: string;
  icon: DeskIconName;
}

// "View in your Classroom: /route", "Start it in your Classroom: /route" and the like, always the last line.
const LAST_LINE = /(?:^|\n)[A-Z][a-z]+(?: it)? in your Classroom: (\/[A-Za-z0-9_/?#=&.%:-]+)\s*$/;
const FIRST_LINE = /^New ([a-z][a-z ]{1,24}): (.+)$/;
const SECTION_CODE = /^PT\s?(\d+)\s?[.·]\s?S(\d)(?:\s*\((LR|RC)\))?$/i;
const SUBJECT = { LR: 'Logical Reasoning', RC: 'Reading Comprehension' } as const;

function look(kind: string, route: string): Pick<WorkMessage, 'kind' | 'action' | 'icon'> {
  if (/note|recap/.test(kind) || /\/notes?\b/.test(route)) return { kind: /recap/.test(kind) ? 'Session recap' : 'Note', action: 'Read it', icon: 'notes' };
  if (/homework/.test(kind)) return { kind: 'Homework', action: 'Start homework', icon: 'sheet' };
  if (/drill/.test(kind) || /drill/.test(route)) return { kind: 'Drill', action: 'Open drill', icon: 'drill' };
  if (/\/(practice\/exams|testing|practice-test)/.test(route)) return { kind: 'Timed work', action: 'Open it', icon: 'timer' };
  if (/activit/.test(kind + route)) return { kind: 'Activity', action: 'Open activity', icon: 'piece' };
  if (/bootcamp/.test(kind + route)) return { kind: 'Bootcamp', action: 'Open it', icon: 'steps' };
  return { kind: 'Assignment', action: 'Open assignment', icon: 'sheet' };
}

/** Null for anything a person typed, so an ordinary message is never redrawn as work. */
export function readWorkMessage(body: string): WorkMessage | null {
  const text = body.replace(/\r\n?/g, '\n').trim();
  const last = LAST_LINE.exec(text);
  if (!last) return null;
  const above = text.slice(0, last.index).trim();
  const [first = '', ...rest] = above.split('\n');
  const named = FIRST_LINE.exec(first.trim());
  const sentTitle = (named ? named[2] : first).trim();
  if (!sentTitle || sentTitle.length > 160) return null;

  let title = sentTitle;
  let details = rest.join('\n').trim();
  const look_ = look((named?.[1] ?? '').toLowerCase(), last[1]);
  // "PT156.S2 (LR)" is how Joshua files a section. A student reads the test and the section.
  const code = SECTION_CODE.exec(sentTitle);
  if (code) {
    title = `PrepTest ${code[1]}, Section ${code[2]}`;
    const subject = code[3] ? SUBJECT[code[3].toUpperCase() as 'LR' | 'RC'] : null;
    if (details.startsWith(title)) details = details.slice(title.length).replace(/^\s*[—–:,.-]+\s*/, '');
    if (subject && !details.includes(subject)) details = details ? `${subject}. ${details}` : subject;
    Object.assign(look_, { kind: 'Section', action: 'Open section', icon: 'timer' });
  }
  return { ...look_, title, sentTitle, details, route: last[1] };
}
