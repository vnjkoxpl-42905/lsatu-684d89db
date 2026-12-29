import '@/components/student693/material.css';
import './strengths.css';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import AnswerMarks from '@/components/analytics/AnswerMarks';
import type { PrototypeModel } from '@/components/analytics/prototype/model';
import type { ProgressArea } from '@/lib/firstAnswerProgress';
import {
  MIN_TYPE_ANSWERS,
  PRACTICE_COUNT,
  STRENGTH_AT,
  WEAKNESS_BELOW,
  practiceTypePath,
  summarizeModel,
  type TypeResult,
} from '@/lib/strengthsWeaknesses';

function Tray({ title, range, rows, empty, selected, onSelect }: {
  title: string;
  range: string;
  rows: TypeResult[];
  empty: string;
  selected: string | null;
  onSelect: (topic: string) => void;
}) {
  return (
    <section className="sw-tray" aria-label={title}>
      <header><h3>{title}</h3><p>{range}</p></header>
      {rows.length ? (
        <ul>
          {rows.map((row) => (
            <li key={row.topic}>
              <button
                type="button"
                aria-pressed={row.topic === selected}
                aria-label={`${row.topic}, ${row.percent}% right, ${row.correct} of ${row.denominator} first answers`}
                onClick={() => onSelect(row.topic)}
              >
                <strong>{row.topic}</strong>
                <em>{row.percent}<small>%</small></em>
                <AnswerMarks {...row} />
                <span>{row.correct} of {row.denominator}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="sw-empty">{empty}</p>}
    </section>
  );
}

/**
 * Strengths and weaknesses: every LR question type, sitting where the student's own first answers put it, and the
 * questions behind whichever one is picked. RC has no saved question types, so it shows as one group.
 */
export default function StrengthsWeaknessesPage({ model, area, selected, onSelect, onShowEvidence, canPractise, evidence }: {
  model: PrototypeModel;
  area: ProgressArea;
  selected: string | null;
  onSelect: (topic: string) => void;
  onShowEvidence: () => void;
  canPractise: boolean;
  evidence: ReactNode;
}) {
  if (area === 'RC') {
    const { correct, denominator } = model.progress.RC;
    const incomplete = model.areaPartial.RC || model.areaUnavailable.RC;
    return (
      <div className="sw s-material">
        {!incomplete && denominator > 0 && (
          <section className="sw-lead s-slab" aria-label="Reading Comprehension">
            <div>
              <span>Reading Comprehension</span>
              <h2>{denominator - correct} missed of {denominator}</h2>
              <p>RC answers are kept as one group. Only LR is sorted by question type.</p>
            </div>
            <div className="sw-actions"><button type="button" data-main onClick={onShowEvidence}>See these questions</button></div>
          </section>
        )}
        {evidence}
      </div>
    );
  }

  const { strengths, weaknesses, steady, building, recommended, withheld, totalAnswers } = summarizeModel(model);
  if (withheld)
    return (
      <div className="sw s-material">
        <p className="sw-note" role="status">Some of your saved LR answers could not be checked, so nothing is sorted right now. Try again in a moment.</p>
        {evidence}
      </div>
    );

  const lead = recommended ?? steady[steady.length - 1] ?? null;
  const unnamed = model.topics.find((row) => row.topic === 'Unclassified');
  const waiting = [...building, ...(unnamed ? [unnamed] : [])];
  const tray = { selected, onSelect };

  return (
    <div className="sw s-material">
      {lead ? (
        <section className="sw-lead s-slab" aria-label="Work on this next">
          <div>
            <span>{recommended ? 'Work on this next' : 'Your lowest type right now'}</span>
            <h2>{lead.topic}</h2>
            <p>{lead.correct} of {lead.denominator} first answers right</p>
            <AnswerMarks {...lead} />
          </div>
          <div className="sw-actions">
            {canPractise && (
              <Link data-main to={practiceTypePath(lead.topic, '/review/strengths')}>
                Practise {PRACTICE_COUNT} questions<ArrowUpRight size={17} aria-hidden="true" />
              </Link>
            )}
            <button type="button" onClick={() => onSelect(lead.topic)}>See the ones you missed</button>
          </div>
        </section>
      ) : !strengths.length && (
        <section className="sw-lead s-slab" aria-label="Nothing sorted yet">
          <div>
            <span>Nothing sorted yet</span>
            <h2>Answer a few more questions</h2>
            <p>
              {totalAnswers === 0
                ? 'Finish a drill and each question type you meet will land in one of these trays.'
                : `You have ${totalAnswers} first ${totalAnswers === 1 ? 'answer' : 'answers'} so far. A question type is sorted once it has ${MIN_TYPE_ANSWERS}.`}
            </p>
          </div>
          {canPractise && <div className="sw-actions"><Link data-main to="/practice/drills">Create a drill<ArrowUpRight size={17} aria-hidden="true" /></Link></div>}
        </section>
      )}

      <div className="sw-trays">
        <Tray {...tray} title="Work on these" range={`Under ${WEAKNESS_BELOW}% right`} rows={weaknesses} empty={`No type is under ${WEAKNESS_BELOW}%.`} />
        <Tray {...tray} title="In between" range={`${WEAKNESS_BELOW}% to ${STRENGTH_AT - 1}%`} rows={[...steady].reverse()} empty="No type is in this range." />
        <Tray {...tray} title="Strengths" range={`${STRENGTH_AT}% and up`} rows={strengths} empty={`No type is at ${STRENGTH_AT}% yet.`} />
      </div>

      {waiting.length > 0 && (
        <section className="sw-waiting" aria-label="Not sorted yet">
          <header><h3>Not sorted yet</h3><p>A type is sorted once it has {MIN_TYPE_ANSWERS} first answers.</p></header>
          <ul>
            {waiting.map((row) => (
              <li key={row.topic}>
                <button type="button" aria-pressed={row.topic === selected} onClick={() => onSelect(row.topic)}>
                  {row.topic === 'Unclassified' ? 'No type saved' : row.topic}<span>{row.correct} of {row.denominator} right</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {evidence}
    </div>
  );
}
