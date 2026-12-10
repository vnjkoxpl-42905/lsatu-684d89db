import * as React from 'react';
import ReviewViewer from '@/components/review/ReviewViewer';
import { reviewQueue } from '@/components/review/reviewQueue';
import { lrQuestions, type SittingPart } from '@/lib/sittingReview';
import type { SectionHistoryRow } from '@/lib/sectionHistory';

const noop = () => {};

/** A saved section's questions, full screen: the same viewer a finished PrepTest opens. */
export function SectionReviewViewer({ row, startQid, missedOnly = false, backLabel = 'Section report', onClose }: {
  row: SectionHistoryRow;
  startQid?: string | null;
  /** Step through the misses and nothing else. */
  missedOnly?: boolean;
  backLabel?: string;
  /** Puts the reader back where they were, focus included. */
  onClose: () => void;
}) {
  const part = React.useMemo<SittingPart>(() => ({
    id: row.id, kind: 'lr', section: row.section, status: 'released', questions: lrQuestions(row), row,
  }), [row]);
  const items = React.useMemo(() => reviewQueue([part], missedOnly), [part, missedOnly]);
  const [qid, setQid] = React.useState(startQid ?? null);
  const current = items.find((item) => item.q.key === qid) ?? items[0];
  if (!current) return null;
  return (
    <ReviewViewer items={items} current={current} title={`PT${row.pt}.S${row.section}`} self backLabel={backLabel}
      onlyMissed={missedOnly} showPracticeLinks={false} onStep={(item) => setQid(item.q.key)} onClose={onClose} returnFocus={noop} />
  );
}
