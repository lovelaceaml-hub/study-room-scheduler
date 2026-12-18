# LV Zion Study Rooms

Members reserve study rooms, whiteboards and TVs; the lobby TV shows the day's rooms.

## Quick links

- **Website:** [Reservations](https://lvrooms.web.app), [Lobby TV](https://lvrooms.web.app/tv.html), [Admin](https://lvrooms.web.app/admin/). Add `?demo=1` to the app or TV address for made-up data.
- **Status:** Live. Latest release 2026-11-13 (20-minute grace for free slots, time on the red line); see the handoff.
- **Docs:** [Handoff](docs/HANDOFF.md) (status, releases, open items), [Member guide](docs/USER-MANUAL.md).
- **Repo:** https://github.com/lovelaceaml-hub/study-room-scheduler

Schedule views refresh every 30 seconds while open. Booking and Admin changes
refresh immediately. Admin pauses automatic refresh while the page is hidden,
then catches up when it becomes visible again. The lobby TV refreshes every
minute.

## How it works

- Members book any day of the week from today through the next three days, on a
  30-minute grid from 10:00 AM to 11:00 PM, around service times. A free slot can still be
  reserved until 20 minutes after it begins (at 11:10 the 11:00 slot is open; at 11:20 the
  earliest start is 11:30); a takeover never gets this grace. A reservation is confirmed
  right away.
- Contact and New Member reservations have priority. When every unit is taken, a Contact
  reservation can take a unit held by New Member or Other reservations, and New Member can
  take one held by Other, always from the lowest priority first (a unit held only by Other
  before one with a New Member reservation). Admin holds are never taken. The member sees
  exactly what will happen before confirming. If the displaced reservation began earlier, it
  now ends when the priority one starts, so a reservation already in use is never moved;
  otherwise it moves to another free unit, or is replaced if none is free. My reservations
  tells them which. Cancelling the priority reservation later does not bring the other back.
- Force override is for a reservation the person no longer needs but left in place. Any
  member can use it on any member reservation, whatever its purpose: the time lists offer
  taken times after the Force override button, and someone's reservation on the schedule has
  a Force override button of its own. The member sees exactly who is affected and must
  confirm a warning step before anything changes. The same rules as a priority takeover
  then apply (shortened if it began earlier, otherwise moved or replaced), Admin holds are
  never taken, and the other person is told in My reservations that it was a Force override.
- Until a reservation ends, its device can cancel it or end it early; End early offers only
  times that have not passed.
- Each browser signs in anonymously, so My reservations shows what was booked on that device.
- The schedule shows a short public name ("Brother John Smith" becomes "B John"; a last
  initial is added when two people with the same first name are booked the same day) and
  the contact name, member name or purpose. The lobby TV shows only the short name, or
  "Reserved" for an Admin hold.
- Admin (PIN-protected; it locks again after 20 minutes without a change) sees full names,
  adds reservations or holds on the same days members can book, cancels, ends early,
  restores, gives a reservation a new unit when a priority reservation took one, keeps
  private notes and removes records older than 8 weeks. The day's list can be searched by
  name, contact or member, purpose and unit, and "Hide cancelled" (remembered on that
  device) hides cancelled reservations.

## Changing the rules

Everything about when and what can be booked is in `functions/lib/config.js`: hours,
the booking window, service times per weekday, one-off special days, rooms and equipment,
purposes and priority, and limits. The app, Admin and TV read these rules from the server, so
a change there plus a Functions deploy is the whole change. The sample rules in
`public/shared/demo.js` must match; `npm test` fails if they don't, and it also checks that
config.js itself makes sense (real dates, services on the grid, and so on).

`HANDOVER` in the same file moves booking to lvz.app. It sets the last day for new and
restored reservations here, and controls the member "We moved" page. Both are off; [the handoff](docs/HANDOFF.md#moving-study-room-booking-to-lvzapp-built-both-settings-off)
says how to switch each on and off. The sample rules do not need a copy.

## Code

```
public/            the website (Firebase Hosting)
  index.html       member app
  app/             member app: main.js (schedule), booking.js and booking-steps.js (the booking
                   sheet and what each step shows), details.js, mine.js, handover.js (the move
                   to lvz.app), sheet.js (the sheet itself), parts.js (markup the sheets share),
                   text.js (labels and sentences), icons.js, announce.js (screen-reader messages),
                   store.js (data), demo-backend.js (stands in for the server with ?demo=1)
  admin/           Admin page: admin.js, records.js (what it reads from each reservation),
                   session.js (PIN, lock and session timing)
  tv.html, tv/     lobby TV: tv.js, status.js (each room's "In use", "Free until" line)
  shared/          code and styles the pages share: availability.js (the browser's copy of
                   the booking rules), firebase.js (the connection), format.js, dom.js,
                   labels.js, demo.js (the sample schedule)
  sw.js            offline support
functions/         Cloud Functions
  index.js         the endpoints
  lib/config.js    the rules
  lib/             schedule.js (dates), bookings.js (booking rules), actions.js (database
                   changes), views.js (what each page may see), guard.js (sign-in, limits, PIN),
                   names.js (public names), config-check.js (refuses a config.js with mistakes)
  test/            server tests, with an in-memory Firestore
test/              browser/server agreement tests and browser tests
firestore.rules    browsers cannot read or write the database directly
firebase.json      Hosting; /api/lobby-schedule is the lobby TV's schedule (the
                   publicLobbySchedule function), cached by the Hosting CDN for a minute.
                   It sends short names only. The LV Zion church display also reads it
                   (date, room, start, end and the room names) and drops each booking's
                   name, so that TV shows room and time only. Keep its shape
legacy/            the old address, which redirects here
```

Plain JavaScript, HTML and CSS; no build step. Firestore holds `bookings`,
`privateBookingNotes`, `adminSessions` and `adminRateLimits`. The Admin PIN is the Secret
Manager secret `STUDY_ROOM_ADMIN_PIN`.

## Tests

```sh
npm ci && npm ci --prefix functions
npm_config_cache=/tmp/npm-cache npx playwright install chromium
npm test               # rules, database actions, endpoints, and browser/server agreement
npm run test:browser   # app, Admin and TV in a real browser with a fake backend
npm run test:rules     # browsers cannot read or write the database (Firestore emulator, needs Java)
npm run test:release-check                  # the read-only release checker, against local fixtures
bash .github/scripts/deploy-guard.sh --self-test   # the deploy guard refuses forbidden targets
```

The tests never reach the live project. Database tests use an in-memory Firestore that runs
transactions one at a time (Firestore's transactions behave as if they did), so they also
check that two people can never get the same unit. Tests that depend on the date run on a
fixed clock (the browser tests on Saturday, October 3, 2026, 9:00 AM in Los Angeles; the
server tests on the Thursday before), so they pass on any day and at any hour.

The fast tests (`npm test` and the release checker: rules, booking and database actions,
endpoints) run by themselves in the **Tests** workflow on every pull request and every push
to `main`. Every release and preview runs `npm test`; the site release also runs the release
checker. The slow suites (the browser tests and the Firestore rules on the emulator) run only
with Anthony's approval for that exact run: Actions tab, **Tests**, Run workflow, tick
`full_suite_approved`.

**Focused checks** also runs on pull requests that change more than documents: the
deploy-guard self-test, the backend guard test and a syntax check of every JavaScript file.

## Looking at live data

`npm run reservations` lists reservations from today on, as members see them; add
`-- --full` for full names and private notes. It reads through the service account
`claude-reader@lvz-rooms`, which can only read the database, using your gcloud sign-in
(no key file).

## Releasing

All three workflows below have a `full_suite_approved` box, off by default. Tick it only when
Anthony approved the slow suite for that run; a request to release is not that approval. When
ticked, the browser suite (site and preview) or emulator suite (backend) must pass before
anything is published. When unticked, the run's summary says that suite was not run.

What an unticked release gives up:

- **Site release:** the app, Admin and TV pages are not tested by using them in a browser.
  The fast tests, deploy guard, release checker and read-only preview and live checks still run.
  A bad release can be rolled back in the Firebase console.
- **Backend release:** a rules release gets no emulator check that browsers stay locked out of
  the database. The fast tests and deploy guard still run. There is no preview and no one-click
  undo, so a bad Function reaches members at once.

The **Firebase preview** workflow is manual-only. Run it when a visible UI
change needs a user-facing review. Its preview lasts seven days and uses the
live database and Functions, so look but do not book. For changes without a
visible UI change, skip this review preview and use the normal production
release workflow. Its required one-day read-only preflight still runs before
the production deploy.

When `functions/` or `firestore.rules` changed, release them first with the
**"Firebase backend release (Functions and rules)"** workflow on `main` (Actions tab, Run
workflow; only when Anthony says to release):

- `functions`: `NONE`, `ALL`, or names separated by commas, for example
  `publicLobbySchedule,memberSubmitBooking`. Only names in `.github/functions-pinned.txt`
  are accepted, and each is deployed by name, so CI never deletes a function.
- `rules`: tick to also release `firestore.rules`.
- `confirm`: type `RELEASE`.
- `full_suite_approved`: tick only when Anthony approved the emulator tests for this run.

It always runs `npm test` first, and the rules emulator tests too when ticked. It then signs in
to Google without a key
(Workload Identity Federation: Google gives the token only to that workflow file, started by
hand, on `main`) and deploys through `.github/scripts/deploy-guard.sh`. A first run with
`functions=NONE` and rules unticked only proves the sign-in. When `publicLobbySchedule`
changed, release it before the site (the lobby TV path `/api/lobby-schedule` points at it).
The weekly "Functions drift check" compares the live Functions with `main` (read-only).
One-time setup: Anthony runs `ops/cloud-shell/backend-deploy-wif.sh` in Google Cloud Shell; it
creates the keyless identities and prints the repository variables both workflows read.

Without GitHub (for example from Google Cloud Shell), deploy Functions **by name only**, never
a bare `--only functions`:

```sh
npm ci --prefix functions
npm_config_cache=/tmp/npm-cache npx firebase-tools@15 deploy --project lvz-rooms --only functions:memberSchedule,functions:memberSubmitBooking,functions:memberCancelBooking,functions:memberEndBookingEarly,functions:publicLobbySchedule,functions:adminStartSession,functions:adminEndSession,functions:adminSchedule,functions:adminBookingAction,functions:adminNoteAction
```

A Functions deploy only checks that `functions/index.js` parses; it does not run the tests. With
Anthony's approval for that run, use `npm --prefix functions test` first. Firestore rules:
`npm_config_cache=/tmp/npm-cache npx firebase-tools@15 deploy --only firestore:rules --project lvz-rooms`.

Then release the site: run the "Firebase release (production)" workflow on `main` in GitHub
Actions (Hosting only; `full_suite_approved` as above). Before publishing, the workflow deploys a
one-day preview channel and
runs the same GET/HEAD-only page and lobby-schedule checks against it. A failed preflight stops
the production deployment. After publishing, it repeats the check against the live URL; the
temporary preview expires automatically.

To undo: Functions have no one-click rollback (revert on `main`, release again); Firestore
rules: Firebase console, Firestore, Rules, history.
To undo a site release, use Rollback in the Firebase console under Hosting, site `lvrooms`.
The GitHub deploy key (service account `gh-hosting-deploy@lvz-rooms`) should be rotated by
September 28, 2027.
