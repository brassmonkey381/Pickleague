import type { DiscoverParams } from '../lib/discoverTabs';

export type { DiscoverParams, DiscoverTab, PlayersView } from '../lib/discoverTabs';

export type Gender = 'male' | 'female' | 'other' | 'prefer-not-to-say';

export type Profile = {
  /** "Alameda, CA": the only part of the home location others may see (migration_home_location.sql). */
  home_neighborhood?: string | null;
  id: string;
  deleted_at?: string | null;
  username: string;
  full_name: string;
  avatar_url: string | null;
  avatar_id: number;
  tagline: string | null;
  /** The month they started playing pickleball ('YYYY-MM-01'; migration_profile_playing_since.sql). */
  playing_since?: string | null;
  selected_tags: string[];
  badges_public: boolean;
  availability: boolean[];
  total_matches_played: number;
  last_match_at: string | null;
  gender: Gender | null;
  // Seeded from a DUPR club roster and not yet claimed by a real person.
  is_unclaimed?: boolean | null;
  dupr_id?: string | null;
  pickles: number;
  welcome_pickles_granted: boolean;
  name_color: string | null;
  // Equipped name-style slugs (FK to shop_items.slug). null = use default rendering.
  list_name_style_id: string | null;
  profile_name_style_id: string | null;
  avatar_emoji: string | null;
  avatar_bg_color: string | null;
  rating: number;
  singles_rating: number;
  doubles_rating: number;
  mixed_doubles_rating: number;
  drilling_enabled: boolean;
  // Recurring weekly template boolean[336] (7 weekdays × 48). Legacy rows may
  // still hold the old date-keyed shape; readers normalize via toWeeklyTemplate().
  drill_availability: boolean[] | Record<string, boolean[]>;
  drill_shot_prefs: string[];
  drill_partner_prefs: string[];
  drill_custom_tags: string[];
  created_at: string;
};

export type DrillRequest = {
  id: string;
  from_user_id: string;
  to_user_id: string;
  proposed_slots: { date: string; slot: number }[];
  message: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  accepted_slot: { date: string; slot: number } | null;
  length_minutes: number;
  location_name: string | null;
  location_id: string | null;
  created_at: string;
  responded_at: string | null;
  from_profile?: { id: string; full_name: string; avatar_id: number; avatar_url: string | null; rating: number; name_color?: string | null; list_name_style_id?: string | null };
  to_profile?:   { id: string; full_name: string; avatar_id: number; avatar_url: string | null; rating: number; name_color?: string | null; list_name_style_id?: string | null };
  /** Embedded drill_sessions row(s) of an accepted request (request_id FK). */
  session?: { starts_at: string | null }[] | { starts_at: string | null } | null;
};

export type DrillRequestMessage = {
  id: string;
  request_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

export type DrillSession = {
  id: string;
  request_id: string | null;
  player1_id: string;
  player2_id: string;
  session_date: string;  // YYYY-MM-DD
  session_slot: number;  // 0..47 (half-hour grid)
  length_minutes: number;
  starts_at: string | null;
  notes: string | null;
  reminder_dismissed_by: string[];
  created_at: string;
};

export type DrillSessionReview = {
  session_id: string;
  user_id: string;
  rating: number | null; // rounded average of the answered facets (back-compat)
  consistency: number | null;
  effort: number | null;
  organization: number | null;
  intentionality: number | null;
  fun: number | null;
  notes: string | null;
  pickles_granted: number;
  created_at: string;
};

export type LocationMatchType = 'singles' | 'doubles_gendered' | 'doubles_mixed';

export type PlayerLocationRating = {
  id: string;
  user_id: string;
  location_name: string;
  match_type: LocationMatchType;
  rating: number;
  wins: number;
  losses: number;
};

export type League = {
  id: string;
  name: string;
  description: string | null;
  created_by: string;
  is_active: boolean;
  is_open: boolean;
  home_court: string | null;
  home_court_lat: number | null;
  home_court_lng: number | null;
  /** The catalog court picked as home (venues.id); null for a pin or an old row not backfilled. */
  home_venue_id?: string | null;
  prize_pool: number;
  payout_structure: number[];
  created_at: string;
};

export type LeagueWithStats = League & {
  memberCount: number;
  matchCount: number;
  distinctPlayDays: number;
  myRole: 'admin' | 'co-admin' | 'member' | null; // null = not a member
  hasRequested: boolean;
  // Counts shown on the LeaguesScreen list card to convey activity at a glance.
  activeSeasonCount: number;
  activeTournamentCount: number;
  // Tournaments open for registration (purple) vs. closed-reg but scheduled for
  // a future start (blue). Split out so the card can color them by status.
  openRegistrationTournamentCount: number;
  scheduledTournamentCount: number;
  upcomingEventCount: number;
  openVoteCount: number;
  // League admin (creator backfilled as admin) — for the clickable profile link.
  adminId: string | null;
  adminName: string | null;
  // Baseline PLUPR of the most-recent active season (null when no active season).
  currentBaselinePlupr: number | null;
  // Featured season: active if any (latest), else next upcoming, else null.
  featuredSeasonStatus: 'active' | 'upcoming' | null;
  featuredSeasonStart: string | null;
  featuredSeasonEnd: string | null;
  // The featured season's lock cadence and period count (league_seasons
  // lock_frequency_weeks / total_periods), for "Period 7 locks Oct 20".
  featuredSeasonLockWeeks?: number | null;
  featuredSeasonPeriods?: number | null;
};

export type LeagueJoinRequest = {
  id: string;
  league_id: string;
  user_id: string;
  message: string | null;
  status: 'pending' | 'denied' | 'withdrawn';
  created_at: string;
  profile?: Profile;
};

export type LeagueMember = {
  id: string;
  league_id: string;
  user_id: string;
  role: 'admin' | 'co-admin' | 'member';
  joined_at: string;
  profile?: Profile;
};

export type LeagueInvite = {
  id: string;
  league_id: string;
  created_by: string;
  token: string;
  expires_at: string;
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
  created_at: string;
};

export type LeagueEvent = {
  id: string;
  league_id: string;
  title: string;
  description: string | null;
  created_by: string;
  status: 'voting' | 'scheduled' | 'cancelled';
  vote_ends_at: string;
  confirmed_slot_id: string | null;
  /** Voters that must agree on ONE slot for the event to happen. Null = no
   *  minimum. Below it, the event is cancelled rather than scheduled. */
  min_players: number | null;
  /** Venue label ("The HUB Alameda"). Null = no location set. */
  location_name: string | null;
  /** Coordinates from the venue picker; null for hand-typed legacy locations. */
  location_lat: number | null;
  location_lng: number | null;
  created_at: string;
  slots?: EventSlot[];
};

export type SlotVoter = {
  id: string;
  full_name: string | null;
  avatar_emoji: string | null;
  avatar_bg_color: string | null;
};

export type EventSlot = {
  id: string;
  event_id: string;
  starts_at: string;
  ends_at: string;
  vote_count?: number;
  my_vote?: boolean;
  voters?: SlotVoter[];
};

export type DoublesCategory = 'gendered' | 'mixed' | 'unspecified';

export type ShopCategory =
  | 'avatar'
  | 'cosmetic_badge'
  | 'flair'
  | 'real_world'
  | 'list_name_style'
  | 'profile_name_style';

export type ShopItem = {
  id: string;
  category: ShopCategory;
  slug: string;
  name: string;
  description: string;
  icon: string;
  cost: number;
  payload: Record<string, any>;
  is_active: boolean;
  sort_order: number;
  // When set, item is unlocked by earning the badge (not purchasable).
  // The DB trigger _grant_unlock_items_on_badge auto-grants on badge insert.
  unlock_badge_id?: string | null;
};

export type ShopPurchase = {
  id: string;
  user_id: string;
  shop_item_id: string;
  cost_paid: number;
  purchased_at: string;
};

export type Match = {
  id: string;
  league_id: string;
  match_type: 'singles' | 'doubles';
  doubles_category: DoublesCategory | null; // null for singles
  player1_id: string;
  partner1_id: string | null;
  player2_id: string;
  partner2_id: string | null;
  player1_score: number | null;
  player2_score: number | null;
  winner_id: string | null;
  winner_team: 'team1' | 'team2' | null;
  status: 'pending' | 'scheduled' | 'completed';
  team1_confirmed_by: string | null;
  team2_confirmed_by: string | null;
  confirm_deadline: string | null;
  played_at: string;
  scheduled_at: string | null;
  player1_rating_before: number | null;
  player2_rating_before: number | null;
  player1_rating_after: number | null;
  player2_rating_after: number | null;
  location_name: string | null;
  location_lat: number | null;
  location_lng: number | null;
  is_outdoor: boolean | null;
  was_home_court: boolean | null;
  is_home_court: boolean | null;
  created_at: string;
  player1?: Profile;
  partner1?: Profile;
  player2?: Profile;
  partner2?: Profile;
};

export type Tournament = {
  id: string;
  league_id: string | null;
  name: string;
  description: string | null;
  created_by: string;
  format: 'round_robin' | 'single_elimination' | 'double_elimination' | 'pool_play' | 'mlp' | 'mlp_random' | 'rotating_partners';
  match_type: 'singles' | 'doubles';
  seeding: 'random' | 'elo';
  pool_count: number;
  partner_rotation: 'every_match' | 'every_round' | null;
  registration_mode: 'request' | 'invite_only';
  max_players: number | null;
  // Minimum roster to lock in a bracket. Client-enforced at lock-in.
  min_players: number | null;
  status: 'registration' | 'active' | 'completed' | 'cancelled';
  start_time: string | null;
  // Optional deadline after which players can no longer request to join.
  // Informational + client-enforced; nothing auto-transitions status.
  registration_closes_at: string | null;
  expected_length_hours: number | null;
  mlp_play_format: 'round_robin' | 'pool_play' | 'round_robin_playoff' | 'pool_play_playoff';
  mlp_pool_count: number;
  mlp_playoff_teams: number;
  // For non-MLP formats (round_robin, pool_play): which playoff bracket runs after group play.
  // MLP keeps mlp_playoff_teams for its own playoff. 'top_2' = Final (+ 3PM when playoff_third_place).
  // 'top_1_per_pool' / 'top_2_per_pool' (pool_play only) take N from each pool
  // with crossover seeding; bracket size = pool_count * N.
  playoff_format: 'none' | 'top_2' | 'top_4' | 'top_8' | 'top_1_per_pool' | 'top_2_per_pool';
  // When true AND playoff_format ∈ (top_4, top_8), the advancement trigger
  // creates a third place match between the losing semifinalists once both
  // semifinals complete. (Top 2 always has a 3PM between standings #3/#4.)
  playoff_third_place: boolean;
  /** PKL-088: teams are any players (MLP: any 4), and only the overall PLUPR moves. Absent before the migration. */
  gender_neutral?: boolean | null;
  // PKL-039: court names in call order. Null or [] = no courts reserved
  // (players find an open court). With courts, the server calls matches to
  // them (tournament_matches.court / called_at) and only called matches can
  // be scored, except by the host.
  courts?: string[] | null;
  // 'fixed' = user-defined pairs/rosters; 'random' = auto-paired/auto-generated.
  // Applies to Doubles and MLP; Singles ignores it.
  team_creation: 'fixed' | 'random';
  location_name: string | null;
  location_lat: number | null;
  location_lng: number | null;
  prize_pool: number;
  pickle_ante: number;
  payout_structure: number[];
  champion_payout_applied_at: string | null;
  // When set, brackets/pairings stay hidden from non-admins until this time.
  bracket_release_time: string | null;
  created_at: string;
};

export type MlpTeamSlot = 'male_1' | 'male_2' | 'female_1' | 'female_2';

export type MlpTeam = {
  id: string;
  tournament_id: string;
  name: string;
  captain_id: string | null;
  male_1_id: string | null;
  male_2_id: string | null;
  female_1_id: string | null;
  female_2_id: string | null;
  dreambreaker_player_id: string | null;
  status: 'forming' | 'locked';
  seed: number | null;
  is_random_generated: boolean;
  created_at: string;
  // Joined profile fields populated by the screen layer
  captain?:  { id: string; full_name: string } | null;
  male_1?:   { id: string; full_name: string } | null;
  male_2?:   { id: string; full_name: string } | null;
  female_1?: { id: string; full_name: string } | null;
  female_2?: { id: string; full_name: string } | null;
};

export type MlpTeamJoinRequest = {
  id: string;
  team_id: string;
  user_id: string;
  direction: 'invite' | 'request';
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  message: string | null;
  created_at: string;
  responded_at: string | null;
  user_profile?: { id: string; full_name: string } | null;
};

// Doubles partnership for non-MLP doubles tournaments (round-robin /
// single-elim / double-elim / pool-play). Two slots, no gender semantics.
export type DoublesPair = {
  id: string;
  tournament_id: string;
  name: string;
  captain_id: string | null;
  partner_1_id: string | null;
  partner_2_id: string | null;
  status: 'forming' | 'locked';
  seed: number | null;
  is_random_generated: boolean;
  created_at: string;
};

export type DoublesPairJoinRequest = {
  id: string;
  pair_id: string;
  user_id: string;
  direction: 'invite' | 'request';
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  message: string | null;
  responded_at: string | null;
  created_at: string;
};

export type TournamentRegistration = {
  id: string;
  tournament_id: string;
  user_id: string;
  // 'waitlisted' = self-request that arrived while the tournament was at
  // max_players; auto-promoted back to 'pending' when a spot opens.
  status: 'pending' | 'approved' | 'rejected' | 'waitlisted';
  seed: number | null;
  registered_at: string;
  invited_by: string | null;          // null = user requested in themselves; uuid = admin invite
  role: 'admin' | 'co-admin' | 'member';  // from migration_add_tournament_roles.sql
  profile?: Profile;
};

export type LeagueSeason = {
  id: string;
  league_id: string;
  name: string;
  start_date: string;   // ISO date "YYYY-MM-DD"
  end_date: string;
  total_weeks: number;
  lock_frequency_weeks: number;
  total_periods: number;
  status: 'upcoming' | 'active' | 'completed';
  elo_reset_applied: boolean;
  prize_pool: number;
  payout_structure: number[];
  created_by: string | null;
  created_at: string;
};

export type SeasonSnapshot = {
  id: string;
  season_id: string;
  league_id: string;
  period_number: number;
  snapshot_date: string;
  user_id: string;
  elo_at_snapshot: number;
  rank_at_snapshot: number;
  wins_in_season: number;
  losses_in_season: number;
  profile?: {
    full_name: string;
    avatar_id?: number;
    avatar_url?: string | null;
    name_color?: string | null;
    list_name_style_id?: string | null;
  };
};

export type SeasonFinalStanding = {
  id: string;
  season_id: string;
  league_id: string;
  user_id: string;
  final_rank: number;
  median_rank: number;
  elo_bonus: number;
  new_elo: number;
  /** The season bonus also added to overall PLUPR (8+ players, 10+ matches); 0 when not paid. */
  overall_bonus?: number;
  profile?: {
    full_name: string;
    avatar_id?: number;
    avatar_url?: string | null;
    name_color?: string | null;
    list_name_style_id?: string | null;
    deleted_at?: string | null;
  };
};

export type Wager = {
  id: string;
  user_id: string;
  subject_type:
    | 'match' | 'tournament_match' | 'tournament_rank'
    | 'period_rank' | 'season_rank' | 'match_score' | 'tournament_match_score';
  subject_id: string;
  predicate: Record<string, any>;
  stake: number;
  odds: number;
  potential_payout: number;
  status: 'open' | 'won' | 'lost' | 'cancelled';
  placed_at: string;
  settled_at: string | null;
  notes?: string | null;
  // Enrichment fields populated by `get_my_wagers_with_details` RPC.
  // Absent when the row was fetched via a raw select.
  predicted_user_name?: string | null;
  predicted_rank?: number | null;
  scope_name?: string | null;
  actual_rank?: number | null;
  actual_winner_team?: 'team1' | 'team2' | null;
  actual_team1_score?: number | null;
  actual_team2_score?: number | null;
  team_label_a?: string | null;
  team_label_b?: string | null;
  // When the wagered-on thing is expected to resolve/end, and the league it
  // rolls up to (for context when the subject alone isn't clear).
  expected_end_at?: string | null;
  league_name?: string | null;
};

export type RootStackParamList = {
  /** PKL-090 DEV-ONLY golden screens (registered only in __DEV__). */
  Goldens: undefined;
  DevShareCards: undefined;
  DevSessionParts: { scene?: string } | undefined;
  /** `email` fills the field (from Check your email). */
  Login: { email?: string } | undefined;
  Register: undefined;
  /** After Create Account, or Sign In to an unconfirmed account (PKL-020). */
  CheckEmail: { email: string; referral?: boolean; justSent?: boolean };
  GuestJoin: { token: string };
  // www.pickleague.club/invite/CODE (REFERRALS_ENABLED only; both stacks).
  InviteLanding: { code: string };
  // checkin: a 'home/' push (the check-in reminder, the arrival notice) opened
  // it; with the bottom bar, the island shows my check-in or asks "At X?".
  Home: { checkin?: boolean } | undefined;
  // /play/start (PLAY_NAV_ENABLED): opens the ▶ Play sheet, then leaves the stack.
  PlayStart: undefined;
  // Discover (DISCOVER_ENABLED): Leagues · Tournaments · Places · Players, one
  // screen (lib/discoverTabs.ts). tab picks the tab (else the one used last,
  // else Leagues); mine / prefillInviteCode go to Leagues or Tournaments,
  // players to Players, lat / lng to Places. Link: discover/:tab?.
  Discover: DiscoverParams | undefined;
  // While Discover is on, Play, Leagues, Courts, Friends and the league-less
  // Tournaments are aliases that replace themselves with Discover on that tab
  // (lib/discoverTabs discoverParamsForLegacy); their params ride along.
  // mine: a Home "All yours (N)" visit turns the Mine-only chip on for that
  // visit. Route params are never persisted (usePersistedState skips them).
  // prefillInviteCode: passed through to the embedded Leagues body, which opens
  // Join-with-Code (as the standalone 'Leagues' route does).
  Play: { initialTab?: 'leagues' | 'tournaments'; mine?: boolean; prefillInviteCode?: string } | undefined;
  Leagues: { prefillInviteCode?: string } | undefined;
  PlayerProfile: { userId: string; userName: string };
  // Friends (FRIENDS_AT_COURTS_ENABLED): tab picks the opening tab; a friend
  // request push opens 'requests'.
  Friends: { tab?: 'requests' | 'friends' | 'find' } | undefined;
  // Landing for the magic link sent by the request-claim edge function.
  Claim: undefined;
  HeadToHead: { opponentId: string; opponentName: string };
  Tournaments: { leagueId?: string; leagueName?: string };
  CreateTournament: { leagueId?: string };
  // focus: Home's Up next row opens the screen scrolled to that control.
  TournamentDetail: { tournamentId: string; tournamentName: string; focus?: 'invite' | 'next_match' | 'standings' };
  TournamentMembers: { tournamentId: string; tournamentName: string };
  TournamentInvitePlayers: { tournamentId: string; tournamentName: string };
  TournamentMatchHistory: { tournamentId: string; title: string };
  TournamentInfo: { tournamentId: string; tournamentName: string };
  // initialChip: Home's Up next "+N more" opens the inbox on its Requests chip.
  Notifications: { initialChip?: 'requests' } | undefined;
  LeagueDetail: { leagueId: string; leagueName: string };
  LeagueInfo: { leagueId: string; leagueName: string };
  LeagueMembers: { leagueId: string; leagueName: string };
  Invite: { leagueId: string; leagueName: string };
  TournamentInvite: { tournamentId: string; tournamentName: string };
  Events: { leagueId: string; leagueName: string };
  CreateEvent: { leagueId: string };
  // title: a placeholder header; the screen sets the real one from the event.
  // openNudge / openClose: from a push button (Text group / Close vote).
  // focus: Home's Up next row opens the screen scrolled to that control.
  // Outside events (migration_outside_events.sql): Home's Events tile, and one event.
  PublicEvents: undefined;
  // Settings > Home location (migration_home_location.sql).
  HomeLocation: undefined;
  FirstRun: undefined;
  PublicEvent: { eventId: string };
  NearbySchedules: undefined;
  EventDetail: { eventId: string; title: string; openNudge?: boolean; openClose?: boolean; focus?: 'vote' | 'rsvp' };
  // Screen exists but is not yet registered in AppNavigator.
  ScheduleMatch: { leagueId: string };
  MatchEntry: {
    // Optional: when provided (LeagueDetail "Record Match", tournament/event
    // prefill) the league is fixed and its dropdown is hidden. When omitted
    // (opened from Home via fromHome) the screen shows a required League
    // dropdown + optional Tournament dropdown so the user picks them inline.
    leagueId?: string;
    // Set when launched from the Home "Record a Match" card.
    fromHome?: boolean;
    // When set, recording a scheduled tournament match — the screen updates
    // that tournament_matches row instead of inserting a new league match.
    tournamentId?: string;
    tournamentMatchId?: string;
    /** PKL-086: this tournament match is a rotating MLP Dreambreaker (one rally game to 21, win by 2). */
    dreambreaker?: boolean;
    tournamentName?: string;
    // When set, the resulting league match is tied to a league_events row
    // (matches.event_id). Surfaces on EventDetail's matches list.
    eventId?: string;
    // Pre-fill the player + match-type fields when arriving from a schedule.
    prefillMatchType?: 'singles' | 'doubles';
    prefillTeam1Player?: string;
    prefillTeam1Partner?: string;
    prefillTeam2Player?: string;
    prefillTeam2Partner?: string;
    // The play session this match was played in (matches.play_session_id;
    // the island's Enter score and the end sheet's Record match set it).
    playSessionId?: string;
  };
  MatchHistory: {
    leagueId?: string;
    userId?: string;
    title: string;
    // Pre-applied filters when arriving from a deep link (e.g. tapping a PLUPR
    // facet on Home goes to MatchHistory already filtered to that facet).
    initialMatchType?: 'singles' | 'doubles';
    initialDoublesCategory?: 'gendered' | 'mixed' | 'unspecified';
    // When set, only show matches that this user participated in.
    initialMyMatchesOnly?: boolean;
    // When arriving from a match-confirm notification, scroll to + briefly
    // highlight this match row so the inline Confirm/Reject controls are obvious.
    highlightMatchId?: string;
  };
  CalendarAnalytics: { userId?: string; leagueId?: string; title: string };
  // A link may carry only one id: /seasons/:seasonId/standings (no ?leagueId)
  // or /leagues/:leagueId/standings (the league's current season); the screen
  // resolves the other. focusMe scrolls to my row once it lands (Saved).
  SeasonStandings: {
    seasonId?: string; leagueId?: string; leagueName?: string; focusMe?: boolean;
    /** Open on this period's tab (the one Saved's line named) instead of the default. */
    period?: number;
  };
  Profile: { userId?: string };
  // Old route, kept so links and pushes still land: redirects to Achievements.
  UnlockProgress: undefined;
  // Own page with no userId. `focus` (a badge name or achievement id) opens
  // that one's detail sheet on arrival (Me's "Next unlock" row).
  Achievements: { userId?: string; userName?: string; focus?: string } | undefined;
  // One group's "View all" grid.
  AchievementGroup: { groupId: string; title?: string; userId?: string; userName?: string };
  // focus 'checkins': open "Check-in automation" and scroll to it (the
  // settings/checkins link on the Not here notices, lib/courtArrivalRules).
  Settings: { focus?: 'checkins' } | undefined;
  BlockedPlayers: undefined;
  UpgradeAccount: undefined;
  About: undefined;
  Drill: undefined;
  // partnerId: "Find a new time" with this partner (opens the request form).
  DrillSearch: { partnerId?: string } | undefined;
  // focusId: a drill request or session id from a push; openChat opens its chat.
  /** reviewId: a drill_sessions.id whose review opens once the list has it (the island's Review, the end sheet). */
  DrillRequests: { focusId?: string; openChat?: boolean; reviewId?: string } | undefined;
  Shop: undefined;
  // My Place (docs/my-place.md): mine with no userId; another player's room,
  // read-only, with one. userName: the title until their profile loads.
  // Link: place/:userId?
  MyPlace: { userId?: string; userName?: string } | undefined;
  // God mode only: where each My Place slot is drawn, for every room.
  MyPlaceLayout: undefined;
  // Court Pass (docs/court-pass.md): this month's reward track. Link: court-pass
  CourtPass: undefined;
  // The pickles viewer's Calendar (Home balance): a month of daily pickle totals.
  PicklesCalendar: undefined;
  // view: open on the List (default) or the Calendar of my matches.
  PlayHistory: { view?: 'list' | 'calendar' } | undefined;
  QrWallet: undefined;
  QrPass: { passId: string };
  ScoringAlgo: undefined;
  GiftPickles: undefined;
  Godmode: undefined;
  ModerationQueue: undefined;
  MyWagers: undefined;
  PlayerWagers: {
    userId: string;
    userName?: string;
    scopeType?: 'tournament' | 'league' | 'season';
    scopeId?: string;
    scopeName?: string;
  };
  Bookmarks: undefined;
  SubmitVenue: { lat?: number; lng?: number } | undefined;
  AdminVenueReview: undefined;
  AdminScheduleReview: undefined;
  AdminBoundaries: undefined;
  AdminBoundaryEditor: { venueId: string };
  // Court discovery (COURT_DISCOVERY_ENABLED). Courts centres on lat/lng when
  // given, else the device location (never prompting) or a searched city.
  Courts: { lat?: number; lng?: number } | undefined;
  // venueId may be an alias id: the page opens its facility. Ids hold ':'
  // and '/' ('osm:way/123'), so links encode them (navigation/linking.ts).
  CourtDetail: { venueId: string };
  // My routine (ROUTINES_ENABLED). newVenue opens the add sheet with that
  // starred court picked ("Make it a routine" on a court).
  // One weekly grid of play, drill and either time (lib/availabilityKinds).
  Availability: undefined;
  Routines: { newVenue?: { venueId: string; venueName: string } } | undefined;
};

/** A player_badges row with its badge (and league) joined: what Profile and
 *  PlayerProfile read. lib/achievements turns these into medals. */
export type BadgeItem = {
  id: string;
  badge_id: string;
  is_hidden: boolean;
  earned_at: string;
  context: string | null;
  league_id: string | null;
  source_match_id?: string | null;
  badge: {
    name: string;
    description: string;
    icon: string;
    category: 'profile' | 'league' | 'cosmetic';
  };
  league?: { name: string } | null;
};
