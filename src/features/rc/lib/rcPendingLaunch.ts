/**
 * The drill a Start is creating, kept for this tab until the account has it.
 * It names the row's id, so a retry finds or creates that drill and never a second one.
 */
import type { RcDrillConfig, RcDrillSession } from './rcTypes';

export interface PendingLaunch { id: string; actorId: string; ids: number[]; config: RcDrillConfig; back?: string; replace?: boolean }

const pendingKey = (actorId: string) => `lsatu:rc-pending-launch:v1:${actorId}`;

/**
 * Only same-origin paths are honoured as a return target. A `returnTo` comes
 * off the query string, so an absolute or protocol-relative one would turn an
 * assignment link into an open redirect.
 */
export function safeReturnTo(value: string | null | undefined): string | undefined {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return undefined;
  return value;
}

export function readPending(actorId: string | null): PendingLaunch | null {
  if (!actorId) return null;
  const raw = sessionStorage.getItem(pendingKey(actorId));
  if (!raw) return null;
  const value = JSON.parse(raw) as PendingLaunch;
  if (!value || value.actorId !== actorId || typeof value.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(value.id)
    || !Array.isArray(value.ids) || value.ids.length === 0 || !value.ids.every(id => Number.isSafeInteger(id) && id > 0)
    || new Set(value.ids).size !== value.ids.length
    || !value.config || !['manual', 'adaptive', 'assignment'].includes(value.config.source)
    || value.config.assignmentOrigin !== undefined && typeof value.config.assignmentOrigin !== 'boolean'
    || !['per_passage', 'per_question', 'end_of_set'].includes(value.config.reveal)
    || !value.config.timing || !['unlimited', 'per_passage_budget'].includes(value.config.timing.mode)
    || value.config.timing.mode === 'per_passage_budget' && (!Number.isFinite(value.config.timing.secondsPerPassage) || value.config.timing.secondsPerPassage <= 0)
    || value.config.practiceTestRunId !== undefined && typeof value.config.practiceTestRunId !== 'string'
    || value.config.practiceTestLegIndex !== undefined && (!Number.isSafeInteger(value.config.practiceTestLegIndex) || value.config.practiceTestLegIndex < 0)
    || value.back !== undefined && safeReturnTo(value.back) !== value.back || value.replace !== undefined && typeof value.replace !== 'boolean') {
    throw new Error('The pending reading drill could not be verified.');
  }
  return value;
}

export function storePending(request: PendingLaunch): void {
  sessionStorage.setItem(pendingKey(request.actorId), JSON.stringify(request));
}

/** A later launch may have taken the place of this one, and its record stays. */
export function clearPending(request: PendingLaunch): void {
  const raw = sessionStorage.getItem(pendingKey(request.actorId));
  if (!raw) return;
  let id: unknown;
  try { id = (JSON.parse(raw) as PendingLaunch | null)?.id; } catch { /* Unreadable, so it is no other launch's record. */ }
  if (id === undefined || id === request.id) sessionStorage.removeItem(pendingKey(request.actorId));
}

export function verifyLaunch(saved: RcDrillSession, request: PendingLaunch): RcDrillSession {
  if (saved.id !== request.id || saved.userId !== request.actorId || saved.passageIds.join(',') !== request.ids.join(',')
    || Object.entries(request.config).some(([key, value]) => JSON.stringify(saved.config[key as keyof RcDrillConfig]) !== JSON.stringify(value))) {
    throw new Error('The saved drill does not match this launch. Retry before creating another drill.');
  }
  return saved;
}
