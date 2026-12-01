import { describe, expect, it } from 'vitest';
import { SECTION_EVENT_LIMIT, recordSectionEvent, toSectionEventLog, type SectionEvent } from './sectionEvents';

describe('section event log', () => {
  it('records choices and navigation in order, keeping time monotonic', () => {
    const events: SectionEvent[] = [];
    recordSectionEvent(events, { k: 'visit', q: 'q1' }, 10.2);
    recordSectionEvent(events, { k: 'pick', q: 'q1', v: 'B' }, 114);
    recordSectionEvent(events, { k: 'flag', q: 'q1' }, 112);
    expect(events).toEqual([
      { t: 10, k: 'visit', q: 'q1' },
      { t: 114, k: 'pick', q: 'q1', v: 'B' },
      { t: 114, k: 'flag', q: 'q1' },
    ]);
    expect(toSectionEventLog(JSON.parse(JSON.stringify(events)))).toEqual(events);
  });

  it('reserves a terminal marker slot and stops without changing the captured prefix', () => {
    const events: SectionEvent[] = [];
    for (let index = 0; index < SECTION_EVENT_LIMIT + 10; index += 1) {
      recordSectionEvent(events, { k: 'visit', q: 'q1' }, index);
    }
    expect(events).toHaveLength(SECTION_EVENT_LIMIT);
    expect(events[SECTION_EVENT_LIMIT - 2]).toEqual({ t: SECTION_EVENT_LIMIT - 2, k: 'visit', q: 'q1' });
    expect(events.at(-1)).toEqual({ t: SECTION_EVENT_LIMIT - 1, k: 'truncated' });
    expect(toSectionEventLog(events)).toEqual(events);
  });

  it.each([
    null,
    [{ t: -1, k: 'visit', q: 'q1' }],
    [{ t: 0, k: 'pick', q: 'q1' }],
    [{ t: 0, k: 'flag', q: 'q1', v: 'A' }],
    [{ t: 0, k: 'truncated' }],
    [{ t: 1, k: 'visit', q: 'q1' }, { t: 0, k: 'visit', q: 'q2' }],
  ])('ignores missing or malformed restored logs (%j)', (value) => {
    expect(toSectionEventLog(value)).toBeUndefined();
  });
});
