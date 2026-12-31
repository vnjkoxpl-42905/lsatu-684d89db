# Live Session checks

Two signed-in people in two separate browsers, on the real app, against a local Postgres running the real migration. Nothing reaches the live project: every other address is blocked.

- `sh build.sh` builds the whole app for the checks. `SMALL=1 sh build.sh` builds only the live pages, in under a minute.
- `node session.mjs` runs a whole session: start, join, answer, show, cards, lost connection, refresh, end, saved record.
- `node edges.mjs [dark]` runs other accounts, a second teacher tab, explanations, keyboard and small windows.
- `node lines/make.mjs` makes `dist/lines/index.html`. Open it on another laptop to compare every line break with this one.
- `node scripts/verification/live-session-db.mjs` (from the repo root) checks the database rules on their own.

Set `SMALL=1` on a check to use the small build. Run one check at a time: they share a port. Needs Postgres 17 (`PG_BIN`) and Playwright (`PLAYWRIGHT_FROM`, `CHROME`).

Live Session is hidden from students by `src/features/live/gate.ts`.
