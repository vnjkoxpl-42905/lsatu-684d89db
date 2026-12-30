import * as React from 'react';

/**
 * On a phone the question leaves the page while the student reads the passage.
 * This is what it needs to come back exactly as it was left.
 */
export interface RcPaneMemory {
  scroll?: { key: string; top: number };
  notes?: { key: string; open: Set<string> };
  /** The walkthrough stays as the student left it, from question to question. */
  walkthrough?: boolean;
}

export const RcPaneMemoryContext = React.createContext<React.MutableRefObject<RcPaneMemory> | null>(null);

/** The host's memory, or this pane's own where nothing takes the pane away. */
export function useRcPaneMemory(): React.MutableRefObject<RcPaneMemory> {
  const own = React.useRef<RcPaneMemory>({});
  return React.useContext(RcPaneMemoryContext) ?? own;
}
