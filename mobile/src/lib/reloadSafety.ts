// PKL-083: when may an over-the-air update reload the app? The kit (1.131, EXF-020) keeps one list of reload holds;
// its LaunchUpdateGate reloads after a resume download only when there are none, otherwise it shows "Update ready".
// PickLeague adds two holds: the screen on top is a form (score entry, tournament or event setup, ...), and a play
// session is running. Screens can add their own with the kit's holdReload / useHoldReload.
import { holdReload } from '@just-messin-around/expo-foundation/platform';
import { playSession } from './playSession';

/** Screens where a reload loses work in progress. */
export const UNSAFE_RELOAD_ROUTES: ReadonlySet<string> = new Set([
  'MatchEntry',          // mid score entry
  'CreateTournament',    // tournament setup
  'CreateEvent',         // event / play-day setup
  'SubmitVenue',
  'AdminBoundaryEditor',
  'MyPlaceLayout',
  'GiftPickles',
  'Register',
  'UpgradeAccount',
  'HomeLocation',
  'Availability',
]);

/** Pure rule, for tests. */
export function routeBlocksReload(routeName: string | undefined): boolean {
  return !!routeName && UNSAFE_RELOAD_ROUTES.has(routeName);
}

let releaseRoute: (() => void) | null = null;
/** Call on every navigation change (AppNavigator onReady / onStateChange). */
export function syncRouteReloadHold(routeName: string | undefined): void {
  const block = routeBlocksReload(routeName);
  if (block && !releaseRoute) releaseRoute = holdReload(`form: ${routeName}`);
  else if (!block && releaseRoute) { releaseRoute(); releaseRoute = null; }
}

let releasePlay: (() => void) | null = null;
const syncPlay = (status: string) => {
  const busy = status !== 'idle';
  if (busy && !releasePlay) releasePlay = holdReload('play session');
  else if (!busy && releasePlay) { releasePlay(); releasePlay = null; }
};
/** A running play session holds reloads (was LaunchUpdateHost's canApply). Call once at startup; returns unsubscribe. */
export function watchPlayReloadHold(): () => void {
  syncPlay(playSession.get().status);
  return playSession.subscribe((s) => syncPlay(s.status));
}
