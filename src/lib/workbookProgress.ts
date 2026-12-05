/**
 * Saved work for interactive HTML workbooks (Keyword Extraction, 2026-12-05).
 *
 * The workbook runs inside InteractiveGuidedDrillFrame and keeps its whole state as one record.
 * It asks for that record when it loads (`lsatu:workbook-ready`), and sends the record up after
 * each change (`lsatu:workbook-save`). A server-issued revision identifies the exact account
 * snapshot the student edited. A request ID allows an interrupted save to be retried safely.
 *
 * `workbook_progress` is not in the generated Supabase types yet, so the client is cast at the
 * call site, as for other tables ahead of a types regeneration.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

export type WorkbookData = Record<string, unknown>;

type WorkbookSaveMessage = {
  kind: 'save';
  workbook: string;
  data: WorkbookData;
  revision: number;
  requestId: string;
};

export type WorkbookMessage =
  | { kind: 'ready'; workbook: string }
  | WorkbookSaveMessage;

export type WorkbookRestore =
  | { status: 'ready'; data: WorkbookData | null; revision: number; lastRequestId?: string }
  | { status: 'unavailable' };

export type WorkbookSaveResult =
  | { status: 'saved'; revision: number; completed: boolean }
  | { status: 'conflict'; revision: number }
  | { status: 'unavailable' };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readRevision = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;

const requestIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** Reads a message from the workbook frame, for the workbook this frame hosts. Anything else is null. */
export function parseWorkbookMessage(raw: unknown, workbook: string): WorkbookMessage | null {
  if (!isRecord(raw) || raw.workbook !== workbook) return null;
  if (raw.type === 'lsatu:workbook-ready') return { kind: 'ready', workbook };
  if (raw.type !== 'lsatu:workbook-save' || !isRecord(raw.data)) return null;
  const revision = readRevision(raw.revision);
  if (revision === null || typeof raw.requestId !== 'string' || !requestIdPattern.test(raw.requestId)) return null;
  return { kind: 'save', workbook, data: raw.data, revision, requestId: raw.requestId };
}

const client = () => supabase as unknown as SupabaseClient;

/** A confirmed empty account has revision zero. A failed read has no usable revision. */
export async function loadWorkbook(assignmentId: string): Promise<WorkbookRestore> {
  try {
    const { data, error } = await client().rpc('load_keyword_workbook_progress', {
      p_assignment_id: assignmentId,
    });
    if (!error && isRecord(data)) {
      const revision = readRevision(data.revision);
      if (revision === 0 && data.data === null) return { status: 'ready', revision, data: null };
      if (revision && isRecord(data.data)) {
        const lastRequestId = data.last_request_id;
        return typeof lastRequestId === 'string' && requestIdPattern.test(lastRequestId)
          ? { status: 'ready', revision, data: data.data, lastRequestId }
          : { status: 'ready', revision, data: data.data };
      }
    }
  } catch {
    // A network interruption leaves account state unknown.
  }
  return { status: 'unavailable' };
}

/** The server compares revisions and persists workbook and assignment progress in one transaction. */
export async function saveWorkbook(assignmentId: string, message: WorkbookSaveMessage): Promise<WorkbookSaveResult> {
  try {
    const { data, error } = await client().rpc('save_keyword_workbook_progress', {
      p_assignment_id: assignmentId,
      p_revision: message.revision,
      p_request_id: message.requestId,
      p_data: message.data,
    });
    if (!error && isRecord(data)) {
      const revision = readRevision(data.revision);
      if (data.status === 'saved' && revision === message.revision + 1 && typeof data.completed === 'boolean') {
        return { status: 'saved', revision, completed: data.completed };
      }
      if (data.status === 'conflict' && revision !== null) return { status: 'conflict', revision };
    }
  } catch {
    // The server may have committed before the connection failed. Retry with the same request ID.
  }
  return { status: 'unavailable' };
}

export interface WorkbookProgressRow {
  user_id: string;
  workbook_id: string;
  data: WorkbookData;
  checked: number;
  total: number;
  completed_at: string | null;
  updated_at: string;
}

/** Admin read: one student's saved workbooks. Row-level security returns nothing to anyone else. */
export async function loadStudentWorkbooks(userId: string): Promise<WorkbookProgressRow[]> {
  const { data, error } = await client().from('workbook_progress')
    .select('user_id, workbook_id, data, checked, total, completed_at, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as WorkbookProgressRow[];
}
