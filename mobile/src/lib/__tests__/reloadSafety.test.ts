import { describe, expect, it, vi } from 'vitest';
vi.mock('../navigationRef', () => ({ navigationRef: { isReady: () => false, getCurrentRoute: () => undefined } }));
import { holdReload, isSafeToReload, reloadSafeFor } from '../reloadSafety';

describe('reloadSafety (PKL-083)', () => {
  it('is safe on browsing screens', () => {
    expect(reloadSafeFor('Home', 0)).toBe(true);
    expect(reloadSafeFor('TournamentDetail', 0)).toBe(true);
    expect(reloadSafeFor(undefined, 0)).toBe(true);
  });
  it('is unsafe mid score entry, a form or tournament setup', () => {
    expect(reloadSafeFor('MatchEntry', 0)).toBe(false);
    expect(reloadSafeFor('CreateTournament', 0)).toBe(false);
    expect(reloadSafeFor('CreateEvent', 0)).toBe(false);
  });
  it('a hold blocks reloads until released', () => {
    expect(isSafeToReload()).toBe(true);
    const release = holdReload('sheet');
    expect(isSafeToReload()).toBe(false);
    release();
    expect(isSafeToReload()).toBe(true);
  });
});
