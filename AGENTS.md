# Study Room Scheduler

Shared defaults: `~/.claude/INSTRUCTIONS.md`

## Verification

Prefer focused tests tied to the change. Use the suite when it serves the requested work. For GitHub workflows that still expose `full_suite_approved`, use the request or approval already given for the run.

- `npm test`
- `npm run test:browser`
- With Temurin installed at `$HOME/tools/jdk`: set
  `JAVA_HOME="$HOME/tools/jdk/Contents/Home"` and put `$JAVA_HOME/bin` on `PATH`,
  then run `npm_config_cache=/tmp/npm-cache npm run test:rules`.
- `npm run test:release-check`
- `bash .github/scripts/deploy-guard.sh --self-test`

Browser tests use fictional data and a fake backend, keeping production reservations untouched.

## Technical notes and conventions

- Production is `https://lvrooms.web.app`, Firebase project `lvz-rooms`.
- Prefer feature branches over direct edits on `main`. The Firebase preview workflow is
  manual-only for visible UI reviews; previews point at the live database and Functions, so
  use them for read-only inspection. The production workflow includes a one-day automated
  read-only preflight.
- Production Hosting releases run through the GitHub workflow on `main` scoped to
  `hosting:app` (preferred over bare `firebase deploy`). Functions and Firestore rules have
  separate release procedures in `README.md`.
- Keep the Admin PIN and other credentials in Firebase Secret Manager rather than files,
  logs, chat, or source control.
- Live reservations and private notes are real member data; use test fixtures or read-only
  live checks for verification.
