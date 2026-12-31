/**
 * Journal items written while a section was still being sat.
 *
 * Flagging a question used to copy the student's pick into the Wrong Answer
 * Journal on the spot, graded, before the section was submitted. That pick was
 * provisional, so the journal could call a question missed that ended up right,
 * and it showed results that blind review was still holding back. Flagging no
 * longer does this. The rows already saved are left exactly as they are and
 * these items are skipped when the journal is read.
 *
 * A real result from a section always carries its sitting id, and a drill
 * answer always carries a time, so neither can match.
 */
import { supabase } from '@/integrations/supabase/client';

const ASSIGNMENT_KEY = 'drill::assignment::';
const SECTION_KEY = /^drill::section::pt(\d+)-s(\d+)$/;
const CHUNK = 200;

export interface SittingWindow {
  from: number;
  to: number;
  covers: (entry: { qid: string; pt: number; section: number }) => boolean;
}

interface PickItem {
  attempt_at_iso?: string;
  time_ms?: number | null;
  confidence_1_5?: number | null;
  sitting_id?: string;
}

/** The exact shape the flag button wrote: no sitting, no time, no confidence. */
export const looksLikeFlagPick = (item: PickItem | null | undefined): boolean =>
  !!item && !item.sitting_id && !item.time_ms && item.confidence_1_5 == null;

/** When each of this student's sections was being sat. Throws on a failed read. */
export async function sittingWindows(studentId: string): Promise<SittingWindow[]> {
  const { data, error } = await supabase
    .from('standalone_section_sittings')
    .select('pool_key,state,created_at,closed_at')
    .eq('user_id', studentId);
  if (error) throw error;
  const sittings = data ?? [];

  const assignmentIds = [...new Set(sittings
    .filter((row) => row.pool_key.startsWith(ASSIGNMENT_KEY))
    .map((row) => row.pool_key.slice(ASSIGNMENT_KEY.length)))];
  const assignedQids = new Map<string, Set<string>>();
  for (let i = 0; i < assignmentIds.length; i += CHUNK) {
    const { data: rows, error: assignmentError } = await supabase
      .from('homework_assignments')
      .select('id,question_qids')
      .in('id', assignmentIds.slice(i, i + CHUNK));
    if (assignmentError) throw assignmentError;
    for (const row of rows ?? []) assignedQids.set(row.id, new Set(row.question_qids ?? []));
  }

  return sittings.flatMap((row): SittingWindow[] => {
    const from = Date.parse(row.created_at);
    const to = row.closed_at ? Date.parse(row.closed_at) : row.state === 'open' ? Infinity : NaN;
    if (!Number.isFinite(from) || Number.isNaN(to)) return [];
    if (row.pool_key.startsWith(ASSIGNMENT_KEY)) {
      const qids = assignedQids.get(row.pool_key.slice(ASSIGNMENT_KEY.length));
      return qids ? [{ from, to, covers: (entry) => qids.has(entry.qid) }] : [];
    }
    const match = SECTION_KEY.exec(row.pool_key);
    if (!match) return [];
    const pt = Number(match[1]);
    const section = Number(match[2]);
    return [{ from, to, covers: (entry) => entry.pt === pt && entry.section === section }];
  });
}

export function isMidSectionPick(
  windows: readonly SittingWindow[],
  entry: { qid: string; pt: number; section: number },
  item: PickItem | null | undefined,
): boolean {
  if (!looksLikeFlagPick(item)) return false;
  const at = Date.parse(item?.attempt_at_iso ?? '');
  return Number.isFinite(at) && windows.some((w) => at >= w.from && at <= w.to && w.covers(entry));
}
