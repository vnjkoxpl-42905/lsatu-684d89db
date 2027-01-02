/** Saved runs of the guided drills that open in the RC player. See src/lib/rcGuidedDrills.ts. */
import { supabase } from '@/integrations/supabase/client';
import { matchesRcGuidedDrill, rcGuidedConfig, rcGuidedDrill, rcGuidedPassageIds, type RcGuidedDrill } from '@/lib/rcGuidedDrills';
import type { RcDrillConfig, RcDrillSession } from '../lib/rcTypes';
import { createSession, getSession, listSessions } from './rcProgress';

/** This account's runs of one assignment, or of the drill opened without one. Newest first. */
export async function listRcGuidedRuns(userId: string, drill: RcGuidedDrill, assignmentId: string | null): Promise<RcDrillSession[]> {
  return (await listSessions()).filter((session) => session.userId === userId
    && session.status !== 'abandoned'
    && session.config.guidedDrill?.slug === drill.slug
    && (session.config.guidedDrill.assignmentId ?? null) === assignmentId);
}

/**
 * The run Start opens: the unfinished one, or a new one saved under `id`.
 * The caller keeps `id` until this succeeds, so a retry after a lost reply
 * finds the run it already made.
 */
export async function openRcGuidedRun(userId: string, drill: RcGuidedDrill, assignmentId: string | null, id: string): Promise<RcDrillSession> {
  const unfinished = (await listRcGuidedRuns(userId, drill, assignmentId)).find((run) => run.status === 'in_progress');
  if (unfinished) return unfinished;
  try {
    return await createSession(rcGuidedConfig(drill, assignmentId), rcGuidedPassageIds(drill), { id, actorId: userId });
  } catch (error) {
    const saved = await getSession(id, userId).catch(() => null);
    if (saved?.userId === userId && matchesRcGuidedDrill(drill, saved)) return saved;
    throw error;
  }
}

/**
 * Marks the assignment behind a finished run complete. Safe to call again: a
 * completed assignment keeps the date it was first finished, so the results page
 * and the drill's own page can both repair a write that never arrived.
 */
export async function completeRcGuidedAssignment(userId: string, run: Pick<RcDrillSession, 'status' | 'userId' | 'config'>): Promise<void> {
  const assignmentId = run.config.guidedDrill?.assignmentId;
  if (!assignmentId || run.status !== 'completed' || run.userId !== userId) return;
  const { data, error } = await supabase.from('guided_drill_assignments')
    .select('status').eq('id', assignmentId).eq('student_id', userId).maybeSingle();
  if (error) throw error;
  if (!data || data.status === 'completed') return;
  const { markCompleted } = await import('@/lib/guidedDrills');
  await markCompleted(assignmentId);
}

/**
 * Whether an assignment alone opens this session in the player: the student's
 * own run, of a drill still assigned to them, asking that drill's questions and
 * nothing else. Everything comes from saved rows, never from the address.
 */
export async function ownsAssignedRcGuidedRun(userId: string, sessionId: string): Promise<boolean> {
  const { data: row, error } = await supabase.from('rc_drill_sessions')
    .select('passage_ids,config').eq('id', sessionId).eq('user_id', userId).maybeSingle();
  if (error || !row) return false;
  const config = (row.config ?? {}) as unknown as RcDrillConfig;
  const drill = rcGuidedDrill(config.guidedDrill?.slug);
  const assignmentId = config.guidedDrill?.assignmentId;
  if (!drill || !assignmentId || !matchesRcGuidedDrill(drill, { passageIds: row.passage_ids ?? [], config })) return false;
  const { data: assignment, error: assignmentError } = await supabase.from('guided_drill_assignments')
    .select('id,guided_drill:guided_drills(slug)').eq('id', assignmentId).eq('student_id', userId).maybeSingle();
  if (assignmentError || !assignment) return false;
  return (assignment as unknown as { guided_drill: { slug: string } | null }).guided_drill?.slug === drill.slug;
}
