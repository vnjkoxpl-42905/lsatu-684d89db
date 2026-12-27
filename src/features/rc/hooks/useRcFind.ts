import * as React from 'react';

/**
 * Find in the passage: the reading pane counts and paints the matches, the top
 * bar steps through them. This is the one place that knows which match is
 * showing, so the two always agree.
 */
export function useRcFind(query: string, passageId: number | undefined) {
  const [count, setCount] = React.useState(0);
  const [index, setIndex] = React.useState(0);
  React.useEffect(() => { setIndex(0); }, [query, passageId]);
  const searching = query.trim().length >= 2;
  return {
    /** For the reading pane. */
    findIndex: index,
    onFindCount: setCount,
    /** Changes whenever a match should be on screen, so a phone can turn to the passage. */
    focusKey: searching ? `${query}:${index}` : '',
    /** For the top bar. Undefined until there is something to look for. */
    matches: searching
      ? { count, index: Math.min(index, Math.max(0, count - 1)), onStep: (by: 1 | -1) => setIndex((current) => (current + by + count) % count) }
      : undefined,
  };
}
