# Section flow round 2: the 7Sage model

Date: 2026-11-29
Interview record: `C:\Users\Joshu\dev\ai-os\brainstorms\2026-11-29-section-flow-7sage-round2.md` (rounds 1 to 4, every answer and every check).
Research: `C:\Users\Joshu\dev\ai-os\research\2026-11-28-7sage-section-flow\README.md` (teardown, gap table, screenshots).
Live walkthrough: `C:\Users\Joshu\dev\ai-os\research\2026-11-29-section-flow-walkthrough\README.md` (33 findings, 27 screenshots, a real PT152 LR S2 sitting on the student account). Its serious findings are PRs B1 to B6 below.
Builds on: [sections-post-section-rebuild.md](sections-post-section-rebuild.md) (shipped). Its principles 1 to 6 and decisions 1 to 4 still bind.
ADRs: [0037](../docs/adr/0037-blind-review-recommendations-respect-the-seal.md), [0038](../docs/adr/0038-section-event-log.md).
Status: draft, agreed with Joshua in interview. Bug PRs B1 to B6 added 2026-11-29 from the live walkthrough, at Joshua's word. No code has been changed.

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
6. **Fix what is wrong before adding what is new.** A recommendation or a popularity bar on a report that calls a timed section untimed makes the report less trustworthy. Bugs B1 to B6 ship before PRs 3 to 6.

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
| A blind review started from the report re-analyses the section as untimed. `buildDeferredBrSession` (`sectionWalkAdapter.ts:111-115`) hardcodes `timer: { mode: 'unlimited' }`, and the report page passes no pace to `saveSectionBlindReview`. The close-out analysis is right (Phase 0.9). | Seen on a Standard 35:00 sitting, code read, live SQL. |
| Blind review does not show the sitting's flag or cross-offs. `EnhancedBlindReview` reads flags from the `flagged_questions` table (lines 65 to 81) and renders no eliminations. | Seen (Q2 flagged, three crossed off, none shown), code read. |
| Clicks during a save are dropped. On the protected runner `change` returns early while `blocked` is true, and `blocked` includes `busy` (`TimedStandaloneSectionRunner.tsx:215`, `:289-290`). Every checkpoint sets `busy`, including the 10-second autosave (`:282-287`). | Seen, DOM, code read. |
| "Testing" leaves a running section in one click: `perform('exit')` checkpoints, pauses and navigates (`:361`, `:257-264`). The pause itself works. | Seen, code read. |
| The diagnosis rules run independently and are never reconciled. R10 counts blanks in its denominator (`sectionAnalysis.ts:678-693`), while the lead headline (`:737`) and the timing prescription (`:48`) can fire on the same sitting. | Seen, code read. |
| `attempts` rows carry `mode: session.mode` (`Drill.tsx:3954`). Live values: practice-set, full-section, adaptive, type-drill, bootcamp-pf, abstract:d2. | Code read, live SQL. |

## Out of this round

- Practice-test sections. They use their own review screens (decision R3-6).
- Hiding `result.correct` from the protected sitting payload on the server. A student who reads the network tab can still see it on an assigned RC sitting. The screen fix closes what a student sees.
- The replay player. This round only records.
- Student settings for any threshold.
- Popularity for RC.

## Sequence

Feature PRs keep their numbers, because ADRs 0037 and 0038 cite them. Bug PRs are B1 to B6.

| Order | PR | Item | Depends on | SQL |
|---|---|---|---|---|
| 1 | 1 | Seal the RC peek, "You missed N" | none | none |
| 2 | B1 | The report knows the section was timed | Phase 0.9 (done: no schema change) | none |
| 3 | B2 | One diagnosis that agrees with itself; blanks are not misses | B1 | none |
| 4 | B3 | Flag and cross-offs carry into blind review | Phase 0.2 | none |
| 5 | B4 | Answers never wait on a save | Phase 0.10 | none |
| 6 | B5 | Confirm before leaving a timed section | none | none |
| 7 | B6 | Report and runner copy cleanup | B2 | none |
| 7a | B7 | Assigned RC sealed until blind review | none | managed SQL run 2026-11-29; client still to build |
| 8 | 2 | Save the legacy flag | none | none |
| 9 | 3 | Blind review recommendations | PR 2, B1, B3 | none |
| 10 | 4 | Answer popularity | none | none |
| 11 | 5 | Section event log | none | managed SQL, Joshua confirms the text |
| 12 | 6 | LR Training Sittings | the Phase 0 reader audit | none |

PR 1 ships first. B1, B3, B4 and B5 touch different files and can be built in parallel. B2 follows B1, and B6 follows B2, because all three touch `sectionAnalysis.ts`. PR 2 can be built alongside the B series. PR 3 needs B1 for a target time and B3 because it renders in the same review screen. PRs 4 to 6 follow the B series.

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
- **0.9 (B1)** Where the section's time can be read on each path. Protected: `timed_section_sittings_v1.budget_ms`, reached through `section_history.timed_section_sitting_id`. Legacy: whether the timer survives anywhere in the row. The stored `analysis_json` was computed with the live timer at save, so check whether the report reads it back or recomputes. If a legacy row holds no time, the fix needs a column. That breaks the "one schema change" rule, so it goes back to Joshua before building.
- **0.10 (B4)** What a checkpoint does with an answer changed while it is in flight: whether the next checkpoint carries it, and whether the server rejects an out-of-order write.

## B1: The report knows the section was timed

**Problem.** A Standard 35:00 sitting reported "this section was sat untimed" after blind review. The vs-pace column was empty and every clock rule was skipped. Phase 0.9 narrowed it down: this hits any section whose blind review is started from the report page. The close-out analysis is right.

**Change**
- `SectionReportPage.tsx` `submitBlindReview`: pass `paceMsPerQuestion: ctx.row.analysis?.totals.paceMsPerQuestion ?? null` to `saveSectionBlindReview`.
- `buildDeferredBrSession`: build the timer from that stored pace, not `'unlimited'`, so nothing else reading the session sees "untimed".
- Repair the one affected record (`d4d34666-…`) only with Joshua's go-ahead. It is test data on his student account.

**Tests** a protected row with a 35-minute budget on 25 questions gives 84 seconds a question; an accommodated budget scales it; a truly untimed row still says untimed.

**Done when** the walkthrough sitting (`d4d34666-…`) reopens with a vs-pace column and no "sat untimed" line, seen in the LSAT U Browser.

## B2: One diagnosis that agrees with itself; blanks are not misses

**Problem.** One report said "This was a timing section" and "sat untimed", and "not a study problem, it is a practice problem" beside "Your work this week is the content." 22 blanks became "Test-taking error 96%", fed "stayed missed in review", and built the Top 3 Focus Areas.

**Change** in `sectionAnalysis.ts`:
- Blanks never count as misses for R10, the error-category percentages or Focus Areas. They are reported once, by the unanswered rule (around `:458-480`), which already words it well.
- One lead. The report picks one verdict, timing or content, and drops any prescription that contradicts it. The precedence lives in one function with a test per conflict.
- When most of the section is blank, the report says so first and holds back type and category conclusions. Three answered questions are not a pattern.

**Tests** the walkthrough's shape (3 answered, 22 blank, one changed in BR) gives no "stayed missed", no Focus Areas built from blanks, and one prescription; neither contradiction pair above can appear together.

**Done when** the walkthrough sitting's report reads as one consistent verdict, checked against the page text.

## B3: Flag and cross-offs carry into blind review

**Problem.** Q2 was flagged with three choices crossed off. Blind review showed neither, on the BR or the Actual tab.

**Change**
- `EnhancedBlindReview.tsx` takes the sitting's per-question `flagged` and `eliminations` as props (Phase 0.2 confirms what reaches it) and shows them on entry. It stops reading `flagged_questions` for this.
- The Actual tab shows the cross-offs as the sitting left them. The BR tab starts from them, and the student can change them there without changing the saved sitting.
- The BR navigator shows flags.

**Tests** a sitting with a flag and three cross-offs opens blind review showing both; a BR change leaves the saved sitting alone; a flag from another day in `flagged_questions` does not appear.

**Done when** a dev section with a flag and cross-offs shows both in blind review, screenshot from the LSAT U Browser.

## B4: Answers never wait on a save

**Problem.** Every answer, cross-off and Next greys the screen for 2 to 4 seconds while the clock runs, and a click in that window is lost with no message. A cross-off and a flag were lost this way in the walkthrough.

**Change** in `TimedStandaloneSectionRunner.tsx`:
- Separate "a save is in flight" from "the screen is blocked". Answering, crossing off, flagging and moving between questions stay live during a checkpoint.
- Edits made while a checkpoint is in flight go into a per-question overlay. `apply` lays the overlay over the server's answers instead of replacing them, and leaves the runner dirty, so the next checkpoint carries them (Phase 0.10).
- Block only what cannot proceed: finish, exit and a failed save.
- Moving to another question no longer waits for a checkpoint to return.

**Tests** a change made during an in-flight checkpoint survives it and is in the next payload; a failed checkpoint still blocks and offers "Try saving again"; finish still waits for the last save.

**Done when** clicking through ten questions as fast as possible on a dev section loses nothing, checked by reading the saved sitting.

## B5: Confirm before leaving a timed section

**Problem.** The "Testing" button leaves a running timed section in one click. The pause works, so nothing is lost, but a student can leave by accident.

**Change** a confirm in the style of the finish confirm (`:363`): "Leave this section? Your clock pauses, and you can pick up where you left off." with "Leave" and "Keep working". No confirm when the section is not running. Copy goes through the teaching voice.

**Tests** exit while running opens the confirm, Keep working stays, Leave pauses and navigates; exit while paused leaves at once.

**Done when** seen in the LSAT U Browser.

## B6: Report and runner copy cleanup

All copy goes through `wiki/teaching-voice.md` and `wiki/COPY-CORRECTIONS.md`.

- No rule codes (R1 to R10) anywhere a student looks. They stay in code and tests.
- No internal caveats on the student's report ("predates visit tracking", "the question bank does not yet flag which stems are EXCEPT"). A check that cannot run is simply not shown.
- No em dashes in report copy (`sectionAnalysis.ts:704`, `:709`, and any others a grep finds).
- The runner header drops "Unsaved changes" and "Saving answers…". A failed save still shows at the action, with "Try saving again".
- Report rows: a blank reads "Blank" where the answer goes. "Avg per Q" divides by answered questions. "2×" becomes "Changed 2 times". Fix "with no pattern behind them yet" for a single question, and the Q4 to Q25 list printed twice.
- The student's blind review rationale shows on its report row.

**Tests** the walkthrough report's text has no R-code, no em dash and no internal caveat; row tests cover Blank, the average and the label.

**Done when** the walkthrough sitting's report passes the same checks in the LSAT U Browser.

## B7: Assigned RC is sealed until blind review

Decided by Joshua 2026-11-29: assigned RC reports stay sealed until blind review, like LR.

**What exists today** (code read and live SQL, 2026-11-29)
- Assigned RC runs only on the protected path (`AssignedRcSectionDirections` → `prepareAssignedTimedSection`, `isAssignedTimedSection` requires `kind === 'rc'`).
- `canRevealRcResults` returns true for any `timedSectionSittingId` session (`rcResultsReveal.ts:7`), so the report opens with score and answers at once.
- **Protected RC has no blind review at all.** `RcPlayer` treats `?review=1` on a protected session as read-only (`protectedReview`, lines 160, 1063, 1287): no fresh answers are taken. Its `rc_attempts` and `rc_drill_sessions` rows are write-guarded by `guard_timed_section_source_v1`, so the client cannot record a review either. `revealSessionResults` refuses protected sessions.
- Ordinary RC drills already have the pattern: "Review without answers" takes fresh blind answers as later attempts, and "Reveal score and answers" sets `config.resultsRevealedAt`.

**So sealing means building a blind review for protected RC.** A seal with no review behind it would lock the report forever.

**Design**
- **Server: run live 2026-11-29 on Joshua's approval** (file sha256 `ad18bf19…`, unchanged from commit `47677b31`). Proven after the run: table empty, RLS on, two read policies, anon can neither read nor execute, authenticated can read and execute but not insert, and an unauthenticated call is refused with "not signed in". Client work (player review, sealed results, tests) is still to build.
- Server text: [`2026-11-29-b7-assigned-rc-blind-review.sql`](../docs/implementation-plans/artifacts/2026-11-29-b7-assigned-rc-blind-review.sql), not run. It adds a new table `timed_section_rc_reviews_v1` (one review per assigned RC sitting: answers and a completed time; the owner and admins can read it, nobody writes it directly) and one function `save_timed_rc_review_v1(sitting, answers, complete)`. The function checks that the sitting is the caller's own, an assigned RC sitting and finished; that the answers are well formed, unique and from this section; and that the review is not already complete. It touches no existing table, so first answers and the guarded protected rows are unchanged. Grading happens on the results page, which already holds the key once the seal lifts. Checked read-only on 2026-11-29: the names are free, `app_role` has `admin`, and the validation accepts a good payload and rejects a bad letter, an outside question, a duplicate, an extra key and a string id against a real RC sitting.
- Player: `?review=1` on an assigned protected session takes fresh blind answers, the same interaction as an ordinary RC review, saved through that command.
- Results: `canRevealRcResults` returns false for an assigned protected session until its review record is complete. The sealed screen offers "Blind review" and nothing else. Manual protected sittings keep today's behaviour.
- Teacher views are unaffected.

**Tests** an assigned RC sitting opens sealed, review answers save without touching first answers, the report opens after review completes, a manual sitting is unchanged, and the writer rejects review writes on a sitting that is not complete or not owned.

**Done when** a dev assigned RC section is sealed after finishing, opens after blind review, and its first answers read back unchanged.

## Walkthrough findings left for a later design pass

The smaller findings stay in the walkthrough README, not this round: blind review layout and full screen, the BR navigator showing only 1 to 15, the two runners' different controls, the 6-second blank start with the clock running, the prediction slider, button colours, the help button covering controls, the BR submit note, "Start over", the difficulty mismatch, and the Testing Centre and Home items 28 to 33. The BR navigator's flag display is the one exception, folded into B3.

## Phase 0 answers (2026-11-29)

Code read at `c49237d4` plus read-only SQL.

- **0.1** **The leak the plan described cannot happen.** Assigned protected sittings are RC only (`isAssignedTimedSection`), and an RC sitting goes straight to "View section report" without reaching `SectionComplete`. PR 1 (#300) still adds the `sealed` guard as a safety net and ships "You missed N". Open question for Joshua: assigned RC reports (`/rc/results/:id`) are not sealed before blind review on either path. The protected LR close (`timed_section_close_v1`) also writes no `assignment_id` or `release_requires_br`, which matters only if assigned LR moves onto it.
- **0.2** `EnhancedBlindReview` receives a `DrillSession` and nothing else. In Drill it is the live session. From the report it is `buildDeferredBrSession`, whose attempts carry `selectedAnswer`, `correct`, `timeMs`, `switchCount` and `answerTrail`. They carry no `flagged` and no `eliminations`, although `SectionQuestionStat` stores both. A sealed row passes no row, so attempts are empty. B3 adds both fields to the deferred session and reads them in the component.
- **0.3** The legacy attempt does get `eliminations` (`Drill.tsx:1884`, from `crossedOff`) and `switchCount` (`:1994`, trail length minus one), and `buildSectionStats` copies both (`sectionHistorySave.ts:118-128`).
- **0.4** `sectionReleaseState(row, record)` in `sectionRelease.ts:29-36` decides it: sealed when `releaseRequiresBr` and blind review is not complete, or when a practice-test run is incomplete. PR 3 and PR 4 call this, not a copy of it.
- **0.5** The legacy RC runner (`src/features/rc/`) writes no `section_history`. It touches only `practice_test_runs`, `question_exposures` and `user_saved_sets`. The event log covers legacy LR and both protected kinds.
- **0.6** The busiest standalone section on record holds 14 switches, 72 cross-offs and 26 visits over 26 questions, about 150 events once picks are added. The 2,000 cap is over ten times that.
- **0.7** `sectionHistory.ts` filters `.eq('mode', 'full-section')` at lines 165, 255 and 324. **A row saved as `training` would vanish from history, not show labelled.** PR 6 changes those three to `.in('mode', ['full-section','training'])` and filters trends by mode. `adaptiveEngine`, `drillIntelligence`, `sectionFreshness`, `firstAnswerSources` and `BreakdownPanel` have no mode filter. `drillHistory` reads `mode` only for display. Every excluding reader needs a new filter.
- **0.8** 40 branches in `Drill.tsx` test `'full-section'`. The saved value is set at `:3345` (the history row's mode), `:3508` (`commitSessionAttempts(…, 'full-section')`) and `:3954` (`attempts.mode`). PR 6 keeps `session.mode` as is and passes `'training'` at those three points only.
- **0.9** **B1's cause is narrower than the walkthrough said.** The analysis stored at close-out is right on both paths. All 6 protected rows with a budget stored a timed analysis, and the 4 truly untimed ones stored "untimed". The wrong line comes from the analysis recomputed after a blind review started from the report. `SectionReportPage.tsx:195-201` calls `saveSectionBlindReview` without `paceMsPerQuestion`, so `paceFromSession` reads the unlimited timer that `buildDeferredBrSession` hardcodes (`sectionWalkAdapter.ts:111-115`). The stored analysis holds `totals.paceMsPerQuestion` on every row, so B1 passes that through. **No schema change.**
- **0.10** **In-flight edits are lost today, and simply un-blocking would still lose them.** `apply` replaces `answersRef` with the server's answers after every checkpoint (`TimedStandaloneSectionRunner.tsx:119`). B4 keeps the edits made since the checkpoint began and lays them over the server's answers in `apply`, leaving the runner dirty so the next checkpoint carries them.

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

The time signals depend on B1. Without it every saved section has no target, and Too slow and Fast guess never fire.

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
