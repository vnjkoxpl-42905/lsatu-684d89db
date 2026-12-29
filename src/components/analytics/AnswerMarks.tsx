import './answer-marks.css';

/** Past this many answers, single marks stop being countable and become one bar. */
const COUNTABLE = 16;

/** One mark for each answer: solid for right, open for missed. Two answers never look like twenty. */
export default function AnswerMarks({ correct, denominator }: { correct: number; denominator: number }) {
  if (denominator > COUNTABLE)
    return <i className="s-marks" data-bar aria-hidden="true"><b style={{ flex: correct }} /><b data-missed style={{ flex: denominator - correct }} /></i>;
  return (
    <i className="s-marks" aria-hidden="true">
      {Array.from({ length: denominator }, (_, i) => <b key={i} data-missed={i >= correct || undefined} />)}
    </i>
  );
}
