# SQL Integration Tests (Tier 3)

This directory holds SQL integration tests for the SECURITY DEFINER bracket
functions and triggers — the third tier of the bracket-verification approach
described in [`docs/tournament-formats/bracket-verification.md`](../../docs/tournament-formats/bracket-verification.md).

| Tier | Where                                              | Status   |
|------|----------------------------------------------------|----------|
| 1    | TS unit tests — `mobile/src/lib/__tests__/`        | shipped  |
| 2    | Godmode read-only verification (in app)            | shipped  |
| 3    | SQL function tests — `supabase/tests/` (this dir)  | shipped  |

**How the newer tests run (2026-10 on):** `node supabase/tests/build-<name>-test.mjs` writes a
`<name>_personas.sql`, then `supabase db query --linked -f <that file>` runs it in a rolled-back transaction.
Live bot rehearsals stopped 2026-11-25; new standings checks are rolled-back SQL scenarios (PKL-094).

Each test file inserts synthetic rows, calls the function under test,
asserts via `SELECT`, and then `ROLLBACK`s so the database is left clean.
No CI runner is wired up yet — these are **human-runnable** today.

## What's covered

- `test_generate_playoff_bracket.sql`
  - **Test A:** `generate_playoff_bracket` with `playoff_format='top_4'` and
    4 entrants — asserts one Semifinals round with two matches seeded 1v4
    and 2v3.
  - **Test B1:** `generate_playoff_bracket` with `playoff_format='top_2'`,
    `playoff_third_place` off and 4 entrants — asserts Finals only (seeds 1v2).
  - **Test B2:** the same with `playoff_third_place` on — Finals (1v2) AND a
    Third Place Match (3v4). A 3PM is made only when the flag is on (PKL-045).
- `test_advance_non_mlp_playoff_bracket.sql`
  - **Test C:** `_advance_non_mlp_playoff_bracket` trigger fires when the
    last Semifinal flips to `completed` — asserts a Finals round is created
    with one match populated from the two SF winners.
- `test_advance_non_mlp_playoff_qf.sql`
  - **Test D:** `_advance_non_mlp_playoff_bracket` driven across a full
    Top-8 bracket — completes 4 Quarterfinals and asserts a Semifinals
    round is seeded with the documented outside-in pairing of the QF
    winners (`mo[0]` vs `mo[3]`, `mo[1]` vs `mo[2]`); then completes both
    Semifinals and asserts a single Finals match pairing the two SF
    winners (one champion). Also asserts no 3PM when
    `playoff_third_place` is false.
  - **Test E:** With `playoff_third_place = true` on a `top_4` bracket,
    completing both Semifinals creates BOTH a Finals round (SF winners)
    AND a Third Place Match (`round_type 'third_place_match'`) pairing the
    two SF losers — pinning the toggle behaviour from PR #62 / #69.

- `presence_p1_personas.sql` (+ `build-presence-test.mjs`)
  - Presence Phase 1 (friends at the courts): applies the five
    `migration_presence_p1_*.sql` files and re-runs
    `migration_rls_hardening_2026q3.sql` inside one rolled-back transaction,
    then checks grants, duplicate courts, location-confirmed check-ins,
    sessions, who sees whom (owner, friend, close friend, closed- and
    open-league mates, stranger, blocked both ways, guest, deleted, unclaimed),
    crowd bands, friend requests, favorites, account deletion and retention.
    Phase 1.5 (`validity_personas.sql`, spliced in at `-- @@VALIDITY@@`)
    applies `migration_validity_rules.sql` too and checks the stay proof
    (counted from the arrival fix, End as a check-out), session validity,
    match links, `my_session_validity`, the 1.0.4 check-out and End call
    shapes, the anti-gaming rules (server-stamped match times and
    confirmations, no overlapping sessions, one session per match or drill,
    drills held during the session, `at_court`), and that a broken validity
    refresh never blocks a match, a drill review or an End.
    `refusal_personas.sql` (`-- @@REFUSALS@@`) and `tap_time_personas.sql`
    (`-- @@TAPTIME@@`) are spliced in the same way.
    Court arrival (`court_arrival_personas.sql`, at `-- @@ARRIVALS@@`)
    applies `migration_court_arrival_settings.sql`,
    `migration_court_arrival_queue.sql` and `migration_court_checkin_prompt.sql`,
    then `migration_court_arrival_two_hours.sql` (arrival check-ins last 2 hours),
    after the other files, again after the re-runs of the older files (which
    put older function bodies back), then re-runs the hardening file. It
    checks the queue's answers, check-in after a minute, the take-back within
    5 minutes (and the check-in it reopens elsewhere), Not here, "Still at",
    the expiry push, no rewards without a real fix, the "Check in nearby?"
    prompt and the app-open scan, settings, sign-out and account deletion,
    one player never touching another's arrival, what re-applying the queue
    file repairs after a re-run of `migration_validity_rules.sql`, and that
    every client RPC (the court outline editor's included) is still
    executable after the hardening re-run. Time is moved by backdating rows:
    `now()` is fixed for the whole transaction.
    It cannot be pasted as is: build it first, then run the output.

    ```sh
    node supabase/tests/build-presence-test.mjs /tmp/presence_p1_test.sql
    # from the linked checkout:
    supabase db query --linked -f /tmp/presence_p1_test.sql -o csv
    ```

    The first row is the summary (`SUMMARY: N passed, 0 failed`). The builder
    refuses any input with a top-level `begin;` / `commit;` / `end;` /
    `rollback;`, which would end the transaction early.

- `court_discovery_personas.sql` (+ `build-court-discovery-p1-test.mjs`)
  - Court discovery Phase 1: applies `migration_venue_data_guards.sql` (Phase 0),
    `migration_court_discovery_p1.sql` twice and re-runs
    `migration_rls_hardening_2026q3.sql` inside one rolled-back transaction, then
    checks `list_courts_nearby` and `get_court` on test courts in the open
    Pacific: the Lincoln Park pair is one row, rejected rows and aliases are
    hidden, a sport matches through an alias, blank facts fill from aliases,
    a private league is counted only for its members, `get_court(alias)`
    opens the facility, the refusals (`pl:court.gone`, `pl:request.bad`,
    `pl:auth.signed_out`), keyset paging, anon denied, and that
    `venues_point_geog_idx` serves the prefilter with seq scans off.

    ```sh
    node supabase/tests/build-court-discovery-p1-test.mjs /tmp/court_discovery_p1_test.sql
    supabase db query --linked -f /tmp/court_discovery_p1_test.sql -o csv
    ```

- `hide_test_accounts_personas.sql` (+ `build-hide-test-accounts-test.mjs`)
  - Hide test accounts from discovery: applies
    `migration_hide_test_accounts.sql` twice and re-runs
    `migration_rls_hardening_2026q3.sql` inside one rolled-back transaction,
    then checks the backfill and the new-account marking, grants, that only a
    God mode admin may read or change the switch or a profile's flag (a clear
    `pl:admin.only` refusal for everyone else, the profiles table included),
    and, with the switch off and on, what an ordinary player, a test account
    and the admin find in `discover_players`, `suggest_friends`,
    `court_presence`, `venue_players_here` and `venue_crowd`; friends lists and
    friend requests are unaffected. Build it first, then run the output:

    ```sh
    node supabase/tests/build-hide-test-accounts-test.mjs /tmp/hide_test_accounts_test.sql
    # from the linked checkout:
    supabase db query --linked -f /tmp/hide_test_accounts_test.sql -o csv
    ```

- `checkin_session_personas.sql` (+ `build-checkin-session-test.mjs`)
  - Every check-in starts the play session
    (`migration_checkin_starts_session.sql`): applies it twice and re-runs
    `migration_rls_hardening_2026q3.sql` inside one rolled-back transaction,
    then checks: a check-in by hand and an arrival start a linked session (no extra push); Check out, the expiry job, a check-in or
    an arrival elsewhere end it; a take-back deletes it and reopens the
    session of the check-in it had closed; a "just time it" timer is adopted
    by a check-in, and is unchanged alone (it still stops an arrival); a Start
    right after a check-in takes its session over (no stray one); the app's
    Start with the check-in's id is a replay; a check-in alone stays "not
    said" for open to play; nothing pays pickles or streaks. Review fixes
    (S15-S18): taking back an arrival that ended a running ▶ Play gives the
    Play back; an arrival while a check-in elsewhere has run out (the expiry
    job not run yet) lands; a check-in queued offline that lands after a
    newer Play elsewhere leaves it running; ▶ Play with a fix after a no-fix
    check-in keeps running. The presence and routines builders splice the
    migration in too.

    ```sh
    node supabase/tests/build-checkin-session-test.mjs /tmp/checkin_session_test.sql
    supabase db query --linked -f /tmp/checkin_session_test.sql -o csv
    ```

- `check-replaced-functions.mjs`
  - Run against live right before the court arrival files,
    `migration_hide_test_accounts.sql` or `migration_auto_complete_seasons.sql`
    are applied. Those
    files rewrite live functions from the repo files that last defined
    them; this builds one read-only SQL file that compares each live body
    with that file's and with the replacing file's (whitespace ignored)
    and fails with `DRIFT: ...` on anything else, so a change made on live by
    hand is merged into the replacing file instead of being reverted.

    ```sh
    node supabase/tests/check-replaced-functions.mjs /tmp/replaced_functions_check.sql
    # from the linked checkout; any drift is an error ("DRIFT: ..."):
    supabase db query --linked -f /tmp/replaced_functions_check.sql
    ```

## How to run

### Option 1 — Supabase MCP `execute_sql`

Open the test file, paste the entire `begin; … rollback;` block into the
MCP `execute_sql` call. Each test asserts via `do $$ begin assert (…), 'msg'
end $$;` — assertion failures raise an exception and the entire transaction
rolls back. A clean run prints `ROLLBACK` and no error.

```sh
# pseudo-invocation via the MCP tool
mcp_supabase_execute_sql --sql "$(cat supabase/tests/test_generate_playoff_bracket.sql)"
```

### Option 2 — `psql` against the project database

```sh
# requires a direct Postgres connection string (Supabase → Project Settings → Database)
psql "$DATABASE_URL" -f supabase/tests/test_generate_playoff_bracket.sql
psql "$DATABASE_URL" -f supabase/tests/test_advance_non_mlp_playoff_bracket.sql
```

A passing run looks like:

```
BEGIN
… (NOTICE lines, INSERTs, function output) …
ROLLBACK
```

A failing run prints `ERROR:  Test X: …` and aborts the transaction.

> H2H tiebreaks were removed (PKL-052). Live bodies:
> `generate_playoff_bracket` = `migration_tournament_cancelled_and_singles_alerts.sql`;
> `compute_tournament_final_ranks` = `migration_final_ranks_pool_place.sql` (staged 11-29; until applied,
> `migration_playoff_shared_places.sql`); `_pl_tournament_group_order` = `migration_tournament_tiebreak_admin.sql`.

### Option 3 — Supabase SQL Editor (web)

Paste a single test file into the SQL Editor in the Supabase dashboard and
hit Run. The editor will display the assertion message on failure or report
`ROLLBACK` on success.

## How the tests work

- Every test is wrapped in `begin; … rollback;` so synthetic rows never
  persist.
- Auth + profile rows are required because `tournaments.created_by` and
  `tournament_matches.team*_player*` reference `public.profiles(id)`, which
  in turn references `auth.users(id)`. The tests insert minimal rows into
  `auth.users` (just `id` and `email`); the `on_auth_user_created` trigger
  on `auth.users` populates `public.profiles` automatically.
- Score values respect the `tournament_matches_score_sanity_check`
  constraint added in `migration_audit_fixes_2026q2.sql`: the winning score
  is ≥ 11, the win margin is ≥ 2, and the cap is 50. We use `11-5`.
- Assertions use `do $$ begin assert (…), 'message'; end $$;`. PostgreSQL's
  `ASSERT` raises a generic `assert_failure` exception when the predicate
  is false — that aborts the surrounding transaction and surfaces the
  message in the client.

## Adding more tests

1. Copy one of the existing files as a starting point.
2. Decide what behavior you're pinning down. Good candidates:
   - `generate_playoff_bracket` with `playoff_format='top_8'` (8 entrants,
     4 Quarterfinal matches).
   - `_advance_non_mlp_playoff_bracket` after a Quarterfinals round — the
     trigger should create Semifinals with the standard outside-in
     pairing (`mo[0]` vs `mo[3]`, `mo[1]` vs `mo[2]`).
   - Negative tests: `generate_playoff_bracket` should `raise exception`
     when group-play matches are still pending. Wrap the call in a
     `begin … exception when others then assert …; end` block.
3. Wrap setup + function call + assertions in `begin; … rollback;`.
4. Run via one of the options above and confirm the assertion message
   would surface a real regression.

## Promoting to CI later

This tier is intentionally manual today. If we want to automate it:

- **`pg-tap`** is the standard Postgres testing tool — would let us write
  tests as `select is(...)` / `select ok(...)` and use `pg_prove` as the
  runner. Adopting it is non-trivial (extension install + test runner
  rework) and isn't justified yet.
- A lighter intermediate step is a small GitHub Action that runs each
  `*.sql` file against a Supabase preview branch (created via the
  `mcp_supabase_create_branch` tool) and fails the job if `psql` exits
  non-zero. The current `assert`-based pattern works fine for that — no
  test-framework rewrite required.

Until then, run these tests manually before merging any change to
`migration_generate_playoff_bracket.sql`,
`migration_advance_non_mlp_playoff.sql`, or any other migration that
touches playoff bracket generation or advancement.

- `referral_personas.sql` (+ `build-referral-test.mjs`)
  - Referrals (`migration_referrals.sql`, Doggle parity): applies the
    migration twice and re-runs `migration_rls_hardening_2026q3.sql` inside
    one rolled-back transaction, then checks grants, the claim refusals (self,
    double, 30-day age, guest, unknown, blank, unclaimed), pay-on-claim,
    metadata link at sign-up with pay on confirmation, the guest upgrade path,
    idempotent re-pay, a confirmation that survives a broken payout, the 1/5/10
    milestones, stats, preview, RLS, the column guard, the daily nudge and the
    click purge.

- `profiles_guard_personas.sql` (+ `build-profiles-guard-test.mjs`)
  - Profiles column guard (`migration_profiles_column_guard.sql`): applies
    `migration_referrals.sql` and then the guard twice inside one rolled-back
    transaction, then checks: every column the app writes still saves; every
    other live column (read from the catalog) is refused with
    `pl:profile.server_owned`; another player's row, anon, client inserts and
    deletes are refused; player_location_ratings is read-only for players; and
    the server paths still write (welcome grant, Shop purchase, daily streak,
    match confirm with ratings / counters / first-match bonus, referral payout,
    service_role).

- `cosmetic_equip_personas.sql` (+ `build-cosmetic-equip-test.mjs`)
  - Equip only what you own (`migration_cosmetic_equip_owned.sql`): applies
    the migration twice inside one rolled-back transaction (it does NOT
    re-run `migration_profiles_column_guard.sql` or
    `migration_rls_hardening_2026q3.sql`; the builder refuses unless that
    file's allowlist names `equip_shop_item` and `unequip_cosmetic`), makes
    its own `eq-test-*` Shop items, then checks: attributes and grants; a
    purchase still auto-equips; the owner equips and unequips every category
    through the RPCs (an item retired from the Shop included); a non-owner is
    refused (`pl:shop.not_owned`, naming the item, or the badge for a gated
    one) by the RPC and by a direct UPDATE of each column (bundled edits not
    saved, the avatar pair checked together, server-owned columns still
    `pl:profile.server_owned`); older builds' direct writes of owned items,
    hidden purchases, unchanged values sent back and resets to null still
    save; the rest of the profile stays editable; a gift doesn't equip and the
    recipient can equip it; `pl:shop.not_equippable`, `pl:shop.item_gone`,
    `pl:request.bad`, `pl:auth.signed_out`, anon denied; free items;
    service_role / owner writes; badge-gated Shop items (can't be gifted, an
    old gifted row doesn't unlock one, the badge does, with or without a
    purchase row); and badge cosmetics on a direct UPDATE (an unlockable
    cartoon avatar or badge play tag without the badge is
    `pl:profile.locked`, more tags than slots is `pl:profile.too_many_tags`,
    values already on the profile stay after a badge is taken back).

    ```sh
    node supabase/tests/build-cosmetic-equip-test.mjs /tmp/cosmetic_equip_test.sql
    supabase db query --linked -f /tmp/cosmetic_equip_test.sql -o csv
    ```

- `players_near_personas.sql` (+ `build-players-near-test.mjs`)
  - Players near a search area (`migration_discover_players_near.sql`): applies
    the migration twice inside one rolled-back transaction (it does NOT re-run
    `migration_rls_hardening_2026q3.sql`; the builder refuses unless that
    file's allowlist names `discover_players_near`), then checks: grants and
    attributes, no phone / email column, the signed-out and bad-centre
    refusals; the body reads no starred court, check-in or presence setting;
    who is found by where they play, league home courts ONLY (open leagues; a
    closed league only when the viewer is in it; starred-only, check-in-only
    and checked-in-now players are not found, whatever their presence level;
    expired guest passes, blocks both ways, deleted accounts and the viewer
    left out); the radius and its 50 mi cap; nearest first with the place
    columns (a paused player with nearer stars and check-ins shows only at
    their league court, before and after the pause); drilling only, name /
    @username search with literal `%`; and the God mode test-account switch.

- `search_players_personas.sql` (+ `build-search-players-test.mjs`)
  - Player search by name (`migration_search_players.sql`): splices
    `migration_discover_players_near.sql`, then the migration twice, inside one
    rolled-back transaction (no hardening re-run; the builder refuses unless
    its allowlist names `search_players`), then checks: grants and attributes,
    no phone / email column, the body reads no starred court, check-in or
    presence setting; refusals (signed out, under 2 letters, half a centre);
    everyone matching the name is found, but only discover_players_near's
    players (league home courts) are placed, and first, nearest first; a
    closed league's member, a starred / checked-in-now player and a far
    player are found unplaced; blocks both ways, deleted accounts, the viewer,
    p_exclude and (real people only) placeholders / guests left out; no centre
    places nobody; literal `%` and `\`; @username; the God mode switch.

- `on_my_way_personas.sql` (+ `build-on-my-way-test.mjs`)
  - "On my way" (`migration_on_my_way.sql`): applies the migration twice
    inside one rolled-back transaction (it does NOT re-run
    `migration_rls_hardening_2026q3.sql`; the builder refuses unless that
    file's allowlist names `send_on_my_way`), then checks: grants and
    attributes; the refusals (signed out, ETA outside 1-180, over 50 friends,
    a court that is gone or rejected, an alias of a rejected court); "nobody"
    for non-friends, pending requests, blocks both ways, deleted accounts,
    guest passes and no friends at all, without
    spending the window; the send (alias -> facility, title / body / deep link
    `home/-` / category / push_data / expiry at the ETA, no notifications
    row, pushes only where a phone and the switches allow, everyone counted);
    one send per court per 30 minutes (`recent`, with `sent_at` and
    `retry_at`, a new ETA included); one push per friend per 30 minutes across
    courts (`recent_friends`, `skipped_recent`); sends again after 30 minutes
    (backdated throttle rows); no pick = all friends, starred or not; the ETA wording; the defaults (court
    only: 15 minutes, all friends, a sender with no close friends).

    ```sh
    node supabase/tests/build-on-my-way-test.mjs /tmp/on_my_way_test.sql
    supabase db query --linked -f /tmp/on_my_way_test.sql -o csv
    ```

- `auto_complete_seasons_personas.sql` (+ `build-auto-complete-seasons-test.mjs`)
  - Seasons complete themselves (`migration_auto_complete_seasons.sql`):
    applies the migration twice inside one rolled-back transaction (it does
    NOT re-run `migration_rls_hardening_2026q3.sql`; the builder refuses unless
    that file's allowlist still names `complete_season`), then checks: grants
    and attributes (complete_season keeps its ACL; the helper and the job are
    internal, security definer, search_path ''); one cron job at :08; clients
    and anon cannot run the internals; complete_season's refusals, including
    signed-out and anon callers (both were let through before); the job
    completes a season the day after its end date in the league creator's zone
    (Kiritimati vs Pago Pago), leaves one ending today, one not ended, one with
    a due period unlocked (completed once it locks), an upcoming and a
    completed one; a creator whose stored zone no longer parses (the default
    zone is used, the run goes on); one season failing is rolled back alone
    and retried; final
    standings, the league rating reset, the Season Crown / Silver / Bronze and
    Period Sweeper badges, +150 pickles and the badge notification + push; the
    7-day reset rule: the job resets a season's league ratings only when it
    completes it 7 or fewer days after its end date (7 days: reset; 8 and 30
    days: finals and badges saved, ratings kept), while the admin's button
    resets however late (30 days); a season whose finishers have no league
    rating rows (nothing to reset); a second run does nothing; the admin's
    button still works and the job never completes a season twice. INFO rows
    list the REAL seasons the run would complete (rolled back) and whether
    their reset ran; their ok follows the 7-day rule, and the check behind it
    is itself tested on the test seasons, wrong outcomes included.

    ```sh
    node supabase/tests/build-auto-complete-seasons-test.mjs /tmp/auto_complete_seasons_test.sql
    supabase db query --linked -f /tmp/auto_complete_seasons_test.sql -o csv
    ```

- `pickle_ledger_personas.sql` (+ `build-pickle-ledger-test.mjs`)
  - Pickle history (`migration_pickle_ledger.sql`): applies the migration twice
    and (last) re-runs `migration_rls_hardening_2026q3.sql` inside one
    rolled-back transaction, then checks: that applying it (and again) takes
    no ACCESS EXCLUSIVE lock on a live table; RLS, grants and function attributes; that every
    live function assigning `profiles.pickles` has a label in
    `pickle_ledger_sources`; one "Starting balance" row per profile with
    pickles (none added by the re-run); the rows the REAL functions write and
    their labels, gold flag, kind and source: a Shop purchase, a gifted item, a
    real-world redemption and gift (one item switched on, rolled back), wagers
    placed / cancelled / won, a confirmed match (play streak day 2 in the
    player's zone, first-match bonus, games, new court, badges), the daily
    login, a getting-started step, a referral (both sides plus the Recruiter
    badge), a tournament invite code's subsidy charged and refunded (the
    creator's "Invite subsidy" rows, apart from the registrant's entry), a
    God mode gift (both sides), the welcome pickles; changes from no
    function, caller labels (`pl.pickle_reason` / `_bonus` / `_meta`), a
    malformed one, a ledger that refuses the row (the pickles still move; the
    gap shows in the `balance_after` chain), a profile inserted with pickles;
    who may read and write; `list_pickle_ledger` paging (rows sharing a
    `created_at`), `p_before` alone, the limit clamps and `local_day`;
    `list_pickle_ledger_range` (half-open, the 62-day cap, refusals);
    `my_pickle_today`; that every persona's history adds up to its balance;
    account deletion; grants after the hardening re-run; and an INFO row with
    the cost per change.

    While it runs on live (~5 s) it holds up writes (not reads) to
    `profiles`, `player_shop_purchases`, `redemption_orders` and
    `pickle_pot_contributions`. The hardening re-run's DROP / CREATE POLICY
    holds ACCESS EXCLUSIVE (reads wait too) on `tournament_registrations` and
    `league_members`, which is why it runs last, milliseconds before the
    rollback. INFO rows list both.

    ```sh
    node supabase/tests/build-pickle-ledger-test.mjs /tmp/pickle_ledger_test.sql
    supabase db query --linked -f /tmp/pickle_ledger_test.sql -o csv
    ```

## Every SQL file here (generated 2026-11-29)

- `anon_audit_personas.sql`
- `anon_audit_rest_personas.sql`
- `auto_complete_seasons_personas.sql`
- `checkin_session_personas.sql`
- `closed_league_privacy_personas.sql`
- `cosmetic_equip_personas.sql`
- `court_arrival_personas.sql`
- `court_discovery_p0_personas.sql`
- `court_discovery_personas.sql`
- `court_oneoff_plans_personas.sql`
- `court_outline_engine_personas.sql`
- `court_pass_personas.sql`
- `court_routines_personas.sql`
- `court_schedules_personas.sql`
- `court_star_cap_personas.sql`
- `courts_byes_personas.sql`
- `create_costs_personas.sql`
- `event_tournament_albums_personas.sql`
- `fair_rewards_personas.sql`
- `godmode_anon_revoke_personas.sql`
- `godmode_grant_pickles_personas.sql`
- `group_sessions_personas.sql`
- `guest_votes_personas.sql`
- `hide_test_accounts_personas.sql`
- `my_place_items_check.sql`
- `my_place_personas.sql`
- `on_my_way_personas.sql`
- `other_courts_auto_personas.sql`
- `outside_events_personas.sql`
- `pickle_economy_personas.sql`
- `pickle_ledger_personas.sql`
- `place_stays_personas.sql`
- `plan_options_personas.sql`
- `plan_sharing_personas.sql`
- `play_session_history_personas.sql`
- `players_near_personas.sql`
- `playing_since_personas.sql`
- `plupr_bigger_moves_personas.sql`
- `presence_p1_personas.sql`
- `profiles_guard_personas.sql`
- `referral_personas.sql`
- `refusal_personas.sql`
- `schedule_match_personas.sql`
- `search_players_personas.sql`
- `season_rounds_bonus_personas.sql`
- `seasonal_market_check.sql`
- `seen_prompts_personas.sql`
- `session_drills_personas.sql`
- `shop_reprice_personas.sql`
- `tap_time_personas.sql`
- `test_advance_double_elim_bracket.sql`
- `test_advance_non_mlp_playoff_bracket.sql`
- `test_advance_non_mlp_playoff_qf.sql`
- `test_advance_single_elim_bracket.sql`
- `test_format_match_type_constraint.sql`
- `test_generate_playoff_bracket.sql`
- `test_generate_playoff_bracket_top_n.sql`
- `test_mlp_auto_advance_playoff.sql`
- `test_playoff_top_n_per_pool.sql`
- `tiebreak_admin_personas.sql`
- `tournament_events_personas.sql`
- `tournament_rules_personas.sql`
- `tournament_server_personas.sql`
- `validity_personas.sql`
