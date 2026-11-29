import { describe, expect, it, vi } from 'vitest';
// The kit's /platform barrel pulls in react-native; use its reload-safety module alone.
vi.mock('@just-messin-around/expo-foundation/platform', () => import('../../../node_modules/@just-messin-around/expo-foundation/src/platform/reloadSafety'));
vi.mock('../playSession', () => {
  let status = 'idle'; const subs: ((s: { status: string }) => void)[] = [];
  return { playSession: { get: () => ({ status }), subscribe: (fn: (s: { status: string }) => void) => { subs.push(fn); return () => {}; },
    _set: (s: string) => { status = s; subs.forEach((f) => f({ status })); } } };
});
import { isSafeToReload, reloadBlockers } from '@just-messin-around/expo-foundation/platform';
import { routeBlocksReload, syncRouteReloadHold, watchPlayReloadHold } from '../reloadSafety';
import { playSession } from '../playSession';

describe('reloadSafety (PKL-083, kit 1.131 holds)', () => {
  it('forms block reloads, browsing screens do not', () => {
    expect(routeBlocksReload('MatchEntry')).toBe(true);
    expect(routeBlocksReload('CreateTournament')).toBe(true);
    expect(routeBlocksReload('Home')).toBe(false);
    expect(routeBlocksReload(undefined)).toBe(false);
  });
  it('the route hold follows navigation', () => {
    expect(isSafeToReload()).toBe(true);
    syncRouteReloadHold('MatchEntry');
    expect(isSafeToReload()).toBe(false);
    syncRouteReloadHold('CreateTournament');
    expect(reloadBlockers().length).toBe(1);
    syncRouteReloadHold('Home');
    expect(isSafeToReload()).toBe(true);
  });
  it('a running play session holds reloads', () => {
    watchPlayReloadHold();
    (playSession as unknown as { _set: (s: string) => void })._set('active');
    expect(isSafeToReload()).toBe(false);
    (playSession as unknown as { _set: (s: string) => void })._set('idle');
    expect(isSafeToReload()).toBe(true);
  });
});
