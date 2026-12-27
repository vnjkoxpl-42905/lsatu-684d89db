import * as React from 'react';
import { useOnQuestionScreen } from '@/components/drill/question/questionSurface';
import { RcExamPane, rcScreenTypeStyles, rcTypeStyles } from '@/features/rc/components/RcExamPane';
import { RcPassagePane } from '@/features/rc/components/RcPassagePane';
import { RcQuestionPane } from '@/features/rc/components/RcQuestionPane';
import { addRcTimedMark } from './rcTimedReaderStorage';
import type { RcSessionItem } from '@/features/rc/lib/rcSession';
import type { RcHighlight, RcHighlightColor, RcHighlightMode } from '@/features/rc/lib/rcTypes';
import type { HighlightMode } from '@/lib/highlightUtils';
import type { TimedChildAnswer } from '@/lib/timedChildController';
import type { TimedLetter } from '@/lib/timedWorkClient';
import '@/features/rc/rc.css';
import '@/features/rc/player.css';

/**
 * The Reading Comprehension reader used inside protected, timed sittings:
 * the split passage/question view with marks, find and passage-only mode.
 * Full PrepTests and standalone timed sections share it so the two cannot
 * drift. It never reveals answers or explanations: `revealed` is fixed false.
 * Marks are the student's own and live outside the account's answer record.
 */
export interface RcTimedReaderProps {
  item: RcSessionItem;
  reviewReason?: string;
  answer: TimedChildAnswer;
  /** True while the section is saving, paused, expired or otherwise not accepting input. */
  blocked: boolean;
  annotationsDisabled?: boolean;
  fontScale: number;
  extraLeading?: number;
  schemeClassName?: string;
  paragraphFocus?: boolean;
  find: string;
  /** Which match is showing, and the number found. The top bar holds both (`useRcFind`). */
  findIndex?: number;
  onFindCount?: (count: number) => void;
  /** Changes when a match should be on screen; on a phone it turns to the passage. */
  findFocusKey?: string;
  /** Which passage this is and which questions it carries. */
  heading?: string;
  marker: HighlightMode;
  color: RcHighlightColor;
  onColorChange: (color: RcHighlightColor) => void;
  passageOnly: boolean;
  /** Marks for this item's passage. */
  marks: RcHighlight[];
  onMarksChange: (next: RcHighlight[]) => void;
  scrollTop: number;
  onScrollTop: (top: number) => void;
  onSelect: (letter: TimedLetter) => void;
  onToggleElimination: (letter: TimedLetter) => void;
  onToggleFlag: () => void;
}

export function RcTimedReader({
  item, answer, reviewReason, blocked, annotationsDisabled = false, fontScale, extraLeading = 0, schemeClassName = '', paragraphFocus = false, find, findIndex = 0, onFindCount = () => undefined, findFocusKey, heading, marker, color, onColorChange, passageOnly, marks, onMarksChange,
  scrollTop, onScrollTop, onSelect, onToggleElimination, onToggleFlag,
}: RcTimedReaderProps) {
  const onScreen = useOnQuestionScreen();
  const type = onScreen ? rcScreenTypeStyles(fontScale, extraLeading) : rcTypeStyles(fontScale, extraLeading);
  const marksBlocked = blocked || annotationsDisabled;
  const addMark = (target: RcHighlight['target'], start: number, end: number, c: RcHighlightColor, annotation: 'highlight' | 'underline') =>
    !marksBlocked && onMarksChange(addRcTimedMark(marks, { target, start, end, color: c, kind: annotation }));
  const passage = <RcPassagePane annotationsDisabled={marksBlocked} paragraphFocus={paragraphFocus} passage={item.passage} highlights={marks} color={color} onColorChange={onColorChange} highlightMode={marker as RcHighlightMode}
      findQuery={find} findIndex={findIndex} onFindCount={onFindCount} heading={heading} scrollTop={scrollTop} onScroll={onScrollTop} textStyle={type.passage} passageOnly={passageOnly}
      onAddHighlight={(start, end, c, annotation) => addMark('passage', start, end, c, annotation)}
      onRemoveHighlight={offset => !marksBlocked && onMarksChange(marks.filter(value => value.target !== 'passage' || offset < value.start || offset >= value.end))}
      onRemoveRange={(start, end) => !marksBlocked && onMarksChange(marks.filter(value => value.target !== 'passage' || value.end <= start || value.start >= end))} />;
  const question = <RcQuestionPane annotationsDisabled={marksBlocked} item={item} reviewReason={reviewReason} selected={answer.selected} eliminations={answer.eliminations} flagged={answer.flagged} revealed={false}
      reattemptMode={false} reattemptPick={null} interactionDisabled={blocked} onSelect={onSelect} onToggleElimination={onToggleElimination}
      onToggleFlag={onToggleFlag} onSkipToAnswer={() => undefined} type={type} highlights={marks} color={color} onColorChange={onColorChange}
      highlightMode={marker as RcHighlightMode} onAddHighlight={addMark}
      onRemoveHighlight={(target, offset) => !marksBlocked && onMarksChange(marks.filter(value => value.target !== target || offset < value.start || offset >= value.end))}
      onRemoveRange={(target, start, end) => !marksBlocked && onMarksChange(marks.filter(value => value.target !== target || value.end <= start || value.start >= end))} />;
  return <div className="rc-timed-reader flex min-h-0 flex-1 flex-col">
    <RcExamPane responsive schemeClassName={schemeClassName} passageOnly={passageOnly} passageFocusKey={findFocusKey} passage={passage} question={question}
      step={onScreen ? { passageId: item.passage.passageId, questionId: item.question.questionId } : undefined} />
  </div>;
}
