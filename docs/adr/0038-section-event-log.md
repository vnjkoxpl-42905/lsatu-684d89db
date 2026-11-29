# Every section records an event log

Date: 2026-11-29
Status: accepted in interview with Joshua. Not yet built. Plan: `plans/section-flow-7sage-round2.md`, PR 5. The managed SQL text needs Joshua's confirmation before it runs.

A replay of a sitting needs to know what the student did and when. Today the protected writer saves no `answerTrail`, `visitCount` or `everVisited`. The legacy path saves a per-question `answerTrail`, but nothing section-wide. A replay can only show sittings recorded before it was built, so recording starts this round and the player comes next round.

Both runners record an ordered list of `{ t, k, q, v? }`, holding ms since the section started, the kind (`visit`, `pick`, `cross`, `uncross`, `flag`, `unflag`), the qid and, where it applies, the letter. The list is capped at 2,000 events and ends with a `truncated` marker if the cap is reached. It is saved once, at close-out, in a new nullable `section_history.events_json` column. On the legacy path it comes through `close_standalone_section_v1`. On the protected path it is held in the sitting snapshot through checkpoints and copied by the writer's history insert. Both RPCs validate the shape and the cap.

This is additive. No existing row is updated, older rows stay null, and every reader must treat null as "not recorded". First answers stay immutable. The log is written in the same insert as the row it belongs to.

It is the only schema change in this round. The blind review recommendations (ADR 0037) deliberately need none.
