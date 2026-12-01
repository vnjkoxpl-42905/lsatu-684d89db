import { SECTION_EVENT_LIMIT, type SectionEventAction } from './sectionEvents';

export type ReplayQuestion = { qid: string; qnum: number };
type ReplayAction = SectionEventAction & { t: number };

export interface SectionReplay {
  questions: ReplayQuestion[];
  actions: ReplayAction[];
  questionChanges: number[];
  endMs: number;
  truncated: boolean;
}

interface QuestionState {
  pick: string | null;
  crossed: Set<string>;
  flagged: boolean;
  timeMs: number;
}

const newQuestionState = (): QuestionState => ({
  pick: null, crossed: new Set(), flagged: false, timeMs: 0,
});

function readAction(row: Record<string, unknown>, t: number, q: string): ReplayAction | null {
  switch (row.k) {
    case 'visit':
    case 'flag':
    case 'unflag':
      return { t, k: row.k, q };
    case 'pick':
    case 'cross':
    case 'uncross':
      return typeof row.v === 'string' && /^[A-E]$/.test(row.v) ? { t, k: row.k, q, v: row.v } : null;
    default:
      return null;
  }
}

export function buildSectionReplay(
  raw: unknown,
  questions: ReplayQuestion[],
): SectionReplay | null {
  if (!Array.isArray(raw)) return null;
  const known = new Set(questions.map(({ qid }) => qid));
  const actions: ReplayAction[] = [];
  const questionChanges: number[] = [];
  let visited: string | null = null;
  let endMs = 0;
  let truncated = raw.length > SECTION_EVENT_LIMIT;

  for (const entry of raw.slice(0, SECTION_EVENT_LIMIT)) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const row: Record<string, unknown> = entry;
    const { t, q } = row;
    if (typeof t !== 'number' || !Number.isSafeInteger(t) || t < endMs) continue;
    if (row.k === 'truncated') {
      endMs = t;
      truncated = true;
      break;
    }
    if (typeof q !== 'string' || !known.has(q)) continue;
    const action = readAction(row, t, q);
    if (!action) continue;
    if (action.k === 'visit' && action.q !== visited) {
      if (questionChanges[questionChanges.length - 1] !== t) questionChanges.push(t);
      visited = action.q;
    }
    actions.push(action);
    endMs = t;
  }

  if (!actions.length) return null;
  // Event times run on the section clock. Saved totals count active time only, so the two are never compared.
  return { questions, actions, questionChanges, endMs, truncated };
}

export function sectionReplayAt(replay: SectionReplay, atMs: number) {
  const time = Math.min(replay.endMs, Math.max(0, Number.isNaN(atMs) ? 0 : atMs));
  const questions = new Map(replay.questions.map(({ qid }) => [qid, newQuestionState()]));
  let currentQid: string | null = null;
  let enteredAt = 0;
  for (const action of replay.actions) {
    if (action.t > time) break;
    const state = questions.get(action.q)!;
    switch (action.k) {
      case 'visit':
        if (currentQid !== null) questions.get(currentQid)!.timeMs += action.t - enteredAt;
        currentQid = action.q;
        enteredAt = action.t;
        break;
      case 'pick':
        state.pick = action.v;
        break;
      case 'cross':
        state.crossed.add(action.v);
        break;
      case 'uncross':
        state.crossed.delete(action.v);
        break;
      case 'flag':
        state.flagged = true;
        break;
      case 'unflag':
        state.flagged = false;
        break;
    }
  }
  if (currentQid !== null) questions.get(currentQid)!.timeMs += time - enteredAt;
  return { currentQid, questions };
}
