import * as React from 'react';
import { getRcLearningEvents, readRcLearningEvent, recordRcLearningEvent, type RcLearningEvent, type RcLearningKind } from '../lib/rcLearning';

export interface RcTrainingOptions {
  actorId?: string; sessionId: string | null; passageId?: number; questionId?: number;
  enabled: boolean;
  /** Reviewing finished work, where the notes a student wrote during the drill are shown. */
  review: boolean;
}

/**
 * Notes written on the question page before those boxes were taken off it. Nothing
 * writes a new one. Saved notes are read back in review, and a note that never
 * reached the account is still kept on the device until it does.
 */
export function useRcTraining({ actorId, sessionId, passageId, questionId, enabled, review }: RcTrainingOptions) {
  const identity = `${actorId ?? ''}:${sessionId ?? ''}`;
  const active = React.useRef(identity); active.current = identity;
  const [events, setEvents] = React.useState<RcLearningEvent[]>([]);
  const [loadRevision, reload] = React.useReducer(value => value + 1, 0);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<RcLearningEvent | null>(null);
  const pendingRef = React.useRef<RcLearningEvent | null>(null);
  const busy = React.useRef(false);
  const [saving, setSaving] = React.useState(false);
  const backupKey = `lsatu:rc-learning-pending:v1:${actorId ?? ''}:${sessionId ?? ''}`;
  React.useEffect(() => {
    setEvents([]); setError(null); pendingRef.current = null; setPending(null); busy.current = false; setSaving(false);
    if (!enabled) return;
    try {
      const event = readRcLearningEvent(JSON.parse(localStorage.getItem(backupKey) ?? 'null'));
      if (event?.actorId === actorId && event.sessionId === sessionId) { pendingRef.current = event; setPending(event); }
    } catch { /* No readable backup on this device. */ }
  }, [identity, enabled, backupKey, actorId, sessionId]);
  React.useEffect(() => {
    if (!enabled || !review || !actorId || !sessionId) return;
    let cancelled = false; setError(null);
    void getRcLearningEvents(actorId, sessionId).then(rows => { if (!cancelled) setEvents(rows); })
      .catch(() => { if (!cancelled) setError('Your notes from this drill did not load.'); });
    return () => { cancelled = true; };
  }, [enabled, review, actorId, sessionId, loadRevision]);
  React.useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);
  const retry = React.useCallback(async () => {
    const request = pendingRef.current;
    if (!request || busy.current || request.actorId !== actorId || request.sessionId !== sessionId || !enabled) return;
    const requestIdentity = identity; busy.current = true; setSaving(true); setError(null);
    try {
      const saved = await recordRcLearningEvent(request);
      if (active.current !== requestIdentity || pendingRef.current !== request) return;
      setEvents(rows => rows.some(row => row.id === saved.id) ? rows : [...rows, saved]);
      pendingRef.current = null; setPending(null);
      try { localStorage.removeItem(backupKey); } catch { /* The account event is authoritative. */ }
    } catch { if (active.current === requestIdentity) setError('This note is still not saved. Try again before you leave. Your answers are saved separately.'); }
    finally { if (active.current === requestIdentity) { busy.current = false; setSaving(false); } }
  }, [actorId, sessionId, enabled, identity, backupKey]);
  const latest = (kind: RcLearningKind) => events.filter(event => event.passageId === passageId && event.questionId === questionId && event.kind === kind).at(-1);
  return { enabled, error, pending, pendingRequest: pendingRef, saving, retry, reload, latest };
}
export type RcTrainingState = ReturnType<typeof useRcTraining>;
