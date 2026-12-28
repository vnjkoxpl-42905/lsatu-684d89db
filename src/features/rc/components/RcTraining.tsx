import { readRcEvidenceNote } from '../lib/rcLearning';
import type { RcTrainingState } from '../hooks/useRcTraining';

/** Takes a line on the page only when there is something the student has to act on. */
export function RcLearningStatus({ training }: { training: RcTrainingState }) {
  if (!training.enabled) return null;
  if (training.pending) return <div role="alert" className="q-notice">
    <p>{training.saving ? 'Saving your note…' : training.error ?? 'A note you wrote earlier is not saved yet. Save it before you leave.'}</p>
    <button type="button" className="q-pill" disabled={training.saving} onClick={() => void training.retry()}>Save note</button>
  </div>;
  if (!training.error) return null;
  return <div role="alert" className="q-notice"><p>{training.error}</p><button type="button" className="q-pill" onClick={training.reload}>Try again</button></div>;
}

/** What the student wrote about this question while working, shown with the answers and never before them. */
export function RcSavedNotes({ training }: { training: RcTrainingState }) {
  const evidence = readRcEvidenceNote(training.latest('evidence-note')?.value);
  const confidence = training.latest('confidence')?.value;
  const rows = [
    ['Your prediction', training.latest('prediction')?.value],
    ['Your evidence', evidence && `“${evidence.quote}” ${evidence.note}`],
    ['Your confidence', confidence && `${String(confidence)[0].toUpperCase()}${String(confidence).slice(1)}`],
    ['Your reflection', training.latest('reflection')?.value],
  ].filter((row): row is [string, string] => !!row[1]);
  if (!rows.length) return null;
  return <dl className="q-saved-notes" aria-label="Your notes on this question">
    {rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{String(value)}</dd></div>)}
  </dl>;
}
