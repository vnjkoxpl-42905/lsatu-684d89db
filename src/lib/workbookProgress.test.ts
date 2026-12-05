import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

import { parseWorkbookMessage, workbookMilestone } from './workbookProgress';

const WB = 'keyword-extraction';

describe('parseWorkbookMessage', () => {
  it('reads a ready message for this workbook', () => {
    expect(parseWorkbookMessage({ type: 'lsatu:workbook-ready', workbook: WB }, WB)).toEqual({ kind: 'ready', workbook: WB });
  });

  it('reads a save message with its counts', () => {
    const data = { fields: { '2-means': 'An example of a premise.' }, checked: { 2: true } };
    expect(parseWorkbookMessage({ type: 'lsatu:workbook-save', workbook: WB, data, checked: 1, total: 14 }, WB))
      .toEqual({ kind: 'save', workbook: WB, data, checked: 1, total: 14 });
  });

  it('ignores another workbook, unknown types and malformed saves', () => {
    expect(parseWorkbookMessage({ type: 'lsatu:workbook-ready', workbook: 'other' }, WB)).toBeNull();
    expect(parseWorkbookMessage({ type: 'lsatu:interactive-guided-start', workbook: WB }, WB)).toBeNull();
    expect(parseWorkbookMessage({ type: 'lsatu:workbook-save', workbook: WB, data: [], checked: 0, total: 14 }, WB)).toBeNull();
    expect(parseWorkbookMessage({ type: 'lsatu:workbook-save', workbook: WB, data: {}, checked: 15, total: 14 }, WB)).toBeNull();
    expect(parseWorkbookMessage({ type: 'lsatu:workbook-save', workbook: WB, data: {}, checked: 1.5, total: 14 }, WB)).toBeNull();
    expect(parseWorkbookMessage(null, WB)).toBeNull();
    expect(parseWorkbookMessage('lsatu:workbook-ready', WB)).toBeNull();
  });
});

describe('workbookMilestone', () => {
  it('is started until every practice drill is checked', () => {
    expect(workbookMilestone(0, 14)).toBe('started');
    expect(workbookMilestone(13, 14)).toBe('started');
    expect(workbookMilestone(14, 14)).toBe('completed');
  });

  it('never completes a workbook with nothing to check', () => {
    expect(workbookMilestone(0, 0)).toBe('started');
  });
});
