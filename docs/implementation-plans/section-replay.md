# Section replay

## Goal

Let students revisit their first pass from a released section report. Use the event log from Round 2 PR 5 and ADR 0038 on the Round 2 planning branch.

## Acceptance criteria

- A Replay button opens a read-only player over the existing report for recorded, released standalone sections backed by section_history, including LR Training Sittings. The existing owner and sectionReleaseState flow must release the report before the log is exposed to the player. Sealed sections get neither a button nor replay copy.
- Released standalone reports with null logs show nothing (decided by Joshua, 2026-12-01). Empty or unusable recordings get a plain unavailable message.
- At any recorded moment show the current question, passage or stimulus when available, selected answer, crossed-off answers and flag with neutral styling. The report remains the place to check correctness. Training replays show the question text without reconstructing reveal aids that the log does not track.
- Provide play/pause, 1x through 8x, a keyboard-operable timeline, and previous and next question change. Escape closes the player, focus returns to Replay, and playback begins paused. The UI uses no playback transitions and respects reduced motion.
- Show cumulative time on the section clock up to the playhead for every question, labelled as section-clock time. Show zero before a visit. Say the recording ends early only when the log is truncated, and stop advancing when the recording ends.

## Design

Use a near-white accessible dialog, a question pane and time bars beside it on desktop and below it on phones. Keep playback controls in view while the content scrolls. Use the existing question bank and display a safe fallback when question text is missing.

Build the pure replay model first. Accept monotonic, nonnegative events for known question IDs in array order, retaining order at equal timestamps. Skip malformed, unknown and backward events. Stop on the truncation marker. End at the last reliable timestamp. Never compare event times with total_time_ms: events run on the section clock, which keeps running while the student is away, and total_time_ms counts active time only (live row c1a5b264: last event 1,753,683 ms, total 18,929 ms). Derive time bars from visit intervals and fill unvisited questions with zero. The current question is unknown before the first visit. Reuse the existing released reader and carry only the log through the report entry. No database changes. The protected RC close path stores events in the sitting snapshot and returns no section_history ID. Its separate RC Results page needs a future owner-scoped read through the RC release path. This plan covers reports backed by section_history.

## Allowed files

- This plan
- src/lib/sectionReplay.ts and src/lib/sectionReplay.test.ts
- src/lib/sectionHistory.ts
- src/components/section-report/SectionReport.tsx and SectionReportView.tsx
- src/components/section-report/SectionReplayPlayer.tsx, SectionReplayPlayer.test.tsx and SectionReport.test.tsx
- src/dev/SectionReplayPreview.tsx and src/App.tsx

## Tests and verification

Cover all events, equal timestamps and out-of-order input, unknown or malformed data, null and empty logs, never-visited questions, revisits and incomplete recordings. Test playback controls, speed, scrubbing and question jumps, and verify the released, null and sealed report states. Run npm run typecheck, npm run test and npm run build. Compare any failures with the fetched origin/main baseline. Open /dev/section-replay-preview in the LSAT U Browser using synthetic content and the saved row event shape, exercise controls and capture screenshots at 1440 and 390 pixels. Verify the preview is excluded from the production build. Push the feature branch and open a PR for Claude to review.
