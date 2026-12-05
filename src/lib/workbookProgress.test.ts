import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));

import { loadWorkbook, parseWorkbookMessage, saveWorkbook } from './workbookProgress';

const workbook = 'keyword-extraction';
const requestId = '99429848-8c5c-456c-b899-2e76328a8dfe';
const data = { fields: { '2-means': 'An example of a premise.' }, checked: { 2: true } };
const save = { type: 'lsatu:workbook-save', workbook, data, revision: 4, requestId };
const saveMessage = { kind: 'save' as const, workbook, data, revision: 4, requestId };

beforeEach(() => { rpc.mockReset(); });

describe('parseWorkbookMessage', () => {
  it('reads a ready message for this workbook', () => {
    expect(parseWorkbookMessage({ type: 'lsatu:workbook-ready', workbook }, workbook)).toEqual({ kind: 'ready', workbook });
  });

  it('reads an identified save with the revision it edited', () => {
    expect(parseWorkbookMessage(save, workbook)).toEqual(saveMessage);
  });

  it.each([
    { ...save, workbook: 'other' },
    { ...save, data: [] },
    { ...save, requestId: 'invalid' },
    { ...save, revision: -1 },
    { ...save, revision: 1.5 },
    { ...save, revision: undefined },
    { type: 'lsatu:interactive-guided-start', workbook },
    null,
  ])('ignores malformed or unrelated messages', raw => {
    expect(parseWorkbookMessage(raw, workbook)).toBeNull();
  });
});

describe('loadWorkbook', () => {
  it('distinguishes restored data and a confirmed empty account', async () => {
    rpc.mockResolvedValueOnce({ data: { data, revision: 4, last_request_id: requestId } })
      .mockResolvedValueOnce({ data: { data: null, revision: 0 } });
    await expect(loadWorkbook('assignment')).resolves.toEqual({ status: 'ready', data, revision: 4, lastRequestId: requestId });
    await expect(loadWorkbook('assignment')).resolves.toEqual({ status: 'ready', data: null, revision: 0 });
    expect(rpc).toHaveBeenCalledWith('load_keyword_workbook_progress', { p_assignment_id: 'assignment' });
  });

  it('keeps read failure, thrown transport errors, and malformed state distinct from empty', async () => {
    rpc.mockResolvedValueOnce({ error: new Error('read failed') })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ data: { data: null, revision: 8 } })
      .mockResolvedValueOnce({ data: { data, revision: 0 } });
    for (let i = 0; i < 4; i += 1) {
      await expect(loadWorkbook('assignment')).resolves.toEqual({ status: 'unavailable' });
    }
  });
});

describe('saveWorkbook', () => {
  it('uses an assignment, snapshot revision, and request ID instead of client counters', async () => {
    rpc.mockResolvedValueOnce({ data: { status: 'saved', revision: 5, completed: true } });
    await expect(saveWorkbook('assignment', saveMessage)).resolves.toEqual({ status: 'saved', revision: 5, completed: true });
    expect(rpc).toHaveBeenCalledWith('save_keyword_workbook_progress', {
      p_assignment_id: 'assignment', p_revision: 4, p_request_id: requestId, p_data: data,
    });
  });

  it('distinguishes conflicts, errors, and unconfirmed revisions', async () => {
    rpc.mockResolvedValueOnce({ data: { status: 'conflict', revision: 6 } })
      .mockResolvedValueOnce({ error: new Error('save failed') })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ data: { status: 'saved', revision: 6, completed: false } });
    await expect(saveWorkbook('assignment', saveMessage)).resolves.toEqual({ status: 'conflict', revision: 6 });
    for (let i = 0; i < 3; i += 1) {
      await expect(saveWorkbook('assignment', saveMessage)).resolves.toEqual({ status: 'unavailable' });
    }
  });
});
