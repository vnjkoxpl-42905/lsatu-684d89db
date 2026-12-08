import type { TimedLetter } from '@/lib/timedWorkClient';
import type { RcSessionItem } from './rcSession';
import type { RcHighlight } from './rcTypes';

/**
 * What a student leaves behind in a self-chosen blind review besides answers:
 * flags, crossed-out choices, highlights and the question they were on. It is
 * saved with each draft so leaving and coming back restores it.
 *
 * Stored JSON shape (`self_chosen_rc_reviews_v1.workspace`):
 *   { position, questions: { [questionId]: { flagged?, eliminations? } }, marks: { [passageId]: RcHighlight[] } }
 * Only questions with a flag or a cross-out are listed. Once a draft has a
 * `questions` object it is the whole truth: an absent question has neither.
 */
export interface RcReviewWorkspace {
  position: number | null;
  aids: Map<number, { flagged: boolean; eliminations: TimedLetter[] }>;
  marks: Record<number, RcHighlight[]>;
}

interface AidSource { selected: TimedLetter | null; flagged: boolean; eliminations: TimedLetter[] }

const LETTERS: readonly TimedLetter[] = ['A', 'B', 'C', 'D', 'E'];
const COLORS = new Set(['yellow', 'pink', 'orange']);
const KINDS = new Set(['highlight', 'underline']);
/** Highlights per passage worth keeping; far above real use, low enough to bound the row. */
const MAX_MARKS = 300;
const MAX_OFFSET = 200_000;

const isLetter = (value: unknown): value is TimedLetter => typeof value === 'string' && (LETTERS as readonly string[]).includes(value);
const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

/** Crossed-out letters in A to E order, without duplicates or the chosen answer. */
function cleanEliminations(value: unknown, selected: TimedLetter | null): TimedLetter[] {
  const given = new Set(Array.isArray(value) ? value.filter(isLetter) : []);
  return LETTERS.filter(letter => given.has(letter) && letter !== selected);
}

export function buildReviewWorkspace(
  items: RcSessionItem[], answers: Record<number, AidSource>, marks: Record<number, RcHighlight[]>, position: number,
) {
  const questions: Record<string, { flagged?: true; eliminations?: TimedLetter[] }> = {};
  for (const { question } of items) {
    const answer = answers[question.questionId];
    if (!answer) continue;
    const eliminations = cleanEliminations(answer.eliminations, answer.selected);
    if (!answer.flagged && eliminations.length === 0) continue;
    questions[question.questionId] = { ...(answer.flagged ? { flagged: true as const } : {}), ...(eliminations.length ? { eliminations } : {}) };
  }
  const passages = new Set(items.map(item => item.passage.passageId));
  const savedMarks: Record<string, RcHighlight[]> = {};
  for (const [passageId, list] of Object.entries(marks)) {
    if (passages.has(Number(passageId)) && list.length) savedMarks[passageId] = list.slice(0, MAX_MARKS);
  }
  return { position, questions, marks: savedMarks };
}

/** Read a saved workspace against this section, dropping anything that does not belong to it. */
export function readReviewWorkspace(value: unknown, items: RcSessionItem[]): RcReviewWorkspace | null {
  const saved = record(value);
  const questions = record(saved?.questions);
  if (!saved || !questions) return null;
  const questionPassage = new Map(items.map(item => [item.question.questionId, item.passage.passageId] as const));

  const aids = new Map<number, { flagged: boolean; eliminations: TimedLetter[] }>();
  for (const [key, raw] of Object.entries(questions)) {
    const questionId = Number(key);
    const aid = record(raw);
    if (!questionPassage.has(questionId) || !aid) continue;
    aids.set(questionId, { flagged: aid.flagged === true, eliminations: cleanEliminations(aid.eliminations, null) });
  }

  const marks: Record<number, RcHighlight[]> = {};
  for (const [key, raw] of Object.entries(record(saved.marks) ?? {})) {
    const passageId = Number(key);
    if (!Array.isArray(raw) || ![...questionPassage.values()].includes(passageId)) continue;
    const kept = raw.slice(0, MAX_MARKS).filter((mark): mark is RcHighlight => {
      const m = record(mark);
      if (!m || !Number.isInteger(m.start) || !Number.isInteger(m.end)) return false;
      if ((m.start as number) < 0 || (m.end as number) <= (m.start as number) || (m.end as number) > MAX_OFFSET) return false;
      if (!COLORS.has(m.color as string) || (m.kind !== undefined && !KINDS.has(m.kind as string))) return false;
      if (m.target === 'passage') return true;
      const target = typeof m.target === 'string' ? /^q(\d+):(stem|[A-E])$/.exec(m.target) : null;
      return !!target && questionPassage.get(Number(target[1])) === passageId;
    });
    if (kept.length) marks[passageId] = kept;
  }

  const position = Number.isInteger(saved.position) && (saved.position as number) >= 0 && (saved.position as number) < items.length
    ? saved.position as number : null;
  return { position, aids, marks };
}
