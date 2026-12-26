import * as React from "react";
import { loadFinderAddressIndex } from "./finderAddressSource";

export interface FinderAddressRcPassage {
  id: number;
  /** The passage's position in its section — RC's Position, not a Set. */
  position: number;
  title: string | null;
  questions: Array<{
    /** Internal question id used to deep-link the RC player. */
    id: number;
    /** Official question number across the full section. */
    number: number;
  }>;
}

export interface FinderAddressSection {
  section: number;
  /** LR question numbers, ascending. Empty on an RC section. */
  lr: number[];
  /** RC passages, by position. Empty on an LR section. */
  rc: FinderAddressRcPassage[];
}

export interface FinderAddressTest {
  pt: number;
  sections: FinderAddressSection[];
}

export interface FinderAddressIndex {
  tests: FinderAddressTest[];
}

export function useFinderAddressIndex(enabled = true) {
  const [tests, setTests] = React.useState<FinderAddressTest[]>([]);
  const [loading, setLoading] = React.useState(enabled);
  const [failed, setFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    loadFinderAddressIndex()
      .then((index) => {
        if (cancelled) return;
        setTests(index.tests ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setFailed(true);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, attempt]);

  return { tests, loading, failed, retry: () => setAttempt((value) => value + 1) };
}
