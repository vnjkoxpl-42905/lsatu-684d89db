# Blind review recommendations respect the seal

Date: 2026-11-29
Status: accepted in interview with Joshua. Not yet built. Plan: `plans/section-flow-7sage-round2.md`, PR 3.

7Sage points students at the questions worth revisiting in blind review. It recommends the misses and mixes in a few correct questions so a recommendation does not give the answer away. LSAT U's blind review started blank and walked every question. The comment at `Drill.tsx:4043` held back correctness-based marks because they would leak.

We now recommend questions, and the source depends on the seal. On a sealed (assigned) section only behaviour counts: blank, down to two, two or more changes, flagged, too slow (over 1.5× the target) and fast guess (under 25%). Nothing about correctness is used, so principle 5 of the earlier plan holds. On an unassigned section every miss is also recommended, plus 0 to 2 correct questions chosen by a seed taken from the history id. A miss or a mixed-in correct question with no behaviour signal reads "Worth a second look", so the two cannot be told apart.

Recommendations are computed in the browser from fields both paths already save, with fixed rules and no student settings. The browser already holds the answer key for a finished section, so client-side computation reveals nothing new. It needs no schema change and gives the same result on every reload.

In RC, time is measured against the student's own median in the section, because passage reading lands on whichever question is on screen. The first question of each passage never counts as too slow.

Practice-test sections are not covered. They use a separate review surface.
