# Live Session checks

Two signed-in people in two separate browsers, on the real app, against a local Postgres running the real migration. Nothing reaches the live project: every other address is blocked.

- `sh build.sh` builds the whole app for the checks. `SMALL=1 sh build.sh` builds only the live pages, in under a minute.
- `node session.mjs` runs a whole session: start, join, answer, show, cards, lost connection, refresh, end, saved record.
- `node draw.mjs [dark]` draws from both sides in windows of different sizes: every tool, undo, erasing, pointing, the spotlight, a lost connection, a refresh, the saved page. `NO_INK=1` runs it without migration 0063.
- `PART=draw node board.mjs [dark]` draws on the whiteboard from both sides: pen, writing, undo, erasing, following his view, templates. `PART=keep` is a lost connection, a refresh and cards. `PART=after` is the saved board once the session ends, and the whiteboard page it opens on. `PART=alone` is a board with no question open. `NO_BOARD=1` runs it without migration 0064.
- `PART=teach node rc.mjs [dark]` teaches a whole Reading Comprehension passage: every question, the passage clock, the answer, the saved record. `PART=marks` is every tool on a long passage, scrolled, larger, narrow and offline. `PART=pair` is a comparative passage with the cards and the whiteboard.
- `node edges.mjs [dark]` runs other accounts, a second teacher tab, explanations, keyboard and small windows.
- `node refine.mjs [dark]` tests the saved line-up, prior practice, two teacher tabs, shared reading, a late answer, private notes, separate examples, a disconnected End, the student record and a draft recap. Run with the full app for the direct My Work check.
- `OUT=after node tour.mjs [dark]` captures both sides of the lesson. Point `SHOTS` at a private local directory for screenshots.
- `node scripts/verification/session-safety-db.mjs` from the repo root tests the separate `drizzle/proposals/0065_live_session_safety.sql` against a disposable local database. The proposal stays outside the migration path. Account history stays off in `studentHistoryStore.ts` pending separate approval.
- `node lines/make.mjs` makes `dist/lines/index.html`. Open it on another laptop to compare every line break with this one.
- `node scripts/verification/live-session-db.mjs` (from the repo root) checks the database rules on their own.

Set `SMALL=1` on a check to use the small build. Checks share ports, so give each its own `SLOT=1`, `SLOT=2` to run two at once. Needs Postgres 17 (`PG_BIN`) and Playwright (`PLAYWRIGHT_FROM`, `CHROME`).

Live Session is hidden from students by `src/features/live/gate.ts`.
