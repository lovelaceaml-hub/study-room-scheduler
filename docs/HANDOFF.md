# Handoff: Study Room Scheduler

## Current status

Live at https://lvrooms.web.app (Lobby TV: https://lvrooms.web.app/tv.html,
Admin: https://lvrooms.web.app/admin/). No plan is active.

Latest release, 2026-11-13: pull request #38 (`b49f9aa`). All 10 Functions,
rules untouched, in
[run 43482232299](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43482232299),
then `hosting:app` in
[run 43482741615](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43482741615).
A free slot can be reserved until 20 minutes after it begins (at 10:14 the
10:00 slot is open until 10:20): `startClosed` in `functions/lib/schedule.js`
on the server, `earliestBookableStart` in `public/shared/availability.js` in
the pages and demo. Takeovers and Force overrides never get the grace, so
nobody already in a room is cut back to a time that has passed. The red line
shows the current time, and the member page no longer links to Admin.

## Not yet released (cleanup of 2026-12-09)

Branch `claude/happy-brown-paez16`. Hosting and workflow files only: no
`functions/` or `firestore.rules` change, so no backend release is needed and
the weekly drift check is unaffected.

- **Takeover preview fix** (`public/app/booking-steps.js`). When the reservation
  being taken also held a unit of another kind (a room and a TV), the member was
  told it "will be replaced"; the server only takes the one unit and keeps the
  reservation. The preview now says it "will lose this study room", as the
  server does. New test in `test/app.smoke.mjs`.
- **Preview workflow heading** (`.github/workflows/firebase-preview.yml`). Since
  pull request #33 the member page heading is "Study Rooms" over "LV Zion", but
  the preview check still looked for the old heading, so the next manual
  preview run would have failed. Fixed, and `test/release-check.test.mjs` now
  checks the workflow against `public/index.html`.
- Tests and docs tidied; old plans, run records and the 2026-11-03 review were
  removed (their open items are below).

## Releases

| Date | Pull request | What | Run |
| --- | --- | --- | --- |
| 2026-11-13 | #38 | 20-minute grace, time on the red line (Functions, then Hosting) | [43482232299](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43482232299), [43482741615](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43482741615) |
| 2026-11-13 | #36 | Still page, only the time slot box scrolls | [43479328758](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43479328758) |
| 2026-11-13 | #35 | Thinner top | [43463711439](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43463711439) |
| 2026-11-13 | #33 | New top layout from Anthony's sketch | [43460915584](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43460915584) |
| 2026-11-13 | #31 | Current-time line | [43456983451](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43456983451) |
| 2026-11-11 | #29 | Screen-reader labels, security headers, Firebase browser library 13.2.0, shared page code | [43076646406](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43076646406) |
| 2026-11-04 | | Hosting: My reservations fix | [41904705581](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/41904705581) |
| 2026-11-04 | #25, #26 | First keyless backend release: all 10 Functions, dependency update | [41897349215](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/41897349215) |
| 2026-10-11 | #15 | Hosting release checks a one-day preview first | [38192834347](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/38192834347) |
| 2026-10-11 | #19 | Faster pages, 30-second refresh | [38173543197](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/38173543197) |

Every Hosting release above deployed `hosting:app` only and was checked
read-only afterwards. Since full suites became approval-only (2026-11-04), they
have run only with Anthony's approval:

- 2026-11-04 releases: `npm test` 141 of 141, `test:browser` 77 of 77,
  `test:rules` 2 of 2.
- 2026-11-10, commit `abfa8ca`: `test:browser` 76 of 77. The one failure was a
  test still expecting old label wording; it was corrected and passed when
  rerun by itself. The whole browser suite has not been run since that fix.

The first 2026-11-04 Hosting attempt
([run 41901214042](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/41901214042))
stopped at the preview step: `firebase-tools` 15.34.1 checks that the Hosting
API is on, and the deploy account `gh-hosting-deploy@lvz-rooms` needed
`roles/serviceusage.serviceUsageConsumer`. As of that day the same account in
`lv-zion-duties` and `lv-wm-prayer` lacked it too.

## Decisions

- Member and Admin schedules refresh every 30 seconds; a booking or Admin change
  refreshes at once. Admin pauses while its page is hidden and reloads on return
  if its copy is at least 30 seconds old. The lobby TV refreshes every minute.
- Full test suites run only with Anthony's approval for that run. Pull requests
  get only "Focused checks" (guard self-tests and a syntax check), so a change
  can go live with no booking, page or database test run. `README.md`
  "Releasing" says what an unticked release gives up.
- User-facing review previews are manual and only for visible UI changes. They
  and the one-day release preflight use the live backend: look, never book.
- The member and Admin pages refuse framing; the lobby TV page stays embeddable
  for signage tools.
- The lobby feed `/api/lobby-schedule` sends short public names ("B John") or
  "Reserved", never full names or notes. The LV Zion church display reads it on
  its server and uses only `bookings[].date`, `room`, `start` and `end` and
  `config.resources.room.units[].id` and `name`. It drops each booking's
  `name`, so that TV shows room and time only. Keep the response shape.

## Open items

- **Functions dependencies.** `npm audit --omit=dev` in `functions/` (2026-12-09):
  2 critical (`cross-spawn`, Windows-only; `websocket-driver`, reached through
  the Realtime Database client, which this app does not use) and 7 moderate.
  Fixing them changes `functions/package-lock.json`, which needs a backend
  release and makes the drift check report "different" until then. Do it in its
  own pull request with an approved backend release.
- **Test-only packages** `firebase` 11 and `@firebase/rules-unit-testing` 4 are
  a major version behind.
- **Node 22** (Functions runtime) is deprecated 2027-04-30 and decommissioned
  2027-10-31.
- **Hosting deploy key** `gh-hosting-deploy@lvz-rooms`: rotate by 2027-09-28, or
  move Hosting to keyless sign-in like the backend. The preview workflow can be
  started from any branch and reads that key; a protected GitHub environment
  with required approval on the key would close that.
- **For Anthony to decide:** 20 wrong Admin PINs from anywhere lock Admin for
  everyone for 15 minutes; there is no per-device booking limit (App Check would
  be the fix if abuse happens).
- **Admin notes:** saving a note for a reservation that no longer exists keeps
  an orphan note that cleanup never removes. Admin-only, low.
- **Older-server fallbacks** (`public/admin/admin.js`, `public/admin/session.js`,
  `public/app/text.js`) cover a server without the newest fields during a
  deploy. They can go once a backend release has been live for a while.
- `public/admin/admin.js` is about 925 lines; split it only together with an
  approved browser suite run.
- **Test gaps** (no test found 2026-12-09): saving a note on a reservation that
  does not exist, restoring an ended reservation, the 2,000-record read limit,
  and a failed Admin action leaving the session unextended.
- **For Anthony to confirm:** the "Brother/Sister First Last" names in
  `functions/test` are not real members (replace them with obvious placeholders
  if any are), and the real Admin PIN is not one of the test PINs.
- **Projects index:** check that it has this project's line (that repository
  was not available to check).
- `ops/cloud-shell/backend-deploy-wif.sh` sets up keyless sign-in for this repo
  and two other church apps; the shared identity pool lives in project
  `lv-zion-duties`, so changing that project breaks backend releases here.
  Running the script again is safe.
