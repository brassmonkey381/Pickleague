import React, { useEffect, useMemo, useState } from 'react';
import { Platform, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Icon } from '@just-messin-around/expo-foundation/icons';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { FONT } from '@just-messin-around/expo-foundation/typography';
import { SPACE } from '@just-messin-around/expo-foundation/styles';
import { supabase } from '../lib/supabase';
import { RootStackParamList } from '../types';
import SplashScreen from '../components/SplashScreen';
import { syncRouteReloadHold, watchPlayReloadHold } from '../lib/reloadSafety';
import { UpdateReadyBanner } from '@just-messin-around/expo-foundation/ui/update';
import ContinueInAppBanner from '../components/ContinueInAppBanner';
import { isUpdateRequired } from '../lib/minVersion';
import { useTheme } from '../lib/ThemeContext';
import { TourProvider } from '../lib/TourContext';
import SpotlightTour from '../components/SpotlightTour';
import ToastProvider from '../lib/ToastProvider';
import { resetStreakShown } from '../lib/loginStreak';
import { ensureCourtNicknamesLoaded } from '../lib/courtNickname';
import { navigationRef, flushPendingNavigation, navigateWhenReady } from '../lib/navigationRef';
import { deliverGuestVote } from '../lib/guestVote';
import { endSession, resetSessionUser, trackScreen } from '../lib/analytics';
import ErrorBoundary from '../components/ErrorBoundary';
import StartupRetryScreen from '../components/StartupRetryScreen';
import { useBootstrapSession, signOutSafely, useTimeZoneSync } from '@just-messin-around/expo-foundation/supabase';
import { getNativeBuild, startNetworkMonitor } from '@just-messin-around/expo-foundation/platform';
import { OfflineBanner, UpdateRequiredScreen } from '@just-messin-around/expo-foundation/ui';
import { RewardRainHost } from '@just-messin-around/expo-foundation/ui/rewardRain';
import { CelebrationHost } from '@just-messin-around/expo-foundation/ui';
import LaunchUpdateHost from '../components/LaunchUpdateHost';
import { APP_STORE_URL } from '../lib/appStore';
import { setupNotificationTapHandling } from '../lib/push';
import { clearCheckinForSignOut } from '../lib/courtCheckin';
import { clearAlertBadge } from '../lib/useAlertBadge';
import { clearPlayForSignOut } from '../lib/playSession';
import { endPresenceForSignOut } from '../lib/signOutPresence';
import { stopCourtGeofencesForSignOut } from '../lib/courtGeofence';
import { clearCourtArrivalForSignOut } from '../lib/courtArrival';
import CourtArrivalHost from '../components/CourtArrivalHost';
import PlayIsland from '../components/PlayIsland';
import PlayStartSheetHost from '../components/play/PlayStartSheet';
import PlayEndSheetHost from '../components/play/PlayEndSheet';
import RefusalNoticeHost from '../components/RefusalNoticeHost';
import BadgeToast from '../components/BadgeToast';
import EmailConfirmedBanner from '../components/EmailConfirmedBanner';
import NewPasswordHost from '../components/NewPasswordHost';
import { startOfflineWrites } from '../lib/offlineWrites';

import LoginScreen from '../screens/LoginScreen';
import GoldensScreen from '../screens/GoldensScreen';
import DevShareCardsScreen from '../screens/DevShareCardsScreen';
import DevSessionPartsScreen from '../screens/DevSessionPartsScreen';
import RegisterScreen from '../screens/RegisterScreen';
import CheckEmailScreen from '../screens/CheckEmailScreen';
import HomeScreen from '../screens/HomeScreen';
import PlayScreen from '../screens/PlayScreen';
import LeaguesScreen from '../screens/LeaguesScreen';
import LeagueDetailScreen from '../screens/LeagueDetailScreen';
import EventsScreen from '../screens/EventsScreen';
import CreateEventScreen from '../screens/CreateEventScreen';
import EventDetailScreen from '../screens/EventDetailScreen';
import LeagueMembersScreen from '../screens/LeagueMembersScreen';
import PlayerProfileScreen from '../screens/PlayerProfileScreen';
import ClaimAccountScreen from '../screens/ClaimAccountScreen';
import HeadToHeadScreen from '../screens/HeadToHeadScreen';
import TournamentsScreen from '../screens/TournamentsScreen';
import CreateTournamentScreen from '../screens/CreateTournamentScreen';
import TournamentDetailScreen from '../screens/TournamentDetailScreen';
import TournamentMembersScreen from '../screens/TournamentMembersScreen';
import TournamentMatchHistoryScreen from '../screens/TournamentMatchHistoryScreen';
import TournamentInfoScreen from '../screens/TournamentInfoScreen';
import LeagueInfoScreen from '../screens/LeagueInfoScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import InviteScreen from '../screens/InviteScreen';
import TournamentInviteScreen from '../screens/TournamentInviteScreen';
import MatchEntryScreen from '../screens/MatchEntryScreen';
import MatchHistoryScreen from '../screens/MatchHistoryScreen';
import CalendarAnalyticsScreen from '../screens/CalendarAnalyticsScreen';
import SeasonStandingsScreen from '../screens/SeasonStandingsScreen';
import ProfileScreen from '../screens/ProfileScreen';
import UnlockProgressRedirect from '../screens/UnlockProgressRedirect';
import AchievementsScreen from '../screens/AchievementsScreen';
import AchievementGroupScreen from '../screens/AchievementGroupScreen';
import SettingsScreen from '../screens/SettingsScreen';
import UpgradeAccountScreen from '../screens/UpgradeAccountScreen';
import AboutScreen from '../screens/AboutScreen';
import DrillScreen from '../screens/DrillScreen';
import DrillSearchScreen from '../screens/DrillSearchScreen';
import DrillRequestsScreen from '../screens/DrillRequestsScreen';
import ShopScreen from '../screens/ShopScreen';
import MyPlaceScreen from '../screens/MyPlaceScreen';
import MyPlaceLayoutScreen from '../screens/MyPlaceLayoutScreen';
import CourtPassScreen from '../screens/CourtPassScreen';
import PicklesCalendarScreen from '../screens/PicklesCalendarScreen';
import PlayHistoryScreen from '../screens/PlayHistoryScreen';
import ScoringAlgoScreen from '../screens/ScoringAlgoScreen';
import GiftPicklesScreen from '../screens/GiftPicklesScreen';
import GodmodeScreen from '../screens/GodmodeScreen';
import BlockedPlayersScreen from '../screens/BlockedPlayersScreen';
import ModerationQueueScreen from '../screens/ModerationQueueScreen';
import TournamentInvitePlayersScreen from '../screens/TournamentInvitePlayersScreen';
import MyWagersScreen from '../screens/MyWagersScreen';
import PlayerWagersScreen from '../screens/PlayerWagersScreen';
import FriendsScreen from '../screens/FriendsScreen';
import DiscoverScreen from '../screens/DiscoverScreen';
import {
  CourtsAlias,
  DISCOVER_ALIAS_OPTIONS,
  FriendsAlias,
  LeaguesAlias,
  PlayAlias,
  TournamentsRoute,
} from '../screens/DiscoverAliases';
import {
  COURT_DISCOVERY_ENABLED,
  DISCOVER_ENABLED,
  FRIENDS_AT_COURTS_ENABLED,
  PLAY_NAV_ENABLED,
  REFERRALS_ENABLED,
  ROUTINES_ENABLED,
  WAGERS_ENABLED,
} from '../lib/features';
import AppNavBar, { navRouteChanged } from './AppNavBar';
import CheckinHost from '../components/play/CheckinHost';
import PlayStartScreen from '../screens/PlayStartScreen';
import { useNavReserve } from '../lib/appChrome';
import { WEB_COLUMN_MAX_WIDTH } from '../lib/webColumn';
import InviteLandingScreen from '../screens/InviteLandingScreen';
import ReferralHost from '../components/referrals/ReferralHost';
import { linking } from './linking';
import { takeReturnPath } from '../lib/returnPath';
import { getStateFromPath } from '@react-navigation/native';
import GuestJoinScreen from '../screens/GuestJoinScreen';
import BookmarksScreen from '../screens/BookmarksScreen';
import QrWalletScreen from '../screens/QrWalletScreen';
import QrPassScreen from '../screens/QrPassScreen';
import SubmitVenueScreen from '../screens/SubmitVenueScreen';
import AdminVenueReviewScreen from '../screens/AdminVenueReviewScreen';
import AdminScheduleReviewScreen from '../screens/AdminScheduleReviewScreen';
import AdminBoundariesScreen from '../screens/AdminBoundariesScreen';
import AdminBoundaryEditorScreen from '../screens/AdminBoundaryEditorScreen';
import { CourtsRouteScreen } from '../screens/CourtsScreen';
import CourtDetailScreen from '../screens/CourtDetailScreen';
import PublicEventsScreen from '../screens/PublicEventsScreen';
import PublicEventScreen from '../screens/PublicEventScreen';
import NearbySchedulesScreen from '../screens/NearbySchedulesScreen';
import HomeLocationScreen from '../screens/HomeLocationScreen';
import FirstRunScreen from '../screens/FirstRunScreen';
import CourtRoutinesScreen from '../screens/CourtRoutinesScreen';
import AvailabilityScreen from '../screens/AvailabilityScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

const MIN_MS = Platform.OS === 'web' ? 2200 : 1600;

// On web, constrain the app to a centered 720px column so screens don't
// stretch edge-to-edge on desktop. On native, this is a pass-through.
// (PKL-029 p05) When the window is wider than the column, the column is drawn
// as a card (a hairline each side and a soft shadow), so title bars and
// banners that stop at its edges read as part of a panel, not a cut-off slab.
function WebMaxWidth({
  children,
  background,
  edge,
}: {
  children: React.ReactNode;
  background: string;
  edge: string;
}) {
  const { width } = useWindowDimensions();
  if (Platform.OS !== 'web') return <>{children}</>;
  const framed = width > WEB_COLUMN_MAX_WIDTH;
  return (
    <View style={{ flex: 1, backgroundColor: background, alignItems: 'center' }}>
      <View
        style={[
          { flex: 1, width: '100%', maxWidth: WEB_COLUMN_MAX_WIDTH },
          framed && { borderLeftWidth: 1, borderRightWidth: 1, borderColor: edge, boxShadow: '0 0 32px rgba(0, 0, 0, 0.08)' },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

/** (PKL-029 p17) Create Account's title lines up with the form's 24 px side
 *  margin. Web only: the web header is the JS one, which takes this style;
 *  the native header ignores it. With a back arrow the title sits after it. */
function registerOptions({ navigation }: { navigation: { canGoBack: () => boolean } }) {
  const alignTitle = Platform.OS === 'web' && !navigation.canGoBack();
  return {
    title: 'Create Account',
    ...(alignTitle ? ({ headerTitleContainerStyle: { marginHorizontal: SPACE.xl } } as object) : {}),
  };
}

/** A header action: a real 44 box (RNW ignores hitSlop) around a 24 glyph,
 *  the same size and colour as Home's top-bar actions. */
const HEADER_ACTION = { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' } as const;
const HEADER_ICON_SIZE = 24;

/** The Me header's gear (PLAY_NAV_ENABLED). */
function SettingsGear() {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={() => navigateWhenReady('Settings')}
      style={HEADER_ACTION}
      accessibilityRole="button"
      accessibilityLabel="Settings"
    >
      <Icon name="gear" size={HEADER_ICON_SIZE} color={colors.text} />
    </TouchableOpacity>
  );
}

/** Me's header: Saved (your leagues' standings live there), the same bookmark as Home's top bar. */
function SavedButton() {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={() => navigateWhenReady('Bookmarks')}
      style={HEADER_ACTION}
      accessibilityRole="button"
      accessibilityLabel="Saved"
      accessibilityHint="Your saved leagues, tournaments and players, with your standings"
    >
      <Icon name="bookmark" size={HEADER_ICON_SIZE} color={colors.text} />
    </TouchableOpacity>
  );
}

// Pickle greens, ball yellow and gold: readable on light and dark screens.
const CELEBRATION_COLORS = ['#2e8b57', '#4caf50', '#c6f36b', '#ffd166', '#f4a62a'];
// Brian's tuning from Rain Lab, the same as Doggle's (the rest are kit 1.89 defaults).
const PICKLE_RAIN = { sizeRange: [1.1, 2.15] as const, driftMax: 0.54, spinMax: 540, wobble: [0.005, 0.015] as const };

export default function AppNavigator() {
  const { colors, isDark } = useTheme();
  // Bounded startup session resolution: never gate the whole app on an
  // unbounded network call. `phase === 'error'` gets a retry screen instead of
  // the blank void this used to render.
  const { session, phase, retry } = useBootstrapSession(supabase);
  // Times in push bodies and drill start times use the player's zone
  // (supabase/migration_time_zones.sql). Checked against the stored zone on
  // sign-in and on every return to the foreground, so it heals after another
  // device or a UTC-reporting browser overwrote it.
  useTimeZoneSync(supabase, { prefix: 'pickleague', enabled: !!session, userId: session?.user.id });
  const [splashDone, setSplashDone] = useState(false);
  // The bottom bar's and the island's room (0 with PLAY_NAV_ENABLED off, or signed out).
  const reserve = useNavReserve();
  const navReserve = session ? reserve : 0;

  // Minimum-version gate. Starts false and only ever flips true, so startup is
  // never held on this read — the app renders normally while the check is in
  // flight, and swaps to the block screen only once the answer is a definite
  // yes. lib/minVersion fails open on every error path, so an offline or slow
  // read simply leaves this false forever, which is the outcome we want.
  const [updateRequired, setUpdateRequired] = useState(false);
  const nativeVersion = getNativeBuild().version;
  // PKL-083: a running play session holds update reloads (kit reload safety).
  useEffect(() => watchPlayReloadHold(), []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const required = await isUpdateRequired();
      if (!cancelled && required) setUpdateRequired(true);
    })();
    return () => { cancelled = true; };
  }, []);

  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: isDark,
      colors: {
        ...base.colors,
        primary:      colors.primary,
        background:   colors.bg,
        card:         colors.surface,
        text:         colors.text,
        border:       colors.border,
        notification: colors.danger,
      },
    };
  }, [colors, isDark]);

  useEffect(() => {
    // Session state itself is owned by useBootstrapSession; this subscription is
    // for side effects only. Analytics identity: INITIAL_SESSION settles the auth bootstrap (a
    // null session is a real anonymous visitor, recorded as such through the anon-role RLS);
    // SIGNED_IN mid-session claims the live anonymous session row (the QR-scan → signup join);
    // SIGNED_OUT drops the session so the next event starts a fresh anonymous one. Everything
    // resetSessionUser triggers is fire-and-forget — nothing awaits a supabase.auth call inside
    // this callback (deadlock).
    // Since foundation 1.17, SIGNED_OUT can re-fire every refresh tick (~30 s)
    // while offline, because the offline guard keeps the dead session on disk.
    // The sign-out side effects must run once per REAL sign-out: only when a
    // user was signed in before this event.
    let hadUser = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT') {
        if (!hadUser) return;
        hadUser = false;
        resetStreakShown();
        void clearCheckinForSignOut();
        void clearPlayForSignOut();
        clearAlertBadge();
        // Stop watching courts, forget their state, arrivals and reminders,
        // and take down the notices naming them (the next account starts clean).
        void stopCourtGeofencesForSignOut();
        void clearCourtArrivalForSignOut();
        endSession();
        resetSessionUser(null);
        return;
      }
      hadUser = !!s?.user;
      resetSessionUser(s?.user ?? null);
    });
    // Warm the court-nickname cache so display helpers across screens have
    // data on first render.
    ensureCourtNicknamesLoaded();
    // Route taps on push notifications to the relevant screen (live + cold start),
    // and keep this device's push token bound to the signed-in user.
    const teardownTaps = setupNotificationTapHandling();
    // Track connectivity (feeds OfflineBanner + self-healing realtime channels).
    const stopNetworkMonitor = startNetworkMonitor();
    // Replay writes queued while offline (bookmarks, preferences, court
    // check-ins and play sessions — see lib/offlineWrites for which writes may
    // queue). Importing those modules is what registers the handlers, so this
    // must come after they are in the graph.
    const stopOfflineWrites = startOfflineWrites();
    return () => {
      subscription.unsubscribe();
      teardownTaps();
      stopNetworkMonitor();
      stopOfflineWrites();
    };
  }, []);

  // On sign-in: deliver any deep-link queued across the auth-stack swap (e.g. the
  // guest-join flow lands on the event vote) and enforce guest-pass expiry.
  // Push registration is owned by lib/push's auth-bound token lifecycle
  // (started in setupNotificationTapHandling), which re-runs on sign-in.
  useEffect(() => {
    if (!session) return;
    // Flush a pending guest-join destination once the logged-in stack mounts.
    flushPendingNavigation();
    // A deep link opened signed out (web) opens once the signed-in screens mount.
    const back = takeReturnPath();
    if (back) {
      const toState = linking.getStateFromPath ?? getStateFromPath;
      const state = toState(back, linking.config);
      if (state) setTimeout(() => { if (navigationRef.isReady()) navigationRef.resetRoot(state as never); }, 0);
    }
    // A guest vote link opened signed out: join its league and open the vote.
    void deliverGuestVote(!!session.user.is_anonymous);
    (async () => {
      // Guest-pass expiry / revocation: sign out if this is a guest whose 7 days
      // have lapsed, or if the profile is gone entirely (the hourly cleanup
      // deletes expired anonymous users, leaving a stale token with no profile).
      // Only act on a definitive "no profile" (null data, no error) so a flaky
      // network read never signs out a legit user.
      const { data: prof, error: profErr } = await supabase
        .from('profiles')
        .select('is_guest, guest_expires_at')
        .eq('id', session.user.id)
        .maybeSingle();
      const expiredGuest = !!prof?.is_guest && !!prof.guest_expires_at
        && new Date(prof.guest_expires_at) < new Date();
      if (expiredGuest || (!profErr && !prof)) {
        // An expired guest still has a profile: end their court presence first,
        // under their session (3 s max, never throws).
        if (expiredGuest) await endPresenceForSignOut();
        // signOutSafely, not auth.signOut: the client now refuses session
        // removal while offline (so a captive portal can't log anyone out), and
        // a deliberate sign-out has to say so to get through that guard.
        await signOutSafely(supabase);
      }
    })();
  }, [session]);

  return (
    <ErrorBoundary>
    <ToastProvider>
      <TourProvider>
      {/* Hard stop: replaces the whole app, including the startup retry screen.
          A build too old to talk to the backend should not be offering to retry
          its way in. Nothing below this renders while it is true. */}
      {updateRequired && (
        <UpdateRequiredScreen
          title="Time to update"
          message="This version of Pickleague is too old to work with our servers. Grab the latest version and you will be right back where you left off. Nothing is lost."
          buttonLabel="Update on the App Store"
          // Android has no Play listing yet: copy only, no button that goes nowhere.
          storeUrl={Platform.OS === 'ios' ? APP_STORE_URL : undefined}
          footnote={nativeVersion ? `You have version ${nativeVersion}.` : undefined}
        />
      )}
      {!updateRequired && phase === 'error' && <StartupRetryScreen onRetry={retry} />}
      {!updateRequired && phase === 'ready' && (
        <WebMaxWidth background={colors.bg} edge={colors.border}>
          {/* Web-only; renders null on native and when nothing is pending. */}
          <ContinueInAppBanner />
          {/* With the bottom bar, the screens end above the room it and the
              island need (lib/appChrome), so neither covers a last row. */}
          <View style={{ flex: 1, paddingBottom: navReserve }}>
          <NavigationContainer
            ref={navigationRef}
            theme={navTheme}
            linking={linking}
            fallback={<View />}
            onReady={() => {
              flushPendingNavigation();
              // First-party analytics: the landing screen (also records the session's
              // landing_route, campaign query included).
              trackScreen(navigationRef.getCurrentRoute()?.name);
              syncRouteReloadHold(navigationRef.getCurrentRoute()?.name);
              navRouteChanged.emit();
            }}
            onStateChange={() => {
              trackScreen(navigationRef.getCurrentRoute()?.name);
              syncRouteReloadHold(navigationRef.getCurrentRoute()?.name);
              navRouteChanged.emit();
            }}
          >
            <ErrorBoundary>
            <Stack.Navigator screenOptions={{ headerTitleStyle: { fontWeight: FONT.weight.bold } }}>
            {session ? (
              <>
                <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
                {PLAY_NAV_ENABLED && (
                  <Stack.Screen name="PlayStart" component={PlayStartScreen} options={{ headerShown: false, animation: 'none' }} />
                )}
                {/* Discover (Leagues · Tournaments · Places · Players). While it
                    is on, Play, Leagues, Courts, Friends and the league-less
                    Tournaments are aliases that replace themselves with it on
                    the matching tab (screens/DiscoverAliases.tsx). */}
                {DISCOVER_ENABLED && (
                  <Stack.Screen name="Discover" component={DiscoverScreen} options={{ title: 'Discover' }} />
                )}
                {DISCOVER_ENABLED ? (
                  <>
                    <Stack.Screen name="Play" component={PlayAlias} options={DISCOVER_ALIAS_OPTIONS} />
                    <Stack.Screen name="Leagues" component={LeaguesAlias} options={DISCOVER_ALIAS_OPTIONS} />
                  </>
                ) : (
                  <>
                    <Stack.Screen name="Play" component={PlayScreen} options={{ title: 'Play' }} />
                    <Stack.Screen name="Leagues" component={LeaguesScreen} options={{ title: 'Leagues' }} />
                  </>
                )}
                <Stack.Screen name="LeagueDetail" component={LeagueDetailScreen} options={({ route }) => ({ title: route.params?.leagueName ?? 'League' })} />
                <Stack.Screen name="LeagueMembers" component={LeagueMembersScreen} options={({ route }) => ({ title: route.params?.leagueName ? route.params.leagueName + ' Members' : 'Members' })} />
                <Stack.Screen name="Invite" component={InviteScreen} options={{ title: 'Invite Players' }} />
                <Stack.Screen name="TournamentInvite" component={TournamentInviteScreen} options={({ route }) => ({ title: route.params?.tournamentName ? 'Invite to ' + route.params.tournamentName : 'Invite' })} />
                <Stack.Screen name="Events" component={EventsScreen} options={({ route }) => ({ title: route.params?.leagueName ? route.params.leagueName + ' Events' : 'Events' })} />
                <Stack.Screen name="CreateEvent" component={CreateEventScreen} options={{ title: 'New Event' }} />
                <Stack.Screen name="PublicEvents" component={PublicEventsScreen} options={{ title: 'Events' }} />
                <Stack.Screen name="PublicEvent" component={PublicEventScreen} options={{ title: 'Event' }} />
                <Stack.Screen name="NearbySchedules" component={NearbySchedulesScreen} options={{ title: 'Weekly sessions' }} />
                <Stack.Screen name="HomeLocation" component={HomeLocationScreen} options={{ title: 'Home location' }} />
                {/* First run (PKL-020): Welcome, Your courts, Alerts. Home opens it once for a new account. */}
                <Stack.Screen name="FirstRun" component={FirstRunScreen} options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
                <Stack.Screen name="EventDetail" component={EventDetailScreen} options={({ route }) => ({ title: route.params?.title ?? 'Event' })} />
                <Stack.Screen name="MatchEntry" component={MatchEntryScreen} options={{ title: 'Record Match' }} />
                <Stack.Screen name="MatchHistory" component={MatchHistoryScreen} options={({ route }) => ({ title: route.params?.title ?? 'Match History' })} />
                <Stack.Screen name="CalendarAnalytics" component={CalendarAnalyticsScreen} options={({ route }) => ({ title: route.params?.title ?? 'Calendar' })} />
                <Stack.Screen name="SeasonStandings" component={SeasonStandingsScreen} options={({ route }) => ({ title: route.params?.leagueName ? route.params.leagueName + ' Season' : 'Standings' })} />
                <Stack.Screen
                  name="Profile"
                  component={ProfileScreen}
                  // Me: Saved and Settings one tap away (Home's top bar has the
                  // others), as Doggle's Me holds Favorites. Saved is where your
                  // leagues' standings are, so it rides on Me even without the
                  // bottom bar. Only on my own profile, not on another player's.
                  options={({ route }) => {
                    const uid = route.params?.userId;
                    const mine = !uid || uid === session?.user.id;
                    return {
                      title: 'Profile',
                      headerRight: mine
                        ? () => (
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                              <SavedButton />
                              {PLAY_NAV_ENABLED ? <SettingsGear /> : null}
                            </View>
                          )
                        : undefined,
                    };
                  }}
                />
                <Stack.Screen name="UnlockProgress" component={UnlockProgressRedirect} options={{ title: 'Achievements' }} />
                <Stack.Screen name="Achievements" component={AchievementsScreen} options={{ title: 'Achievements' }} />
                <Stack.Screen name="AchievementGroup" component={AchievementGroupScreen} options={({ route }) => ({ title: route.params?.title ?? 'Achievements' })} />
                <Stack.Screen name="PlayerProfile" component={PlayerProfileScreen} options={({ route }) => ({ title: route.params?.userName ?? 'Player' })} />
                <Stack.Screen name="Claim" component={ClaimAccountScreen} options={{ title: 'Claim account' }} />
                <Stack.Screen name="HeadToHead" component={HeadToHeadScreen} options={({ route }) => ({ title: route.params?.opponentName ? `You vs ${route.params.opponentName}` : 'Head to head' })} />
                {/* With Discover on, a league's own list (leagueId) renders as
                    before and the full list replaces itself with Discover. */}
                <Stack.Screen
                  name="Tournaments"
                  component={DISCOVER_ENABLED ? TournamentsRoute : TournamentsScreen}
                  options={({ route }) =>
                    DISCOVER_ENABLED && !route.params?.leagueId
                      ? DISCOVER_ALIAS_OPTIONS
                      : { title: route.params?.leagueName ? route.params.leagueName + ' Tournaments' : 'Tournaments' }}
                />
                <Stack.Screen name="CreateTournament" component={CreateTournamentScreen} options={{ title: 'New Tournament' }} />
                <Stack.Screen name="TournamentDetail" component={TournamentDetailScreen} options={({ route }) => ({ title: route.params?.tournamentName ?? 'Tournament' })} />
                <Stack.Screen name="TournamentMembers" component={TournamentMembersScreen} options={({ route }) => ({ title: route.params?.tournamentName ? route.params.tournamentName + ' Members' : 'Members' })} />
                <Stack.Screen name="TournamentMatchHistory" component={TournamentMatchHistoryScreen} options={({ route }) => ({ title: route.params?.title ?? 'Matches' })} />
                <Stack.Screen name="TournamentInfo" component={TournamentInfoScreen} options={({ route }) => ({ title: route.params?.tournamentName ? 'How ' + route.params.tournamentName + ' works' : 'How it works' })} />
                <Stack.Screen name="LeagueInfo" component={LeagueInfoScreen} options={({ route }) => ({ title: route.params?.leagueName ? 'How ' + route.params.leagueName + ' works' : 'How it works' })} />
                <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: 'Notifications' }} />
                <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings' }} />
                <Stack.Screen name="UpgradeAccount" component={UpgradeAccountScreen} options={{ title: 'Save Your Account' }} />
                <Stack.Screen name="About" component={AboutScreen} options={{ title: 'About Pickleague' }} />
                <Stack.Screen name="Drill" component={DrillScreen} options={{ title: 'Drill Partners' }} />
                <Stack.Screen name="DrillSearch" component={DrillSearchScreen} options={{ title: 'Find Drillers' }} />
                <Stack.Screen name="DrillRequests" component={DrillRequestsScreen} options={{ title: 'Drill Requests' }} />
                <Stack.Screen name="Shop" component={ShopScreen} options={{ title: 'Pickle Shop' }} />
                <Stack.Screen name="MyPlace" component={MyPlaceScreen} options={({ route }) => ({ title: route.params?.userId ? (route.params.userName ? `${route.params.userName.split(/\s+/)[0]}'s place` : 'Their place') : 'My Place' })} />
                <Stack.Screen name="MyPlaceLayout" component={MyPlaceLayoutScreen} options={{ title: 'My Place layout' }} />
                <Stack.Screen name="CourtPass" component={CourtPassScreen} options={{ title: 'Court Pass' }} />
                <Stack.Screen name="PicklesCalendar" component={PicklesCalendarScreen} options={{ title: 'Pickle Calendar' }} />
                <Stack.Screen name="PlayHistory" component={PlayHistoryScreen} options={{ title: 'Play history' }} />
                <Stack.Screen name="Availability" component={AvailabilityScreen} options={{ title: 'Availability' }} />
                <Stack.Screen name="ScoringAlgo" component={ScoringAlgoScreen} options={{ title: 'Scoring Algo' }} />
                <Stack.Screen name="GiftPickles" component={GiftPicklesScreen} options={{ title: 'Gift Pickles' }} />
                <Stack.Screen name="Godmode" component={GodmodeScreen} options={{ title: 'Godmode' }} />
                <Stack.Screen name="BlockedPlayers" component={BlockedPlayersScreen} options={{ title: 'Blocked Players' }} />
                <Stack.Screen name="ModerationQueue" component={ModerationQueueScreen} options={{ title: 'Reports' }} />
                <Stack.Screen name="TournamentInvitePlayers" component={TournamentInvitePlayersScreen} options={{ title: 'Invite Players' }} />
                {/* Wager screens stay unregistered while WAGERS_ENABLED is
                    false (lib/features.ts): their backend RPCs do not exist
                    in production, so nothing may route here. */}
                {WAGERS_ENABLED && (
                  <>
                    <Stack.Screen name="MyWagers" component={MyWagersScreen} options={{ title: 'My Wagers' }} />
                    <Stack.Screen name="PlayerWagers" component={PlayerWagersScreen} options={{ title: 'Wagers' }} />
                  </>
                )}
                {/* Friends stays unregistered while FRIENDS_AT_COURTS_ENABLED is
                    false: its RPCs ship with the presence SQL. */}
                {FRIENDS_AT_COURTS_ENABLED && (
                  DISCOVER_ENABLED
                    ? <Stack.Screen name="Friends" component={FriendsAlias} options={DISCOVER_ALIAS_OPTIONS} />
                    : <Stack.Screen name="Friends" component={FriendsScreen} options={{ title: 'Friends' }} />
                )}
                {/* Reachable while signed in so a member tapping a guest link
                    resolves; the screen short-circuits to the event. */}
                <Stack.Screen name="GuestJoin" component={GuestJoinScreen} options={{ headerShown: false }} />
                {/* Referral invite landing: registered only while REFERRALS_ENABLED. */}
                {REFERRALS_ENABLED && (
                  <Stack.Screen name="InviteLanding" component={InviteLandingScreen} options={{ title: 'Invite' }} />
                )}
                <Stack.Screen name="Bookmarks" component={BookmarksScreen} options={{ title: 'Saved' }} />
                <Stack.Screen name="QrWallet" component={QrWalletScreen} options={{ title: 'QR Wallet' }} />
                <Stack.Screen name="QrPass" component={QrPassScreen} options={{ title: 'QR code' }} />
                <Stack.Screen name="SubmitVenue" component={SubmitVenueScreen} options={{ title: 'Add a Court' }} />
                <Stack.Screen name="AdminVenueReview" component={AdminVenueReviewScreen} options={{ title: 'Venue Review' }} />
                <Stack.Screen name="AdminScheduleReview" component={AdminScheduleReviewScreen} options={{ title: 'Schedule Review' }} />
                <Stack.Screen name="AdminBoundaries" component={AdminBoundariesScreen} options={{ title: 'Court Outlines' }} />
                <Stack.Screen name="AdminBoundaryEditor" component={AdminBoundaryEditorScreen} options={{ title: 'Court outline' }} />
                {/* Court discovery stays unregistered while COURT_DISCOVERY_ENABLED
                    is false: its RPCs ship with migration_court_discovery_p1.sql. */}
                {COURT_DISCOVERY_ENABLED && (
                  <>
                    {/* The courts near you: Discover's Places tab while Discover
                        is on (CourtsScreen is its body; Courts is an alias),
                        else their own screen, as before. */}
                    {DISCOVER_ENABLED
                      ? <Stack.Screen name="Courts" component={CourtsAlias} options={DISCOVER_ALIAS_OPTIONS} />
                      : <Stack.Screen name="Courts" component={CourtsRouteScreen} options={{ title: 'Discover' }} />}
                    <Stack.Screen name="CourtDetail" component={CourtDetailScreen} options={{ title: 'Court' }} />
                  </>
                )}
                {/* Routines stay unregistered while ROUTINES_ENABLED is false:
                    their RPCs ship with migration_court_routines.sql. */}
                {ROUTINES_ENABLED && (
                  <Stack.Screen name="Routines" component={CourtRoutinesScreen} options={{ title: 'My routine' }} />
                )}
              </>
            ) : (
              <>
                <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
                {__DEV__ && <Stack.Screen name="Goldens" component={GoldensScreen} options={{ title: 'Golden screens (dev)' }} />}
                {__DEV__ && <Stack.Screen name="DevShareCards" component={DevShareCardsScreen} options={{ title: 'Share cards (dev)' }} />}
                {__DEV__ && <Stack.Screen name="DevSessionParts" component={DevSessionPartsScreen} options={{ title: 'Session parts (dev)' }} />}
                <Stack.Screen name="Register" component={RegisterScreen} options={registerOptions} />
                <Stack.Screen name="CheckEmail" component={CheckEmailScreen} options={{ headerShown: false }} />
                <Stack.Screen name="GuestJoin" component={GuestJoinScreen} options={{ title: 'Join the vote' }} />
                {REFERRALS_ENABLED && (
                  <Stack.Screen name="InviteLanding" component={InviteLandingScreen} options={{ headerShown: false }} />
                )}
              </>
            )}
            </Stack.Navigator>
            </ErrorBoundary>
          </NavigationContainer>
          </View>
          {/* Home · Play · (Check in) · Discover · Me, inside the web column. */}
          <AppNavBar signedIn={!!session} />
        </WebMaxWidth>
      )}
      {/* Spotlight onboarding tour overlay — renders above the navigator so it
          can dim/highlight any screen. No-op unless a tour is active. */}
      <SpotlightTour />
      </TourProvider>
      {/* Connectivity banner — renders null while online, so it can sit
          unconditionally next to the toast stack. */}
      <OfflineBanner />
      {/* Applies over-the-air updates on its own: checks behind the splash at
          launch and after 30+ min away (never mid-session). Null when there's
          nothing to apply, on web and in dev. */}
      <LaunchUpdateHost />
      {/* PKL-083: a resume update that couldn't reload yet: "Update ready." + Refresh. */}
      <UpdateReadyBanner />
      {/* Court arrival: watched courts, stale "At X?" notices and the
          once-a-minute check-in prompt monitor (renders nothing). */}
      {!updateRequired && phase === 'ready' && <CourtArrivalHost userId={session?.user.id ?? null} />}
      {/* Referrals: stash a link's code, claim it after sign-in (renders nothing). */}
      {REFERRALS_ENABLED && !updateRequired && phase === 'ready' && <ReferralHost />}
      {/* Floating play-session island (renders null when no session runs). */}
      {!updateRequired && phase === 'ready' && <PlayIsland signedIn={!!session} />}
      {/* The check-in owner: the bar's Check in, the 'home/' pushes, the
          island's checked-in state (renders nothing with the bar off). */}
      {!updateRequired && phase === 'ready' && <CheckinHost signedIn={!!session} />}
      {/* "Where are you playing?" (opened by openPlayStart; hidden otherwise). */}
      {!updateRequired && phase === 'ready' && <PlayStartSheetHost signedIn={!!session} />}
      {/* "Record a match or drill?" after End (hidden otherwise). */}
      {!updateRequired && phase === 'ready' && <PlayEndSheetHost signedIn={!!session} />}
      {/* Refusals the player wasn't looking at (a queued write refused later): a card
          that stays until OK. After the splash, so it never opens behind it. */}
      {!updateRequired && phase === 'ready' && splashDone && <RefusalNoticeHost />}
      {/* A badge earned: a celebration card in the same notice stack. */}
      <BadgeToast />
      {/* Web: "Email confirmed" after the confirm link, in the same stack. */}
      <EmailConfirmedBanner />
      {/* After a password reset link: "Choose a new password" (lib/passwordRecovery). */}
      <NewPasswordHost signedIn={!!session} />
      {!splashDone && (
        <SplashScreen onDone={() => setSplashDone(true)} minMs={MIN_MS} />
      )}
      {/* Pickles shower the screen on a payout (rainReward, kit 1.88). */}
      <RewardRainHost renderIcon={(size) => <Icon name="pickle" size={size} color={colors.primary} />} config={PICKLE_RAIN} />
      {/* celebrate(): confetti + a success haptic, on a Shop or My Place purchase. */}
      <CelebrationHost colors={CELEBRATION_COLORS} />
    </ToastProvider>
    </ErrorBoundary>
  );
}
