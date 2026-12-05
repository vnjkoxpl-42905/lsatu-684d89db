/**
 * Saved work for interactive HTML workbooks (Keyword Extraction, 2026-12-05).
 *
 * The workbook runs inside InteractiveGuidedDrillFrame and keeps its whole state as one record.
 * It asks for that record when it loads (`lsatu:workbook-ready`), and sends the record up after
 * each change (`lsatu:workbook-save`). This module checks those messages and reads and writes the
 * student's row in `workbook_progress` (one row per student and workbook).
 *
 * Nothing here invents progress: a message that does not match is ignored, and a write that fails
 * reports failure. The workbook also keeps a copy in the browser, per student, and sends it again
 * when the account copy is older, so a dropped connection does not cost the student their writing.
 *
 * `workbook_progress` is not in the generated Supabase types yet, so the client is cast at the
 * call site, as for other tables ahead of a types regeneration.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

export type WorkbookData = Record<string, unknown>;

export type WorkbookMessage =
  | { kind: 'ready'; workbook: string }
  | { kind: 'save'; workbook: string; data: WorkbookData; checked: number; total: number };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;

/** Reads a message from the workbook frame, for the workbook this frame hosts. Anything else is null. */
export function parseWorkbookMessage(raw: unknown, workbook: string): WorkbookMessage | null {
  if (!isRecord(raw) || raw.workbook !== workbook) return null;
  if (raw.type === 'lsatu:workbook-ready') return { kind: 'ready', workbook };
  if (raw.type !== 'lsatu:workbook-save' || !isRecord(raw.data)) return null;
  const checked = count(raw.checked);
  const total = count(raw.total);
  if (checked === null || total === null || checked > total) return null;
  return { kind: 'save', workbook, data: raw.data, checked, total };
}

/**
 * What a save means for the guided drill assignment: started once anything is saved, completed
 * once every practice drill has been checked against the key.
 */
export function workbookMilestone(checked: number, total: number): 'started' | 'completed' {
  return total > 0 && checked >= total ? 'completed' : 'started';
}

const table = () => (supabase as unknown as SupabaseClient).from('workbook_progress');

/** The student's saved record for this workbook, or null when there is none or it cannot be read. */
export async function loadWorkbook(userId: string, workbook: string): Promise<WorkbookData | null> {
  try {
    const { data, error } = await table()
      .select('data')
      .eq('user_id', userId)
      .eq('workbook_id', workbook)
      .maybeSingle();
    if (error || !data || !isRecord(data.data)) return null;
    return data.data;
  } catch {
    return null;
  }
}

/**
 * Writes are kept in order, so a slow older save can never land after a newer one and move the
 * student backwards.
 */
export function createWorkbookSaver(userId: string, workbook: string) {
  let queue: Promise<boolean> = Promise.resolve(true);
  return function save(data: WorkbookData, checked: number, total: number): Promise<boolean> {
    queue = queue.then(async () => {
      try {
        const { error } = await table().upsert(
          {
            user_id: userId,
            workbook_id: workbook,
            data,
            checked,
            total,
            completed_at: workbookMilestone(checked, total) === 'completed' ? new Date().toISOString() : null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,workbook_id' },
        );
        return !error;
      } catch {
        return false;
      }
    });
    return queue;
  };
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
  const { data, error } = await table()
    .select('user_id, workbook_id, data, checked, total, completed_at, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as WorkbookProgressRow[];
}
