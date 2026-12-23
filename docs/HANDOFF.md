# Handoff: Study Room Scheduler

## Current status

The live app is https://lvrooms.web.app. On 2026-10-11, PR
[#15](https://github.com/lovelaceaml-hub/study-room-scheduler/pull/15) merged
as `bf0141d0198e3ca94bc14100138b02b94884759e`. The guarded production
workflow succeeded in
[run 38192834347](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/38192834347).

The Hosting release workflow now deploys a uniquely named one-day preview,
checks the member page, Admin page, lobby TV, and current public schedule before
production, and stops if any check fails. It repeats those read-only checks
after publishing. The production release deployed `hosting:app` only; no
Functions or Firestore rules were deployed, and no booking data was changed.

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

**January 1, 2027 switch, prepared December 22, 2026 (Pacific).** The code release below is done (Functions and
Hosting at `c555796`). `lastDay: '2026-12-31'` waits in a pull request on hold until the go decision. To go,
merge it and release Functions `ALL` before midnight Pacific at the end of Monday, December 28, because
January 1 opens here at 00:00 on December 29. Set the two dates in lvz.app only after this cutoff is live.
`SPECIAL_DAYS` is empty, so no later day opens sooner. `moved: true` is a separate change on January 1.

### Release the code first, once (nothing changes for members)

1. Merge the pull request.
2. GitHub, Actions, **Firebase backend release (Functions and rules)**, Run
   workflow on `main`: `functions` = `ALL`, `rules` unticked, `confirm` =
   `RELEASE`.
3. Then **Firebase release (production)**, Run workflow on `main`.

Both are needed: the first makes the server able to refuse, the second gives the
member page its banner and "We moved" page. Do this well before the switch.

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

## 20-minute grace and time on the red line 2026-11-13

A free slot can be reserved until 20 minutes after it begins (at 10:14 the
10:00 slot is open until 10:20). The server enforces it (`startClosed` in
`functions/lib/schedule.js`) and the member page, Admin form and demo follow it
(`earliestBookableStart` in `public/shared/availability.js`). Takeovers and
Force overrides do not get the grace, so nobody already in a room is cut back
to a time that has passed; End early is unchanged. The red line now shows the
current time on the time column, and the Admin link is gone from the member
page (Admin is still at `/admin/`).

Merged as pull request #38 (`b49f9aa`). Released Functions first, all 10, rules
untouched, in
[run 43482232299](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43482232299),
then `hosting:app` in
[run 43482741615](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43482741615).
Full suites were not ticked. Focused tests: `test/rules.test.mjs` plus
`functions/test/rules.test.js`, `takeover.test.js` and `endpoints.test.js` 88 of
88 (a new test shows the grace never shortens someone in a room),
`test/app.smoke.mjs` 35 of 35, `test/admin.smoke.mjs` 27 of 27. Afterwards,
read-only on the live page at 10:31 AM: "Live", the line read "10:31" and Room 1
offered 10:30 AM. No booking data was changed.

## Still page and scrolling time slots 2026-11-13

The member page no longer scrolls; it fills the screen and only the time slot
box scrolls, with the color key and room names pinned at its top. The Study
rooms / Whiteboards / TVs switch hangs from the header's bottom line with thin
lines between the choices. Time slots are 40px instead of 58px and reservation
text is centered. The date above the schedule is gone (the chosen day card
shows it; screen readers hear it in the schedule's name), the color key
replaced the "Choose an open time" hint, and the Admin link sits at the bottom
of the time slot box. On phones the Reserve button sits below the box instead
of floating over it. Merged as pull request #36 (`ff30de1`) and released with
`hosting:app` only in
[run 43479328758](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43479328758).
`test/app.smoke.mjs` passed 35 of 35 (two tests now scroll the time slot box
instead of the page); the pull request check and the run's checks before and
after publishing passed. Afterwards the live files matched `main`, and at phone
size the live page did not scroll while the time slot box did, read-only.

## Thinner top 2026-11-13

Later the same day the top was made thinner so the schedule starts about 80px
higher on a phone: a smaller top bar, a shorter kind switch, and day cards that
show only the date with "Today" or the weekday beneath (no month). Merged as
pull request #35 (`9df090f`) and released with `hosting:app` only in
[run 43463711439](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43463711439).
`test/app.smoke.mjs` passed 35 of 35; the pull request's focused check and the
run's checks before and after publishing passed. Afterwards the live page files
matched `main` and the live page showed "13 Today, 14 Sat, 15 Sun, 16 Mon" with
"Live" status, read-only.

## New top layout 2026-11-13

The top of the member page follows Anthony's sketch, in the same colors and
fonts: a top bar (app icon, "Study Rooms" over "LV ZION", connection label, and
a round My reservations button showing your initials from your latest
reservation on that device), a full-width Study rooms / Whiteboards / TVs
switch, and slim day cards (weekday, date, month or "Today", a dot on days with
your reservation) in a row with arrows that scroll when the days do not fit.
The "Schedule" heading is gone and the Admin link sits below the schedule.
Merged as pull request #33 (`dbd8fce`) and released with `hosting:app` only in
[run 43460915584](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43460915584).
No Functions, rules or booking data changed. Full suites were not ticked;
`test/app.smoke.mjs` passed 35 of 35 (a new test covers the day arrows) and
`test:release-check` 28 of 28. Afterwards the live page files matched `main`
and the live page showed the new top with "Live" status, read-only.

## Current-time line 2026-11-13

The member schedule shows a red line with a dot at the current time on today's
schedule while the rooms are open; it moves every 20 seconds by the church's
clock and is hidden on other days. Merged as pull request #31 (`34a980d`) and
released with `hosting:app` only in
[run 43456983451](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43456983451).
No Functions, Firestore rules or booking data changed. Full suites were not
ticked; `test/app.smoke.mjs` passed 34 of 34 locally and the run's release
checker, guard self-test and read-only checks before and after publishing
passed. Afterwards the live `main.js` and `app.css` matched `main`.

## Backend release 2026-11-04

All 10 Functions on `main` (`02e04a9`) were released to `lvz-rooms` by the
backend release workflow in
[run 41897349215](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/41897349215).
This is the first successful run of that workflow. It carries the Functions
dependency update (the security advisories in PRs #25 and #26) and the small
tidy-up in `functions/lib/actions.js`.

- **Not released:** Firestore rules (unticked, unchanged) and Hosting. No booking
  or note data was changed.
- **Tests in the run:** `npm test` 141 of 141, `test:rules` 2 of 2, server tests
  again at deploy 105 of 105. Anthony approved these for this run.
- **Checked afterwards, read-only:** the member page, `/admin/`, `/tv.html` and
  `/api/lobby-schedule` returned 200. The drift check in
  [run 41898106422](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/41898106422)
  reported all 10 Functions "same". Signed-in member and Admin actions were not
  exercised.

**Hosting release, same day.** `main` (`02e04a9`) went live with `hosting:app` only
in [run 41904705581](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/41904705581),
which includes the My reservations fix. Tests passed: `npm test` 141 of 141,
`test:browser` 77 of 77, `test:release-check` 28 of 28. The preview and live page
checks passed, and the live `mine.js` and `details.js` now match `main`. Anthony
approved both Hosting runs and their tests.

The first attempt, [run 41901214042](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/41901214042),
stopped at the preview step with nothing published. `firebase-tools` 15.34.1
(2026-10-22) added a check that the Hosting API is on, and the deploy account
`gh-hosting-deploy@lvz-rooms` had only `roles/firebasehosting.admin`, which does
not allow it. Adding `roles/serviceusage.serviceUsageConsumer` was the only change
before the rerun passed. The step sends the tool's error to a file, so the actual
message was never seen; the cause is inferred from the tool's source and that
result.

**Same gap in the other apps:** `gh-hosting-deploy` in `lv-zion-duties` and
`lv-wm-prayer` lacks this permission too, and both repositories use
`firebase-tools@15`. Their next Hosting releases may stop the same way.

**Keyless setup is finished.** `ops/cloud-shell/backend-deploy-wif.sh` was run on
2026-11-04 and this repository has its four variables, so the weekly drift check
now really compares. Before this it passed each week without checking anything.
The script can stop with "Service account ... does not exist" just after creating
an account, because Google needs a moment to catch up; running it again is safe.
It also changed the image cleanup in `lv-zion-duties` from 3 days to 1 day. The
identities for `worship-duty-app` and `morning-prayer-app` exist, but those
repositories do not have their variables yet, so nothing can use them.

## Improvements 2026-11-10 (live since 2026-11-11)

Merged as pull request #29 (`0e6d092`) and released with `hosting:app` only in
[run 43076646406](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/43076646406)
on 2026-11-11. No Functions or Firestore rules were deployed and no booking data
was changed. The full test suites were not ticked for this run; the release
checker, the guard self-test and the read-only page checks before and after
publishing all passed. Checked afterwards, read-only: the member page, `/admin/`,
`/tv.html` and `/api/lobby-schedule` returned 200, the live files match `main`
(including the Firebase 13.2.0 line and the new split files), and the new
headers are served (the member page refuses framing, the TV page does not).
Signed-in member and Admin actions were not exercised on the live site.

- **User manual:** new "Priority and Force override" section.
- **Screen-reader labels:** schedule blocks and time buttons now read out the
  words they show, in the same order ("B John, yours, Other, Room 1, ..."). The
  accessibility checker hold is lifted (`@axe-core/playwright` `^4.14.0`).
- **Security headers:** every file is sent with `X-Content-Type-Options` and
  `Referrer-Policy`; the member page can no longer be shown inside another site,
  like Admin. The lobby TV page is left embeddable on purpose, in case a
  signage tool shows it in a frame.
- **Firebase browser library:** 10.12.2 to 13.2.0 (`public/shared/firebase.js`).
  Checked on a local copy against the live schedule, read-only: the page loaded
  "Live" and the device kept the same anonymous identity across the change, so
  My reservations stays tied to each device.
- **Shared code:** status words are in `public/shared/labels.js`; the summary
  list, the connection banner and the "disabled" rule the sheets repeated are
  in `public/app/parts.js`.
- **Split files:** the booking sheet's markup moved to
  `public/app/booking-steps.js`; the Admin page's record helpers moved to
  `public/admin/records.js`. `admin.js` is still about 925 lines: the rest
  shares page state, and splitting it further should come with a full browser
  test run.
- **Pull requests:** #24 (preconnect) merged; draft #23 closed, replaced by #28.

**Checked:** every file parses, `test/rules.test.mjs` 19 of 19, and a demo-mode
walk through booking, My reservations and the Admin lock screen in a browser
with no page errors. **Browser suite:** Anthony approved one run of `npm run test:browser` on
2026-11-10. On commit `abfa8ca` it passed 76 of 77; the one failure was a test
still expecting the old label wording. That test was corrected and passed when
rerun by itself. The whole suite has not been run again since that fix.

## Full test suites need approval (2026-11-04)

No full test suite starts by itself any more. "Tests", both release workflows and
"Firebase preview" run them only when `full_suite_approved` is ticked, and it is
off by default. The Functions deploy hook in `firebase.json`, which used to run the
server tests on every deploy, is now a syntax check. Pull requests get only "Focused
checks": the guard self-test, the backend guard test and a JavaScript syntax check.

So a change can reach `main`, and go live, with no booking, page or database test
having run. Ask Anthony to approve the suites before a backend release in
particular; `README.md` "Releasing" says what an unticked release gives up.

## Live surfaces

- Reservations: https://lvrooms.web.app
- Lobby TV: https://lvrooms.web.app/tv.html
- Admin: https://lvrooms.web.app/admin/

The release preflight URL was
https://lvrooms--release-check-38192834347-85g4u1i3.web.app. It is an
automatically expiring one-day channel. The seven-day PR review preview was
deleted after the release. Future user-facing review previews are manual-only
and require an explicit confirmation that a visible UI change needs review.
The deleted review preview and the required one-day automated preflight use
the live backend, so never book or edit reservations from either.

## Decisions

- Member and Admin automatic schedule refreshes are 30 seconds apart instead
  of 15 seconds. User actions still trigger immediate refreshes.
- Admin polling pauses while its page is hidden. When the page becomes visible,
  it reloads immediately if the displayed schedule is at least 30 seconds old.
- The Admin session deadline update only repaints the deadline; it does not
  fetch schedule or note data.
- Release mode was full replacement, Hosting only. No banner or opt-in switch
  is part of the release.
- The one-day Hosting channel is used only for read-only preflight and expires
  automatically.
- User-facing review previews are manually launched only for visible UI
  changes; a non-visual fix goes through the normal production release without
  publishing a review preview.

## Verification

The latest plan (complete; no plan is active now) and its `## Build log` are in
[`PLAN-19-hosting-release-preflight.md`](PLAN-19-hosting-release-preflight.md).
The completion record is
[`runs/plan-19-hosting-release-preflight/INDEX.md`](runs/plan-19-hosting-release-preflight/INDEX.md).
The performance release record is
[`RETRO-performance-2026-10.md`](RETRO-performance-2026-10.md). Repository
verification commands and release boundaries are in [`AGENTS.md`](../AGENTS.md).

The real preflight passed before production: the three pages and current lobby
schedule API were valid, and the headless browser reported no uncaught page
errors. The post-release check passed the same way. In both checks, the
read-only guard blocked an anonymous sign-up POST before sending it. The live
member, Admin, and TV pages also returned HTTP 200 after release.

That record covers the 2026-10-11 Hosting release. For what is still open, see
"Backend release 2026-11-04" above.

## Review 2026-11-03

A whole-repo review is in [`reviews/2026-11-03-review.md`](reviews/2026-11-03-review.md):
ranked refactor ideas, dependency status, and decisions left for Anthony. Its
pull request updated dependencies; the Functions part went live in the backend
release of 2026-11-04.
