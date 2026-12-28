import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { rcReviewRecommendations } from '../lib/rcReviewRecommendations';
import type { RcSessionItem } from '../lib/rcSession';
import type { RcAttempt } from '../lib/rcTypes';

type RcReviewSuggestionsProps = { actorId: string; sessionId: string; items: RcSessionItem[]; firstAttempts: ReadonlyMap<number, RcAttempt> };

export function RcReviewSuggestions(props: RcReviewSuggestionsProps) {
  return <ActorRcReviewSuggestions key={`${props.actorId}:${props.sessionId}`} {...props} />;
}

function ActorRcReviewSuggestions({ sessionId, items, firstAttempts }: RcReviewSuggestionsProps) {
  const navigate = useNavigate();
  const [flagged, setFlagged] = React.useState(true); const [unanswered, setUnanswered] = React.useState(true);
  const [timeThreshold, setTimeThreshold] = React.useState('');
  const suggestions = rcReviewRecommendations(items, firstAttempts, { flagged, unanswered, timeThresholdMs: timeThreshold ? Number(timeThreshold) * 1000 : null });
  return <details className="review-card px-5 py-2 text-foreground">
    <summary className="min-h-11 cursor-pointer py-2 font-semibold">Review suggestions</summary>
    <p className="text-sm">Choose your own reasons to review. These use your flags, your blanks and the time you took. They never show what you got right or wrong.</p>
    <div className="my-3 flex flex-wrap gap-3">
      <label><input type="checkbox" checked={flagged} onChange={event => setFlagged(event.target.checked)} /> Flagged</label>
      <label><input type="checkbox" checked={unanswered} onChange={event => setUnanswered(event.target.checked)} /> Unanswered</label>
      <label>Recorded question time <select aria-label="Recorded question time threshold" className="rounded border bg-background" value={timeThreshold} onChange={event => setTimeThreshold(event.target.value)}>
        <option value="">Do not use time</option><option value="60">Over 60 seconds</option><option value="90">Over 90 seconds</option><option value="120">Over 120 seconds</option>
      </select></label>
    </div>
    {suggestions.length ? <ul className="mt-3 space-y-2">{suggestions.map(suggestion => <li key={suggestion.questionId}>
      <button type="button" className="min-h-11 underline" onClick={() => navigate(`/rc/drill?sessionId=${encodeURIComponent(sessionId)}&review=1&q=${suggestion.questionId}`)}>{suggestion.source}</button>
      <span className="ml-2 text-sm">{suggestion.reasons.join(' · ')}</span>
    </li>)}</ul> : <p className="mt-3 text-sm">No questions match these review reasons. You can still review every question.</p>}
  </details>;
}
