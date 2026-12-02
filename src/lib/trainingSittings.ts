/**
 * Training Sittings (section flow round 2, PR 6).
 *
 * A Training Sitting is an LR section sat with one or both reveal aids on.
 * Inside the runner it is an ordinary full section: `session.mode` stays
 * 'full-section', so every full-section behaviour is unchanged. Only the saved
 * value differs. The history row and its attempts are written with
 * mode 'training', and every reader that measures the student leaves those
 * rows out. Freshness keeps them, because a question sat in training has been
 * seen.
 */
export const TRAINING_MODE = 'training';

export type TrainingOptions = {
  /** The choices stay hidden until the student asks for them. */
  anticipation: boolean;
  /** The stimulus is revealed one sentence at a time. */
  lineByLine: boolean;
};

export const NO_TRAINING: TrainingOptions = { anticipation: false, lineByLine: false };

export const isTrainingMode = (mode: string | null | undefined): boolean => mode === TRAINING_MODE;

/** A sitting is a Training Sitting when at least one aid is on. */
export function isTrainingSitting(options: Partial<TrainingOptions> | null | undefined): options is TrainingOptions {
  return !!options && (options.anticipation === true || options.lineByLine === true);
}

/** Only the two known flags survive, so a stored row cannot carry anything else. */
export function toTrainingOptions(value: unknown): TrainingOptions | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const v = value as Record<string, unknown>;
  const options = { anticipation: v.anticipation === true, lineByLine: v.lineByLine === true };
  return isTrainingSitting(options) ? options : undefined;
}

/** The `training=` value in a link: `predict`, `lines`, or both. Empty when off. */
export function trainingLinkValue(training: Partial<TrainingOptions> | null | undefined): string {
  if (!training) return '';
  return [training.anticipation ? 'predict' : '', training.lineByLine ? 'lines' : ''].filter(Boolean).join(',');
}

/**
 * PostgREST filter for `section_history`, where `mode` is nullable. A plain
 * `neq` would also drop rows with no mode, so nulls are kept explicitly.
 */
export const NOT_TRAINING_SECTION_FILTER = 'mode.is.null,mode.neq.training';

const ABBREVIATIONS = new Set([
  'mr', 'mrs', 'ms', 'dr', 'st', 'jr', 'sr', 'vs', 'etc', 'e.g', 'i.e', 'u.s', 'no', 'inc', 'co', 'corp', 'ltd', 'prof', 'gen', 'gov', 'sen', 'rep', 'mt', 'ft', 'approx',
]);

/**
 * End offsets of each sentence in `text`, the last always `text.length`.
 * A sentence ends at `.`, `?` or `!` (plus any closing quote or bracket)
 * followed by whitespace. Common abbreviations and single initials do not end
 * a sentence, so "Dr. Ruiz" and "J. Smith" stay whole.
 */
export function sentenceEnds(text: string): number[] {
  const ends: number[] = [];
  const pattern = /[.?!]+["'”’)\]]*(?=\s+\S)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    const punctuation = match[0];
    if (punctuation.startsWith('.')) {
      const before = text.slice(0, match.index);
      const word = /([A-Za-z.]+)$/.exec(before)?.[1] ?? '';
      if (/^[A-Z]$/.test(word) || ABBREVIATIONS.has(word.toLowerCase())) continue;
    }
    ends.push(match.index + punctuation.length);
  }
  if (ends.at(-1) !== text.length) ends.push(text.length);
  return ends.filter((end, i) => end > 0 && end !== ends[i - 1]);
}

/**
 * Start over on a Training Sitting goes back to the LR section setup screen
 * with the same section chosen, so the student picks the aids again. The saved
 * row does not record which aids were on (decided by Joshua, 2026-12-01).
 */
export function trainingRetakeSetupPath(pt: number, section: number): string {
  return `/practice/exams?view=section&retakePt=${pt}&retakeSection=${section}`;
}

/** Reads the section that trainingRetakeSetupPath preselects, if any. */
export function readTrainingRetake(params: URLSearchParams): { pt: number; section: number } | null {
  if (params.get('view') !== 'section') return null;
  const pt = Number(params.get('retakePt'));
  const section = Number(params.get('retakeSection'));
  return Number.isSafeInteger(pt) && pt > 0 && Number.isSafeInteger(section) && section > 0 ? { pt, section } : null;
}
