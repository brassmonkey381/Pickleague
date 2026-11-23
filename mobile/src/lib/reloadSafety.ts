// PKL-083: when may an over-the-air update reload the app? The kit's update piece (EXF-020) asks isSafeToReload()
// before applying an update found on resume; when it says no, the kit waits or shows "Update ready, tap to refresh".
// A reload throws away whatever is on screen, so it is unsafe on any screen where the player is typing or setting
// something up (score entry, a form, tournament or event setup), and while any screen holds a reload hold
// (holdReload(), for a sheet or an edit mode inside a screen that is otherwise safe).
import { navigationRef } from './navigationRef';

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

const holds = new Set<symbol>();

/** Hold off reloads (an open form sheet, tournament setup inside TournamentDetail). Call the returned function to release. */
export function holdReload(reason = 'hold'): () => void {
  const key = Symbol(reason);
  holds.add(key);
  return () => { holds.delete(key); };
}

/** Pure rule, for tests: no hold, and the current route is not a form. */
export function reloadSafeFor(routeName: string | undefined, holdCount: number): boolean {
  if (holdCount > 0) return false;
  return !routeName || !UNSAFE_RELOAD_ROUTES.has(routeName);
}

/** The kit's isSafeToReload hook. */
export function isSafeToReload(): boolean {
  const route = navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
  return reloadSafeFor(route, holds.size);
}
