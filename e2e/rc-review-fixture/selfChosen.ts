import { passage, session } from './data';
import type { TimedSectionController, TimedSectionState } from '../../src/lib/timedSectionController';

export const sitting = '30000000-0000-4000-8000-000000000001';
export const selfChosen = new URLSearchParams(location.search).get('fixture') === 'self-review';
// `&expire=<ms>` starts the clock that close to running out, to test expiry.
const expireParam = new URLSearchParams(location.search).get('expire');
const expiresAfterMs = expireParam === null ? null : Number(expireParam);
const openedAt = performance.now();
let number = 0;
export const sections = [5, 8, 8, 6].map((length, index) => ({
  ...passage, passageId: index + 1, setNumber: index + 1, title: `Synthetic passage ${index + 1}`,
  questions: Array.from({ length }, () => ({
    ...passage.questions[0], questionId: ++number, position: number, prompt: `Synthetic question ${number}`,
  })),
}));
const questions = sections.flatMap(p => p.questions.map(q => ({
  qid: String(q.questionId), qnum: q.position, stimulus: p.text, questionStem: q.prompt,
  answerChoices: Object.fromEntries(q.choices.map(c => [c.letter, c.text])), correctAnswer: 'A', qtype: 'RC', difficulty: 2,
})));
let state = {
  snapshot: { sitting: { id: sitting, owner_id: session.userId, pt: 120, section: 1, kind: 'rc',
    phase: 'running', source_kind: 'manual-canonical', budget_ms: 2100000 }, pending: null },
  passages: sections, questions, answers: Object.fromEntries(questions.map(q => [q.qid, {
    selected: null, flagged: false, timeMs: 0, switchCount: 0, eliminations: [],
  }])), currentIndex: 0,
} as unknown as TimedSectionState;

export const fixtureSession = () => ({ ...session, passageIds: sections.map(p => p.passageId),
  config: { ...session.config, timedSectionSittingId: sitting } });
export const timedAttempts = () => sections.flatMap(p => p.questions.map(q => {
  const a = state.answers[q.questionId];
  return { questionId: q.questionId, passageId: p.passageId, selected: a.selected, isCorrect: a.selected === 'A',
    isFirstAttempt: true, timeMs: a.timeMs, flagged: a.flagged, eliminations: a.eliminations };
}));
export const fixtureController = {
  load: async () => state, pending: () => null, rejection: () => null,
  clock: () => {
    const elapsedMs = expiresAfterMs === null ? 0 : Math.max(0, 2100000 - expiresAfterMs + performance.now() - openedAt);
    return { writer: state.snapshot.sitting.phase === 'complete' ? 'terminal' : 'active', remainingMs: Math.max(0, 2100000 - elapsedMs), elapsedMs };
  },
  checkpoint: async (_state: TimedSectionState, currentIndex: number, answers: TimedSectionState['answers']) => {
    state = { ...state, currentIndex, answers }; return state;
  },
  close: async () => {
    state = { ...state, snapshot: { ...state.snapshot, sitting: { ...state.snapshot.sitting, phase: 'complete' } } };
    return state;
  },
  reportHref: () => '/rc/results/fixture-session',
} as unknown as TimedSectionController;
