// Build-time feature flags.
//
// A flag here is for work that is MERGED but not SHIPPABLE - the code stays
// on master so it does not rot on a branch, while every user-visible entry
// point stays dark until the flag flips.
//
// PREVIEW: EXPO_PUBLIC_FEATURE_PREVIEW=1 in the environment of a LOCAL dev
// server (state/preview-web.ps1) turns on the features below that are built
// but not yet released, to try them before flipping them for everyone. It is
// never set in mobile/.env, on Vercel or in EAS, so shipped bundles keep each
// flag exactly as written.
const PREVIEW = process.env.EXPO_PUBLIC_FEATURE_PREVIEW === '1';

/**
 * Pickle wagering (bet earned pickles on match outcomes, exact scores, and
 * tournament finishes).
 *
 * OFF since 2026-08-16, for App Store review. The UI merged ahead of its
 * backend: every wager RPC the client calls is absent from the production
 * database - `calculate_wager_odds`, `place_wager`, `cancel_wager`,
 * `get_league_wager_totals`, `get_tournament_wager_totals`, `list_my_wagers`,
 * `get_player_wagers` all return PGRST202 (verified 2026-08-16). Only the
 * `wagers` table exists. So the flows fail at the point of use, and the
 * member lists fired failing lookups on mount.
 *
 * Two reasons this must stay OFF until the backend lands AND the store
 * position is decided:
 *   1. Guideline 2.1 - a reviewer who opens any wager flow hits a missing
 *      function. That reads as an unfinished app.
 *   2. Guideline 5.3 + age rating - wagering is a gambling-adjacent
 *      feature. The App Store listing declares a 4+ rating with no
 *      gambling, and Apple's rating questionnaire asks about simulated
 *      gambling explicitly. Turning this on means revisiting that
 *      declaration, virtual currency or not.
 *
 * To re-enable: ship the RPCs, flip this to true, re-answer the age-rating
 * questionnaire, and re-check the store copy (marketing-studio
 * apps/pickleague/app.yaml lists wagering under doNotMarket).
 */
export const WAGERS_ENABLED = false;

/**
 * Pickle pots (PKL-030, Brian 2026-11-15: "don't mention antes, and we can
 * hide antes if need be for this build"). Off: no "Pickle Pot", "Entry Ante"
 * or "Payout Structure" when creating or editing a tournament, no Pot section
 * on a tournament or season, and no pickle subsidy on tournament invite codes.
 * The server side is unchanged. With the flag off, the ante chip, the You card's
 * ante/pot lines and the Tournaments Entry filter are hidden too (19862ee); an
 * ante already set on a tournament is still charged.
 *
 * To re-enable: flip to true in a build whose App Review notes describe the
 * entry ante and pot.
 */
export const PICKLE_POT_ENABLED = false;

/**
 * Court Pass "Premium track coming soon" row (PKL-030: hidden in the store
 * build; App Review 2.1(a) treats "coming soon" as unfinished). Off: the
 * premium lane and its row don't show. Flip to true when premium is real.
 */
export const COURT_PASS_PREMIUM_ROW_ENABLED = false;

/**
 * Friends at the courts (docs/play-sessions-presence.md, Phase 1): the Friends
 * screen, friend requests, FriendButton / FriendsLink, Home "Friends at the
 * courts", the crowd line, the Notifications "Friends" chip, the "Friend
 * requests" push switch and friend push routes.
 *
 * ON since 2026-10-20, by OTA. Its precondition held: the presence Phase 1
 * SQL is live (applied 2026-10-16) and the rolled-back persona suite
 * (supabase/tests/presence_p1_personas.sql, with the court arrival personas)
 * passed 817/817 against the live DB on 2026-10-20. Every RPC behind it
 * (friend writes and reads, friends_at_courts, court_presence, venue_crowd)
 * is granted to authenticated and in the migration_rls_hardening_2026q3
 * allowlist. To turn it off again, flip this back: the screen unregisters and
 * every surface renders nothing, with no fetches.
 *
 * NOT behind this flag (they ship together, so a player is never shown at a
 * court without the means to control it): location-confirmed check-ins and
 * session check-ins, the one-time consent sheet, Settings > Privacy "Who sees
 * me at the courts" / "Hidden from", Pause sharing, and "Hide my presence" on
 * a player's ⋯ menu. The court star has its own flag (below).
 */
export const FRIENDS_AT_COURTS_ENABLED = true;

/**
 * The court star (☆ / ★, up to 3 courts), on its own flag since court arrival
 * (state/court-arrival-decisions.md, D4): starred courts are where Pickleague
 * checks you in when you arrive, so the star shows now on Home's court card
 * and in Settings > Check-in automation, whatever the friends flag above says.
 * Home's "Friends at the courts" list shows its star only when that section
 * shows.
 */
export const COURT_STARS_ENABLED = true;

/**
 * Court discovery, Phase 1 (state/court-discovery-plan.md): the Courts list
 * (nearby courts, nearest first, with a name filter) and each court's page
 * (facts, leagues, who's here, Directions, Share, Check in). Gates the
 * Courts / CourtDetail screens, their routes and links (pickleague.club/courts,
 * /courts/<encoded id>) and every entry point together: Home's Discover tile
 * (first in the quick row) and the 🔍 in Home's top bar (Doggle's Discover tab
 * and shortcut), "Discover courts ›" on the court card, the home-court chip on
 * a league, and the Friends at the courts rows.
 *
 * Phase 2 rides the same flag: the screen is titled Discover, with Doggle's
 * List / Map toggle (the map over the list, pins open a card with the star),
 * a map with the court's outline on its page, and Settings > Check-in
 * automation pointing to Discover instead of its own court search. iOS and web
 * draw maps by OTA; Android needs EXPO_PUBLIC_GOOGLE_MAPS_KEY in its native
 * build (app.config.js), and its tiles are blank until then.
 *
 * ON since 2026-10-22 (the user: ship it to everyone):
 * migration_court_discovery_p1.sql is live and court_discovery_personas.sql
 * passed against it. Off, the screens are unregistered, nothing links to them
 * and nothing fetches.
 */
export const COURT_DISCOVERY_ENABLED = true;

/**
 * Routine check-ins (state/routine-checkins-plan.md, Doggle's routines): My
 * routine (Profile and Settings > Check-in automation), the routine editor,
 * Planned check-ins on profiles, the "Make it a routine?" card on Home, a
 * check-in's planned length and Closed group / Open play windows, "Switch to
 * open play now", "N here · M open to play" and the roster's play modes, and
 * routine courts fenced first and checked in during their window.
 *
 * ON since 2026-10-22: migration_court_routines.sql is live (with the
 * hardening re-run that grants its RPCs) and send-push is redeployed with the
 * new kinds. Off, nothing renders, nothing fetches, and the
 * geofence list and the arrival rules are exactly as before. (The
 * routine_reminder / arrival_extend_until buttons register either way: only
 * a server with routines sends a push that names them.)
 */
export const ROUTINES_ENABLED = true;

/**
 * One-off planned check-ins and "Check in and tell friends" (Doggle parity,
 * Phase 2 of the court card's "Check in ▾"): the Check in sheet's "Check in
 * and tell friends" and "Plan a check-in for later", Tomorrow's Plan ▾ opening
 * its time picker, the court page's day-and-time picker, and a plan's line
 * on the feed card (Check in now · On my way · Change time · Cancel this
 * visit).
 *
 * ON (the user's rule: flags default true), but its server half,
 * supabase/migration_court_oneoff_plans.sql (plan_court_checkin,
 * move_court_plan, cancel_court_plan, list_my_court_plans, send_on_my_way's
 * p_here), must be live BEFORE the OTA that carries this:
 * state/checkin-plans-apply.ps1 applies it after its rolled-back persona
 * suite passes. Off, those items never show, no plan is read, and every
 * send_on_my_way call is the three-argument one.
 */
export const CHECKIN_PLANS_ENABLED = true;

/**
 * Plan sharing (foundation 1.70 `/plans`, supabase/migration_plan_sharing.sql;
 * the user, 2026-10-24: "we never show routines automatically"): friends see
 * a planned check-in only once I share it. A one-off plan is shared when made
 * (the plan sheet's Shared / Only you chip, default Shared); a routine stop
 * when I confirm it on the once-a-day "Today's routine" sheet on Home, or
 * automatically with Settings' "Share my routine stops automatically"
 * (default off). My plan lines get a Shared / Only you chip and a Share /
 * Only you action; friends' shared plans show under their court on the feed
 * and on the court page ("Friends planning to play here").
 *
 * ON (flags default true), but its server half must be live BEFORE the OTA
 * that carries this: state/plan-sharing-apply.ps1 (after
 * checkin-plans-apply.ps1). Needs CHECKIN_PLANS_ENABLED and ROUTINES_ENABLED.
 * Off, nothing calls confirm_court_plans, set_court_plan_shared,
 * set_auto_share_routines or list_friend_court_plans, plan_court_checkin is
 * called without p_share (the server keeps the plan private), and the copy
 * says "Only you see your planned check-ins." as before.
 */
export const PLAN_SHARING_ENABLED = true;

/**
 * Referrals, Doggle parity (state/referrals-plan.md): invite links
 * (www.pickleague.club/invite/CODE and ?ref=CODE), the InviteLanding screen,
 * the ReferralHost that stashes a code and claims it after sign-in (with
 * deferred click-to-install matching), the optional "Referral code" field on
 * Create Account, the code riding along on a guest's upgrade, and the
 * Invite & Earn section on Profile. 2500 pickles to each side once the new
 * account confirms its email; badges and bonuses at 1 / 5 / 10 friends.
 *
 * ON since 2026-10-22: everything below is live, with the profiles column
 * guard (players can't write their own pickles). Its backend is
 * supabase/migration_referrals.sql (plus the record-invite-click and
 * claim-deferred-invite edge functions and the INVITE_CLICK_SALT secret);
 * the persona suite is supabase/tests/referral_personas.sql. While off, no
 * screen registers, no link path resolves, no storage is read and no RPC is
 * called: the app behaves exactly as before.
 */
export const REFERRALS_ENABLED = true;

/**
 * The bottom bar and Play = Doggle's WALK (state/feed-discover-play-plan.md,
 * P1, with the user's decisions of 2026-10-22): Home · Play · (Check in,
 * raised centre) · Discover · Me (navigation/AppNavBar on the foundation's
 * FloatingNavBar), hidden signed out, on Claim / UpgradeAccount / MatchEntry
 * and while the keyboard is up. Play opens the slim "▶ Play" sheet (the
 * detected court, Open play · Closed group · Drill picked from what I have
 * scheduled around now, how long, and the plan); Check in checks me in at
 * the court I'm at in one tap (components/play/CheckinHost, which owns the
 * check-in listeners and drives the island's checked-in state). The bell and
 * the gear stay in Home's top bar; Me gets a gear too. CourtDetail's primary
 * button is "Check in ▾" (2026-10-24, the feed card's one control; every
 * check-in starts the session), the end sheet says how long and where, and
 * /play/start opens the sheet.
 *
 * ON since 2026-10-22: the user asked for changes straight in production, no
 * PREVIEW gating. Off: no bar, no CheckinHost, the old "Where are you
 * playing?" sheet and Home exactly as before.
 */
export const PLAY_NAV_ENABLED = true;

/**
 * Discover, one screen with four tabs in the user's order: Leagues ·
 * Tournaments · Places · Players (state/feed-discover-play-plan.md §4, P2). The
 * Play hub (Leagues + Tournaments), the Courts screen and the Friends screen
 * fold into it: their routes stay registered as aliases that replace
 * themselves with Discover on the right tab (screens/DiscoverAliases.tsx),
 * their links (/play, /leagues, /tournaments, /courts, /friends) open
 * /discover/<tab>, and the friend and invite-code pushes land on its tabs.
 *
 * PREVIEW only for now: merged, but not shown to players until the plan's §13
 * web smoke test passes signed in. ON for everyone since 2026-10-22 (the user
 * asked to ship straight to production instead of previewing). The plan's C4 registers Discover when any of
 * PLAY_NAV_ENABLED, HOME_FEED_ENABLED or COURT_DISCOVERY_ENABLED is on: OR the
 * first two in here when P1 / P3 add them. Inside, each tab follows its own
 * flag: Places needs COURT_DISCOVERY_ENABLED, Players
 * FRIENDS_AT_COURTS_ENABLED. Off, every old screen is itself again (Courts
 * included) and nothing names Discover.
 */
export const DISCOVER_ENABLED = COURT_DISCOVERY_ENABLED || PLAY_NAV_ENABLED;

/**
 * The Pickleague Feed on Home (state/feed-discover-play-plan.md §3 / §5, P3,
 * with the user's "One feed, like Doggle"): one untabbed card with what needs
 * you pinned on top, then Today / Tomorrow / Later day bands of my leagues'
 * events, votes and drills, tournaments I signed up for, my starred and
 * routine courts, and my friends at the courts
 * (components/feed/PickleagueFeedSection; the rules are lib/pickleagueFeed).
 * It replaces Home's Up next, Your leagues, Friends at the courts and Your
 * courts.
 *
 * ON for everyone since 2026-10-22 (the user wants changes straight to
 * production, no PREVIEW gate). No new SQL: it reads what Home and those
 * sections already read. Off, Home is exactly as before.
 */
export const HOME_FEED_ENABLED = true;
