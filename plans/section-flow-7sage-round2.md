# Section flow round 2: the 7Sage model

Date: 2026-11-29
Interview record: `C:\Users\Joshu\dev\ai-os\brainstorms\2026-11-29-section-flow-7sage-round2.md` (rounds 1 to 4, every answer and every check).
Research: `C:\Users\Joshu\dev\ai-os\research\2026-11-28-7sage-section-flow\README.md` (teardown, gap table, screenshots).
Builds on: [sections-post-section-rebuild.md](sections-post-section-rebuild.md) (shipped). Its principles 1 to 6 and decisions 1 to 4 still bind.
ADRs: [0037](../docs/adr/0037-blind-review-recommendations-respect-the-seal.md), [0038](../docs/adr/0038-section-event-log.md).
Status: draft, agreed with Joshua in interview. No code has been changed.

## Repo conventions that bind this work

The conventions in the earlier plan apply unchanged. The ones that matter most here:

- One branch and one PR per item, off `main`. Never commit to `main`. Merge only when Joshua says so. After a merge, publish with the free Lovable `deploy_project` and prove it live (bundle hash changes, a string only the commit adds is present).
- Before any push: `npm run typecheck` and `npm run test`. Push with `bash .claude/safe-push.sh`.
- Any change under `src/components/` or `src/pages/` is not done until viewed running on 8080 in the LSAT U Browser, with a screenshot or DOM check. Never clear browser storage on dev tabs.
- Schema and function changes go through managed SQL after Joshua confirms the SQL text. No Lovable credits without his confirmation immediately before the action.
- Student work is never lost or modified. New fields are optional with fallbacks. No destructive migration.
- Student copy goes through `wiki/teaching-voice.md` and `wiki/COPY-CORRECTIONS.md`. No em dashes.

## Goal

After a section, a student is pointed at the questions worth a second look and told why, sees how other test takers split on each LR question, can practise LR in two training modes that never touch their scores, and gets a peek that helps without giving the result away. Every sitting also starts recording what the student did, so a replay can be built next round.

## Principles for this round

1. **The seal holds.** On a sealed (assigned) section nothing new is visible before blind review: no correctness-based recommendation, no popularity, no peek. Principle 5 of the earlier plan.
2. **A recommendation never reveals an answer.** On unassigned sections misses are mixed with correct questions and read the same way. On sealed sections only behaviour counts.
3. **Behaviour comes from what is already saved.** Recommendations are computed in the browser from fields both paths save. The one schema change this round is the event log.
4. **Training is practice, not evidence.** Training answers mark a question as seen and count nowhere else.
5. **Smallest safe fix first.** The live leak ships before any feature.

## What we know (verified 2026-11-29)

| Fact | How checked |
|---|---|
| Assigned RC protected sittings can show the peek. `TimedStandaloneSectionRunner.tsx:408` passes no `sealed` to `SectionComplete`, and the writer returns `to_jsonb(sitting)` with `result.correct`. | Code read. Not reproduced in the app. |
| No assigned RC protected sitting exists yet, so no student has been exposed. | Live SQL: all 18 `timed_section_sittings_v1` rows are `manual-canonical`. |
| The legacy flag never saves. The flag button writes only to `flagged_questions` (`Drill.tsx:3656`), the B-key mark only to a local `brMarked` set (`Drill.tsx:3741`), and neither reaches `attempt.brMarked`, which `sectionHistorySave.ts:134` reads. | Code read, and live SQL: 0 of 32 legacy `section_history` rows have any flag. |
| The protected writer saves `time_ms`, `flagged`, `switch_count` and `eliminations`, and carries `flagged` into history. | Writer SQL lines 145 to 182, 287. |
| Target time is section minutes / question count, scaling with accommodations. Untimed sections have none. | `sectionReportModel.ts:73-95`. |
| RC time accrues to whichever question is on screen, so passage reading lands on the question showing. | `TimedStandaloneSectionRunner.tsx:217`. |
| `student_percent` is complete on 3,771 of 3,958 LR questions (95%), with no partial rows and no bad sums. It is LR only, loaded by `scripts/knowledge/ingest-lr-explanations.mjs`. | Live SQL. |
| Both paths are in use: 32 legacy rows, 9 protected, 10 practice test. Every row has `mode = 'full-section'`, and `mode` has no constraint. | Live SQL. |
| Practice tests review through `PracticeTestRun.tsx` and `ReviewQueuePage.tsx`, not `EnhancedBlindReview` or `SectionReportView`. | Code read. |
| `attempts` rows carry `mode: session.mode` (`Drill.tsx:3954`). Live values: practice-set, full-section, adaptive, type-drill, bootcamp-pf, abstract:d2. | Code read, live SQL. |

## Out of this round

- Practice-test sections. They use their own review screens (decision R3-6).
- Hiding `result.correct` from the protected sitting payload on the server. A student who reads the network tab can still see it on an assigned RC sitting. The screen fix closes what a student sees.
- The replay player. This round only records.
- Student settings for any threshold.
- Popularity for RC.

## Sequence

| PR | Item | Depends on | SQL |
|---|---|---|---|
| 1 | Seal the RC peek, "You missed N" | none | none |
| 2 | Save the legacy flag | none | none |
| 3 | Blind review recommendations | PR 2 for legacy flags | none |
| 4 | Answer popularity | none | none |
| 5 | Section event log | none | managed SQL, Joshua confirms the text |
| 6 | LR Training Sittings | the Phase 0 reader audit | none |

PRs 1, 2, 4 and 5 can be built in parallel. PR 3 must merge after PR 2. PR 6 can start any time after its Phase 0 check.

## Phase 0: checks before building

Run these and write the answers into this file before the PR they unblock.

- **0.1 (PR 1)** Reproduce the peek on an assigned RC protected sitting on a dev account with a dev assignment, in the LSAT U Browser. Record a screenshot.
- **0.2 (PR 3)** Confirm what `EnhancedBlindReview` receives on each path: which fields of `SectionQuestionStat` and the protected question states reach it, and whether RC `eliminations` and `switchCount` are present.
- **0.3 (PR 3)** Confirm the legacy path saves `eliminations` and `switchCount` per question (`sectionHistorySave.ts:118-128` reads them from the attempt; check the attempt is populated in a fresh sitting).
- **0.4 (PR 3)** How the release rule (`sectionRelease.ts`) tells the review screen a section is sealed. Recommendations must use the same answer.
- **0.5 (PR 5)** Does the legacy RC runner (`src/features/rc/`) write `section_history`? If not, the event log covers LR legacy and both protected kinds only, and the plan says so.
- **0.6 (PR 5)** The largest realistic payload: events per section from the 9 protected sittings' `switch_count` totals, to confirm the 2,000 cap is generous.
- **0.7 (PR 6)** For every `attempts` and `section_history` reader listed in PR 6, record whether it already filters by `mode`, and how.
- **0.8 (PR 6)** Every branch in `Drill.tsx` on `session.mode === 'full-section'`, so training can keep the runner in full-section behaviour and change only the saved value.

## PR 1: Seal the RC peek, "You missed N"

**Change**
- `TimedStandaloneSectionRunner.tsx`: pass `sealed` to `SectionComplete` when `state.snapshot.sitting.source_kind === 'assigned-canonical'`, and `onBackHome` to the student's assignments home.
- `SectionComplete.tsx`: the peek reads "You missed N", where N = total minus correct, and a blank counts as missed. Zero reads "You missed none." The line under it stays "Under the clock. Blind review is still open."
- Check every other `SectionComplete` caller passes `sealed` for assigned work (the legacy path in `Drill.tsx` does today; confirm).

**Tests**
- Runner test: an assigned RC sitting in `complete` shows no "Peek at score" button and shows "Back to Home".
- Runner test: a manual RC sitting still shows the peek.
- `SectionComplete` test: the peek text for N > 0, N = 0, and with blanks.

**Done when** Phase 0.1's reproduction no longer shows the peek, seen in the LSAT U Browser, and the manual sitting still does.

## PR 2: Save the legacy flag

**Change**
- `Drill.tsx`: when the flag button or the B-key mark is pressed during a section, also set `brMarked` on the session attempt for that question (create the attempt entry if the question is not yet answered, so a blank flagged question still saves). Unpressing clears it only when neither mark is on.
- The flag button keeps writing `flagged_questions` and the journal bridge as today.
- Never read `flagged_questions` to decide this. A flag from another day says nothing about this sitting.

**Tests**
- Flag a question, finish, and the saved `SectionQuestionStat.flagged` is true. The same for the B-key mark, and for a flagged blank question.
- Flag then unflag, and it saves false.
- A question flagged in an earlier drill and not in this sitting saves false.

**Done when** a dev legacy section saved with two flags shows `flagged: true` on exactly those two rows (read back with a SELECT).

## PR 3: Blind review recommendations

**Rules** (fixed, no settings)

A question is recommended when any signal fires:

| Signal | Fires when | Reason line |
|---|---|---|
| Blank | no answer | "You left this blank." |
| Down to two | three choices crossed off | "You were down to two." |
| Changed | answer changed two or more times | "You changed your answer N times." |
| Flagged | flagged during the sitting | "You flagged this." |
| Too slow | time over 1.5× the target | "You spent M:SS here." |
| Fast guess | time under 25% of the target | "You answered in M:SS." |

- **Target.** LR: the flat pace from `sectionClockFromSession`. RC: the student's median question time in that section. In RC the first question of each passage never fires Too slow, though the other signals still apply to it. Untimed sections have no target, so Too slow and Fast guess never fire there.
- **One reason line.** When several signals fire, show the first in the table order above. The order is proposed here and was not part of the interview, so confirm it at review.
- **Unassigned sections** also recommend every miss, plus 0 to 2 correct questions that have no signal. Both the count and the pick are seeded by the `section_history` id, so a reload gives the same set. A miss or a picked correct question with no signal shows "Worth a second look.", so the two read the same.
- **Sealed sections** use signals only. No miss is added, and no correct question is mixed in. Sealed is decided by the same rule `sectionRelease.ts` applies (Phase 0.4).

**Look**
- A clean accent ring on the question's oval and card, with the reason line under the question header. No hand-drawn circles. Start from `design/README.md` and the house look (near-white, one muted accent).
- "Skip to recommended", on by default: Next jumps to the next recommended question. A control in the review bar turns it off for that walk. It is hidden when nothing is recommended.
- A short count at the start of review: "N questions worth a second look." Copy goes through the teaching voice.

**Code**
- A pure module `src/lib/blindReviewRecommendations.ts` with `recommend(questions, { sealed, target, seed, kind })` returning `{ qid, reason }[]`. No React, no network. This is the unit everything else is tested through.
- `EnhancedBlindReview.tsx` takes the result and renders the ring, reason line and skip behaviour. The comment at `Drill.tsx:4043` is updated to say correctness is used only on unassigned sections.

**Tests** (on the pure module)
- Each signal on its threshold edge, both sides.
- Untimed: no time signals. RC: first question of a passage never Too slow.
- Sealed: no miss added and no correct question mixed in, even when misses exist.
- Unassigned: every miss is in, 0 to 2 correct questions are mixed in, and the result is the same for the same seed and differs across seeds.
- A miss with no signal and a mixed-in correct question produce the same reason text.
- Component: skip-to-recommended moves only between recommended questions and is hidden with none.

**Done when** a sealed and an unassigned dev section each show the right set in the LSAT U Browser, with a screenshot of each.

## PR 4: Answer popularity

- Fetch `student_percent` for all LR questions of a section in one query (extend `useAnswerPopularity.ts` with a batched form keyed by question ids).
- Show a mini-bar per choice in the section report's question rows only when all five choices have a percent and they sum to 97 to 103. Otherwise show nothing.
- Label: "Test takers". Copy goes through the teaching voice.
- Hidden on sealed sections until release, using the same rule as PR 3.
- LR only. RC rows show nothing and no placeholder.

**Tests** complete data shows bars, partial or missing shows nothing, a sealed unreleased section shows nothing, RC shows nothing.

**Done when** a dev LR section report shows bars on a question known to have data, seen in the LSAT U Browser.

## PR 5: Section event log

See [ADR 0038](../docs/adr/0038-section-event-log.md).

**Shape**: `section_history.events_json jsonb`, nullable. An array of `{ t, k, q, v? }`, where `t` is ms since the section started, `k` is one of `visit`, `pick`, `cross`, `uncross`, `flag`, `unflag`, `q` is the qid, and `v` is the letter for `pick`, `cross` and `uncross`. The cap is 2,000 events. Past the cap, recording stops and the array ends with `{ t, k: 'truncated' }`.

**Legacy path**: the runner collects events in memory and in the Run Record, so a reload keeps them. `close_standalone_section_v1` accepts `events` in its payload, validates the shape and cap, and writes it to the new column. This is managed SQL.

**Protected path**: checkpoint commands accept an `events` append, validated the same way, stored in the sitting snapshot. The history insert at writer line 306 copies them into `events_json`. This is managed SQL to the protected writer, approved in principle by Joshua on 2026-11-29. The exact text still needs his confirmation before it runs.

**Never**: no existing row is updated, and old rows stay null. The player is next round.

**Tests**: event recording in each runner, cap and truncation marker, a reload keeps events, SQL rejects bad shapes and oversize arrays, and an old row with null events still renders everywhere.

**Done when** one dev legacy and one dev protected section each save a plausible `events_json`, read back with a SELECT.

## PR 6: LR Training Sittings

**What students get**: two options on the LR section setup screen, off by default.
- **Anticipation**: the stimulus and question stem show first, and the choices stay hidden until the student taps "Show choices", so they predict first.
- **Line-by-line**: the stimulus reveals one sentence at a time.
- Never offered on assigned work or practice tests. The legacy path only.

**Tagging**: a Training Sitting keeps `session.mode = 'full-section'` inside the runner, so no full-section behaviour changes (Phase 0.8). Only the saved value is `mode = 'training'`, on both the `section_history` row and its `attempts` rows.

**Readers** (filter per decision R4-1, audited in Phase 0.7)

| Reader | Treatment |
|---|---|
| `src/lib/sectionHistory.ts` (3 queries), `SectionHistoryList` | Show, labelled "Training", out of score trends |
| `src/lib/sectionRelease.ts` (3) | Unchanged. Training is never assigned. |
| `supabase/functions/send-section-report` (4) | Skip training rows. A deploy through the Lovable agent needs Joshua's credit confirmation, so batch it or leave the function as is and filter at source. Decide at review. |
| `teacher_home_results()` | It already returns `mode`. The client labels the row "Training" and shows no score. No SQL. |
| `adaptiveEngine.ts`, `drillIntelligence.ts`, `BreakdownPanel.tsx`, `firstAnswerSources.ts`, `drillHistory.ts` | Exclude `training` |
| `sectionFreshness.ts` | Include: training marks a question as seen |
| `supabase/functions/tutor-chat` | Exclude, or leave alone while the AI Tutor is off. Decide at review. |
| `practiceTestReview.ts`, `practiceTestRunner.ts` | Unaffected. They read practice-test rows only. |

**Tests**: the setup toggles are hidden on assigned work, each mode's reveal behaviour works, the saved rows are tagged `training`, and each excluding reader drops a training row while freshness keeps it.

**Done when** a dev Training Sitting saves as `training`, shows labelled in history and on Teacher Home with no score, and does not move the student's accuracy figures.

## Language

New terms go in `src/components/drill/CONTEXT.md`: Recommendation, Recommendation Reason, Peek, Blind Review Mark, Section Event Log, Training Sitting.
