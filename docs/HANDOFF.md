# Handoff: Study Room Scheduler

## Current status

Live at https://lvrooms.web.app (Lobby TV: https://lvrooms.web.app/tv.html,
Admin: https://lvrooms.web.app/admin/). No plan is active.

Members still book here. The move to lvz.app is built and waits: the January 1,
2027 date was put off on December 23, 2026, and no new date is set. Pull request
#46, which sets the last booking day, stays on hold until a date is chosen.

Latest release, 2026-12-21 Pacific: `c555796` (#44 the handover settings, both
off, and #45 the same cutoff for Admin). All 10 Functions in
[run 50929416638](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/50929416638),
then `hosting:app` in
[run 50931067470](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/50931067470).
Since 2026-11-13 a free slot can be reserved until 20 minutes after it begins (at 10:14 the
10:00 slot is open until 10:20): `startClosed` in `functions/lib/schedule.js`
on the server, `earliestBookableStart` in `public/shared/availability.js` in
the pages and demo. Takeovers and Force overrides never get the grace, so
nobody already in a room is cut back to a time that has passed. The red line
shows the current time, and the member page no longer links to Admin.

## Moving study room booking to lvz.app (built, both settings off)

Two settings in `HANDOVER` in `functions/lib/config.js` hand booking over to
lvz.app. Both are off, and while they are off members see and can do exactly what
they could before. Only Anthony picks the switch day.

| Setting | Off | On | What it does |
|---|---|---|---|
| `lastDay` | `''` | `'2027-01-10'` (a date) | Members cannot make a new reservation for any later day. Admin cannot add reservations, place holds, restore bookings or assign replacement units for later days. The member page shows a banner and keeps later days in view with no open times. |
| `moved` | `false` | `true` | Members cannot make any new reservation. The member page only says "We moved", with the link, plus "My reservations here" for someone who still has one. |

The server enforces the cutoff for rooms, whiteboards and TVs, including special
opening days, Priority and Force override. Admin can add and restore reservations
through the last day. Admin and members can still cancel and end reservations
early. Existing records stay visible as before, including on the lobby TV.

**January 1, 2027 switch, prepared December 22, 2026 (Pacific), then put off.**
PR #46 holds `lastDay: '2026-12-31'`; do not merge it until a switch date is
chosen. If January 1 is chosen, release Functions `ALL` before midnight Pacific
at the end of December 28, since January 1 opens here at 00:00 on December 29.
`SPECIAL_DAYS` is empty, so no later day opens sooner. Set the two dates in
lvz.app only after the cutoff is live; `moved: true` is a separate change on
the switch day. If another date is chosen, update the cutoff and timing.

### The code is released (December 21, 2026 Pacific)

Both parts are live with both settings off: the server can refuse, and the member
page has its banner and "We moved" page. Nothing changed for members.

### Turn a setting on or off

The same three steps each time. No site release is needed.

1. Edit the one line in `HANDOVER` in `functions/lib/config.js` through a pull
   request, and merge it when its checks pass.
2. Run **Firebase backend release (Functions and rules)** on `main`:
   `functions` = `ALL`, `rules` unticked, `confirm` = `RELEASE`. Use `ALL`, or the
   weekly drift check will report the others as different.
3. Open https://lvrooms.web.app and look, without booking. Open pages catch up by
   themselves within about 30 seconds.

For a switch on day T (example: Monday, January 11, 2027):

| When | Change | Example |
|---|---|---|
| By the end of T minus 4 | `lastDay` = the day **before** T | `lastDay: '2027-01-10'`, live before midnight on Thursday, January 7 |
| On T | `moved: true` (leave `lastDay` as it is) | |

- The usual booking window opens day T at midnight at the start of T minus 3.
  Check `SPECIAL_DAYS` for any day T or later that opens sooner. Release
  `lastDay` before the first of those days opens for reservations.
- lvz.app's "first day to book here" must be T itself (`2027-01-11` in the example),
  or a day could be open in both. Both are dates on the Las Vegas clock. See
  [lvzion-official#141](https://github.com/lovelaceaml-hub/lvzion-official/pull/141).
- Once `lastDay` is live, the server refuses Admin adds and restores for T or later.
  Reservations for those days go in lvz.app.
- If `moved` is released late, nothing is double booked: once `lastDay` is over,
  members already cannot book here and the banner says "Book study rooms at
  lvz.app".
- A date typed wrong (`'2027-1-10'`) fails the tests and stops the release.

### Going back to this app

1. Pause booking in lvz.app first, so both never take bookings at once.
2. Release `lastDay: ''` with `moved: true`. This reopens Admin booking while the
   member page still says "We moved".
3. A manager enters lvz.app's bookings for the next 4 days in Admin here and
   checks that the two lists match.
4. Release `moved: false` to reopen member booking here.

Do not use the Firebase console's Hosting Rollback to switch a setting off: the
settings live in Functions, so an older page would offer times the server refuses.

### Undo the code itself

Revert the pull request on `main` and release Functions (`ALL`) as above, then run
**Firebase release (production)**. For the site alone, Rollback in the Firebase
console under Hosting, site `lvrooms`, also works while both settings are off.

## Merged, not released (cleanup of 2026-12-09, merged 2026-12-24)

Hosting and workflow files only: no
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
| 2026-12-21 | #44, #45 | Handover to lvz.app, both settings off (Functions, then Hosting) | [50929416638](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/50929416638), [50931067470](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/50931067470) |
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
- Fast tests run on pull requests and before releases. The browser and Firestore
  emulator suites run only with Anthony's approval for that run. `README.md`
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
- `ops/cloud-shell/backend-deploy-wif.sh` sets up keyless sign-in for this repo
  and two other church apps; the shared identity pool lives in project
  `lv-zion-duties`, so changing that project breaks backend releases here.
  Running the script again is safe.
