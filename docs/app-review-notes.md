# App Review Notes

Paste the block in §1 into App Store Connect → your build → **App Review
Information → Notes**. Everything after §1 is our own working context, not for
Apple.

The demo account is a purpose-built durable fixture — see §3. Do **not** point
the notes at a `sim_player_*@pickleague.test` account: those live in a
`[SIM]`-prefixed league that our own simulation scripts delete on every run.

---

## 1. Paste-ready notes (1.0.4)

Short version for the 4,000-byte Notes field (3438 bytes; PKL-030, from the
2026-11-15 store plan). Fill the two bracketed spots before pasting. The long
notes this replaced were about 5 times the field's size and had stale facts
(email link instead of a code, a 30-minute automatic check-in); they are in git
history before this commit if a reviewer asks for more detail. Pickle pots and
entry antes are hidden in this build (`PICKLE_POT_ENABLED`), so the notes do
not mention them.

```text
PICKLEAGUE 1.0.4 - NOTES FOR REVIEW

SIGN-IN
Use the demo account in the sign-in fields above. It is already confirmed, does not expire, and is the admin of a populated league ("Alameda Evening League"), so it reaches both player and organizer features. New accounts confirm their email with a code typed into the app.

WHAT IS NEW IN THIS VERSION, AND WHERE
1. New design and a bottom bar: Home, Saved, Play, Discover, Me. Settings > Look offers four Looks.
2. Discover > Places: court map and court pages. Discover > Players: friends, friend requests, search by name.
3. Court check-in: the round Play button, or a court page > Check in. It needs a GPS fix inside the court's boundary, checked on our server, so it cannot be completed away from a court. [The attached screen recording shows it at a real court.]
4. Automatic check-in (background location): star a court first (the star on a court in Discover > Places; at most 3). Then Settings > Check-in automation > Allow, next to "Background location". iOS region monitoring then watches the starred courts and the courts where the player saved a QR code. If the player turns on "Ask me when I'm at other courts" (off by default), the nearest mapped courts are watched too. At most 20 regions in total. Arriving at a starred court sends the court and the time, never coordinates. If the player is still there a minute later, our server checks them in. Other courts only prompt, unless the player turns on "Check me in without asking". "Not here", or leaving within 5 minutes, takes it back. To turn it off: "Check me in when I arrive" > Off. No route is recorded.
5. Planned check-ins, weekly routines, and "On my way" (a push to the friends the player picks): on any court page under Check in.
6. QR wallet: Home > the QR button in the top bar. The saved image stays on the device.
7. Events near you, drills, and event and tournament photo albums (up to 4 photos per person).
8. Court Pass: Home, the line under the greeting. A monthly reward track earned by playing. Nothing in it is for sale.
9. My Place, Achievements, pickle history, and Share my finish (an image is saved only when the player taps Save Image).

NO PURCHASES
"Pickles" are points earned by playing. They cannot be bought or cashed out. Betting on results is switched off in this build. The app has no in-app purchase, no payment SDK, no ad SDK, no third-party analytics and no tracking.

USER CONTENT
Display names, taglines, profile photos, album photos, and private message threads on drill requests. Report and Block are on the "..." button on any player, drill request and thread. Report is on every album photo. Block is mutual and enforced on our server; blocks are listed in Settings > Blocked players. We review reports within 24 hours. Contact: support@pickleague.club

PERMISSIONS (all optional; the app works without them)
- Location, when in use: courts near the player, and confirming a check-in.
- Location, always: only as in item 4.
- Contacts: read on the device. Only the people the player picks are sent, to create an invite.
- Photos: profile picture, album photos, QR code image. Add-only access to save a finish image.
- Notifications: optional.

ACCOUNT DELETION
Settings > Account actions > Delete account. Web: https://pickleague.club/delete-account

DEVICES
Tested on [device name, iOS version]. [One line about iPad: see question 2.]

Privacy policy: https://pickleague.club/privacy
```

---

## 2. Why the pickles paragraph is in there

Guideline 5.3 (gambling) turns on consideration + chance + a **prize of value**.
Two of those three legs have now been removed from the shipping build, in order:

1. The real-world redemption catalogue — physical goods labelled "Worth $X.XX
   online", shipped to an address — was the *prize of value*. Removed
   2026-08-05 (`migration_retire_real_world_redemptions.sql`; see
   [`app-store-golive.md`](app-store-golive.md) §1.5).
2. The wagering feature — staking pickles on a match result or a final standing
   — was the *consideration on a contest outcome*. Gated off 2026-08-20 behind
   `WAGERS_ENABLED` in `mobile/src/lib/features.ts`, which unregisters the wager
   routes entirely, so there is no reachable staking UI at all.

So the paragraph no longer argues a defensible position; it states a plain fact.
Everything in it is verifiable in the build: no payment SDK is bundled,
`shop_items` are cosmetics only, the redemption RPCs are revoked at the database
level, and the wager screens are not registered in the navigator.

Do not soften it into vagueness, and do not claim more than is true. **If
`WAGERS_ENABLED` is ever flipped back on, or redemptions are reinstated, this
paragraph becomes false and must change before the next submission.**

## 3. Demo-account durability — RESOLVED 2026-08-06

The original plan was to point Apple at `sim_player_1@pickleague.test`. That was
unsafe: the only populated league was `[SIM] Toolbox League`, and `cleanup()` in
both `simulations/simulate-flows.ts` and `scripts/seed-fake-players.mjs --delete`
deletes every league matching `like '[SIM]%'`, on entry *and* exit of every run.
A single sim run during the review window would have emptied the reviewer's app —
a rejection that would be near-impossible to reproduce afterwards.

Replaced with a dedicated fixture, seeded by `--qa` mode on the same script:

```bash
node scripts/seed-fake-players.mjs --qa --count 8 \
     --league "Alameda Evening League" --matches 40 --doubles-pct 45 \
     --days 45 --dupr-min 3.0 --dupr-max 4.6
```

`--qa` inverts every sim convention so nothing it creates is reachable by sim
cleanup: emails are `qa_player_<n>@pickleague.club` (not `sim_*`, not
`@pickleague.test`), the league-name guard is inverted to *refuse* a `[SIM]`
prefix, and `--qa --delete` matches the exact league name rather than a pattern.

**Verified isolated** by running both teardowns in `--dry-run`:

| cleanup | accounts | matches | leagues |
| --- | --- | --- | --- |
| SIM mode | 62 sim | 180 | 1 `[SIM]` |
| QA mode  | 8 QA   | 40  | 1 QA |

Neither sees the other's data. Login verified against the live auth endpoint.

What the fixture contained when first seeded: 8 players, `Alameda Evening
League` (8 members, 40 matches over 45 days through the real ELO triggers), 2
seasons with 48 standings snapshots across 6 locked periods, and 2 upcoming
events. It has since been re-seeded larger — **24 members, 100 matches, and one
in-progress tournament** as of 2026-08-21. The review account is league admin
with 23 matches of its own — so unlike the old sim account, "My Matches" is not
empty.

**Closed:** the league now has an in-progress tournament, "Summer Smash MLP",
so the §1 walkthrough demos one. The fixture has also grown since it was first
seeded — 24 members and 100 matches, not the original 8 and 40, and both events
are now scheduled rather than one still open for voting. §1 reflects the
current state; re-check these numbers before each submission, since they move
whenever the fixture is re-seeded.

To rebuild or tear down:

```bash
node scripts/seed-fake-players.mjs --qa --delete --league "Alameda Evening League" --dry-run
```

## 4. Still to fill in elsewhere in App Store Connect

- Age rating questionnaire — answer the contests/gambling questions consistently
  with §1. No real-money gambling, no simulated gambling with purchasable
  currency.
- App Privacy questionnaire — declare email, precise location, contacts, photos,
  push token, and user content. Keep the contacts answer aligned with the
  privacy policy's precise wording. For build 14 also check (privacy.html,
  2026-10-29): Other User Content (planned check-ins, On my way), Product
  Interaction (pickle history, seen tips), and the invite-link records
  (salted network-address hash, 24 hours; App Functionality, not tracking).
- Support URL (required) and Marketing URL (optional).

## 5. Screen recording shot list — 2.1 rejection, 2026-08-12

Apple rejected 1.0.2 (7) on 2026-08-12 under **Guideline 2.1 — Information
Needed**. Nothing is wrong with the binary; they could not tell what the app
does because App Review Information → Notes was empty. Reply in App Store
Connect with the §1 block plus a recording. A new build is not required.

Record on a **physical device on the latest iOS** (not the simulator — Apple
asks for a device capture and can usually tell). iPhone: Settings → Control
Centre → add Screen Recording, then swipe down and tap the record button. Aim
for 3–5 minutes; unhurried, no narration needed.

Apple named four things they specifically want to see. Two of them are the easy
ones to forget, so shoot in this order:

1. **Cold launch.** Start recording on the home screen, then tap the icon. They
   asked for it to "begin with launching the app."
2. **Registration, including the email confirmation.** Sign up as a brand-new
   user with a throwaway email. Do not skip straight to the demo account —
   registration is on their list.

   Shoot the whole loop, not just the form: fill in the fields → tap Create
   Account → the "check your email to confirm" message → switch to Mail on the
   same device → open the confirmation email → tap the link → the browser
   confirms → back to the app → sign in successfully.

   This is not optional padding. Email confirmation is **enforced**: as of
   2026-08-14, zero non-anonymous accounts have ever signed in without a
   confirmed address. A recording that stops at "check your email" shows the
   reviewer a dead end and reads as a broken signup. Note the link opens
   pickleague.club in the browser rather than deep-linking back into the app —
   expected, and called out in §1 so it does not look like a bug.

   Use a throwaway address you can actually receive mail at on the device.
3. **Permission prompts.** Trigger each one on camera: add a venue (location),
   invite to an event (contacts), set a profile picture (photo library), and
   accept the notifications prompt. This is their "sensitive data or device
   capabilities" bullet.
4. **Core loop, signed in as `qa_player_1`.** League → Members → Standings →
   Match History, record a match, then open "Summer Smash MLP" and show the
   bracket.
5. **Pickles.** Show the balance and the cosmetic-only shop. There is no staking
   to film any more — wagering is gated off (§2). If you see a wager control
   anywhere, stop: the build is wrong, not the shot list.
6. **Report and block.** Open another player's profile → "..." → Report, pick a
   reason, send. Then "..." → Block, and show Settings → Blocked players with
   the entry in it. Apple asked about reporting and blocking by name, so film it
   deliberately rather than mentioning it.
7. **Account deletion.** Settings → Delete account, all the way through
   confirmation. Their list explicitly includes deletion flows, and this is the
   single most common cause of a follow-up rejection.

8. **Build 14 additions.** The court arrival flow (§7), then, as the demo
   account: the bottom bar, Discover's four tiles, a court's "Check in"
   options with Plan a check-in for later and Edit plan, On my way, Me -> My
   routine, the pickle history from Home's balance, Achievements, Invite &
   Earn, Share my finish up to the share sheet, and a play session's history
   with Discard.

Nothing to record for paid content: there is no purchase or subscription flow
anywhere in the app.

Use a fresh throwaway account for step 2 and delete it in step 7, so the
recording covers both flows without touching the `qa_player_1` fixture. For
step 6, report and block that same throwaway account from `qa_player_1` (or the
reverse) — never a real player.

### Closed 2026-08-21: report, block, and a moderation queue

This was the open Guideline 1.2 gap, and the likeliest cause of the next
rejection — Apple named "content reporting and blocking mechanisms" in the 2.1
request. It is now built (`migration_moderation_report_block.sql`):

- **Report** — `PlayerModerationMenu` ("..." on any other player) on the
  profile, on a drill request card, and inside a drill message thread. Reasons
  plus an optional note, with a snapshot of what the reporter saw, into
  `content_reports`.
- **Block** — enforced in RLS, not the client. Verified live in a rolled-back
  transaction: after a block neither side can open a drill request or post a
  message (both refused with 42501), existing threads vanish for both, and the
  blocked user cannot read `user_blocks` to discover they were blocked.
  Reversible at Settings → Blocked players.
- **Act within 24h** — Settings → Godmode → Reported Content lists open reports,
  flags any past 24 hours, and offers Dismiss / Remove photo / Remove account.
  Ejection reuses the same purge as self-deletion: auth user gone, profile left
  as `[deleted account]`, other players' matches intact.

Writing the drill message thread into §1 is part of the same correction. The
previous notes said "no chat or direct messaging", which was **wrong** —
`drill_requests.message` and `drill_request_messages` are exactly that. Never
restore that sentence.

## 6. Check-ins confirm the court, and who sees them (pasted into §1 for the 1.0.4 submission)

Phase 1 of [play-sessions-presence.md](play-sessions-presence.md) changes what a check-in
stores, so the §1 location bullets "Coordinates are not stored; a check-in stores only the
court" and "no coordinates stored" stop being true.

- **The store label goes first, with the Phase 1 SQL and OTA, not with the next binary:** the
  OTA is what starts storing fixes (every check-in, including one from the arrival notice's
  Check in button). Re-answer the App Store App Privacy questionnaire before or with that OTA
  (Precise Location: collected, linked to the user, App Functionality); it needs no build.
  Update the Play Data Safety draft at the same time (it only has to be final for the first
  Android release, Phase 2). [`mobile/public/privacy.html`](../mobile/public/privacy.html)
  already says this and goes live when master deploys.
- **The §1 notes text is pasted at the next submission:** replace the **Location (when in
  use)** and **Location (always)** bullets in §1 with the block below, and add the **Court
  presence** bullet after them. (Done. Since 2026-10-20 the block is the build 14 text: §7.)

```text
- Location (when in use): to show pickleball courts near the player when they
  search for a venue, to confirm the court they are at when they check in or
  start a play session there, and to look for the court they are at for check-in prompts.
  A check-in the player makes needs a fresh GPS fix inside the court's
  boundary (checked on our server); there are no manual check-ins. That
  check-in stores the court, the time, and that one fix (coordinates,
  accuracy, distance to the court). While the app is open, and only if
  location is already allowed (it never asks for this), the app reads the
  location about once a minute and sends it to one server function that
  finds a court the player is at, for the "Check in nearby?" prompt (inside
  a court's mapped outline, near a starred court, or near any court if the
  player turns on "Prompt me near other courts", off by default). Those
  coordinates are used for that one lookup and are never stored or logged.
  No route is recorded. Check-ins are deleted after 180 days.
- Location (always), version 1.0.4: only if the player allows it. Pickleague
  asks for "Always" only when the player stars a court, taps Allow in
  Settings -> Check-in automation, accepts the offer on Home's court card, or
  sets up arrival pop-ups in the QR wallet; never on app open. iOS region
  monitoring then watches up to 20 courts: the courts the player starred (at
  most 3) and the courts where they saved a QR code (see QR wallet below).
  Nothing else is watched, and region monitoring itself stores nothing: no
  continuous tracking, no route.
  At a starred court, with "Check me in when I arrive" on (Settings ->
  Check-in automation; on by default, with a switch for each starred court):
  - Arriving shows "At <court>? 🏓 / Checking you in here in a minute." with
    "Check in now" (checks in now when the phone gets a location fix at the
    court; otherwise it confirms the check-in that is on its way) and "Not
    here" (stops it).
  - Still there a minute later, our server checks the player in for 30
    minutes and sends "✅ Checked in at <court>" (Stay 1 more hour / Check
    out). Five minutes before it ends: "Still at <court>?".
  - Leaving within 5 minutes of arriving, or tapping Not here in that time,
    stops or takes back the check-in: it is shown to nobody and counts for
    nothing. That no longer applies once the player confirmed it with Check
    in now or extended it, and Not here after 5 minutes checks them out.
  - Leaving later while still checked in shows "Leaving <court>?" (Check out
    / Stay 1 more hour). Pickleague never checks anyone out on its own; a
    check-in that isn't extended ends after 2 hours.
  - The phone sends only the court and the arrival time, never coordinates.
    An automatic check-in stores no location fix and earns nothing until a
    fix from the phone confirms the player at that court.
  - It starts only after the player has chosen who sees them at the courts
    (the one-time sheet under Court presence below).
  Otherwise (that switch off, a play session running, or that choice not
  made yet) arriving shows "Check in nearby?" with "Check in", which takes
  one location fix as for any check-in. At a court with a saved QR code, the
  notification opens that code. "Notice me at starred courts" set to Off
  stops watching starred courts, and "Show these codes when I arrive" in the
  QR wallet stops the QR pop-ups.
- Court presence: other players see a checked-in player's name only as the
  player allows in Settings -> Privacy -> Who sees me at the courts (default:
  friends and members of closed leagues they share; also Everyone, Friends, or
  Hidden). Everyone else sees an anonymous count, blocked players never see each
  other's name, and a player can pause sharing or hide from specific people. A
  one-time sheet before the first check-in says who will see them. The location
  fix is never shown to anyone.
```

The block above is the same three bullets as §1. Keep the two copies identical. Automatic
check-in at starred courts ships in 1.0.4 (decided 2026-10-19), so the "never checks anyone in on
its own" wording of build 13 is gone from both places: see §7.

## 7. Court arrival: automatic check-in at starred courts (1.0.4 build 14)

Decided by the user 2026-10-19: 1.0.4 was never submitted (TestFlight build 13 only), so no App
Store user ever had the prompt-only arrival alerts. Automatic check-in therefore ships in 1.0.4,
in build 14, with honest permission text and the §1 notes above. There is no 1.0.5 step.
Background: [play-sessions-presence.md](play-sessions-presence.md#court-arrival-automatic-check-in-at-starred-courts-decided-2026-10-19)
and the [API contract](play-sessions-presence-api.md#court-arrival-2026-10-19).

- **Permission strings** (`mobile/app.json`, the `infoPlist` entry and the expo-location plugin
  option, identical in both places; they reach phones only with a native build):
  - Always: "At courts you've starred, Pickleague can check you in automatically when you arrive
    and stay a minute (leave within 5 minutes and it doesn't count). Otherwise it only sends
    check-in prompts. At a court where you saved a QR code, it lets you open that code with one
    tap when you arrive. You can turn this off in Settings."
  - When in use (now also names the once-a-minute scan while the app is open): "Pickleague uses
    your location to show courts near you, to look for a court you're at for check-in prompts,
    and to confirm you're at a court when you check in or start a play session there."
- **App Privacy questionnaire: no change expected.** Precise Location is already declared
  (collected, linked to the user, App Functionality). An automatic check-in stores the court and
  the time, no coordinates; the app-open scan's coordinates are used for one lookup and never
  stored, so by Apple's definition they are not collected. Re-check if either ever changes.
- **Privacy policy:** [`mobile/public/privacy.html`](../mobile/public/privacy.html) describes the
  scan, the starred and QR-wallet courts, automatic check-in, the take-back and no automatic
  check-out. It goes live when master deploys: land it before or with the OTA.
- **Screen recording (build 14):** add the arrival flow to the §5 shot list, at a real court:
  star a court (the "Always" prompt), walk away 200 m+, come back, "At <court>?", "✅ Checked in"
  a minute later, then "Leaving <court>?". Also show Settings -> Check-in automation opened.
  §1 item 11 says the recording shows this, so it must.
- **Order:** server SQL and send-push first, then master + the OTA to runtime 1.0.4 (it reaches
  only TestFlight build 13 phones), then build 14 with these strings and notes, device tests,
  submit.

## 8. Courts: find a court, open its page (on in build 14)

Court discovery (`state/court-discovery-plan.md`) is on for everyone (`COURT_DISCOVERY_ENABLED`),
now inside Discover -> Places, so it is in the build 14 bundle and §1 item 13:

- **Notes (§1):** Discover -> Places lists nearby pickleball courts, nearest first; tapping one
  opens its page (facts, leagues there, who's here, Directions, Share, Check in). Location is
  asked only from "Use my location"; a city search works without it. Signed-in only.
- **Permission strings: no change.** The when-in-use string already says "show courts near you".
- **Screen recording (§5):** Courts list with location allowed, a city search, one court page,
  Directions opening Maps.

## 9. Routines and planned check-ins (on in build 14)

Routine check-ins (`state/routine-checkins-plan.md`, Doggle's routines), one-off planned
check-ins with Edit plan (Drill / Closed group / Open play), plan sharing and On my way are all
on for everyone and in the build 14 bundle (§1 item 14). Friends see a plan only once its owner
shares it (`migration_plan_sharing.sql`; "Share my routine stops automatically" is off by
default). Notes for §1, already folded into item 14:

- **Notes (§1):** add a step: Profile -> "My routine" (also Settings -> Check-in automation ->
  "Manage my routine"). A routine is a starred court, a time, the days, how long you play (30 min
  to 4 h) and, optionally, Closed group / Open play windows. Pickleague plans it for today and
  tomorrow, sends one reminder at its time ("Check in" / "Skip today"), and arriving at that
  court between 30 minutes before and 30 minutes after its time checks you in for as long as you
  planned ("Check me in at my routine courts", on by default, in the same Settings section). A
  check-in can also get a length and windows by hand ("Plan my play"), and "Switch to open play
  now" opens the rest of it to anyone. Friends see a routine's stop only once you confirm it
  from the daily list (or turn on auto-share), and only as Settings -> Privacy -> "Who sees my
  planned check-ins" allows (default Friends; blocked and hidden-from players never do). Other
  players at a court see only "N here · M open to play".
- **Permission strings: no change.** Routines live only at starred courts (the user's decision
  of 2026-10-20), which the "Always" string already names; no new permission, plugin or module.
- **App Privacy questionnaire: no change expected.** A routine stores a court, a time, days, a
  length and windows; an arrival during one stores what any arrival check-in stores (no
  coordinates).
- **Privacy policy:** [`mobile/public/privacy.html`](../mobile/public/privacy.html) has a
  "Planned check-ins and routines" row (what is stored, the Shared / Only you rule, who sees it,
  deleted with the account) and an "On my way" row. Live with master since 2026-10-29.
- **Screen recording (§5):** My routine with one routine (Edit open: court, time, days, How long,
  Closed group / Open play), a friend's profile showing Planned check-ins, the court card's "Plan
  my play" and "Switch to open play now", and the reminder push with its two buttons.
