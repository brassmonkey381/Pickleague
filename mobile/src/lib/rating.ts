// In-app rating prompt (the foundation's noteGoodMoment), the app's only policy. Good moments: a saved match score, a
// confirmed result, a court check-in that went through. The third one asks (Brian 11-29), then
// not again for 120 days. iOS decides whether the sheet really shows (at most 3 a year) and never says if it did, so
// Settings keeps a "Rate Pickleague" row that always opens the listing. Asked after the score screen has closed, so
// the sheet never lands on a moving screen or mid-form.
import { Platform } from 'react-native';
import { noteGoodMoment } from '@just-messin-around/expo-foundation/platform';
import { APP_STORE_URL } from './appStore';

export const RATING_POLICY = { storageKey: 'pickleague_review', minMoments: 3, cooldownDays: 120, maxAsksPerYear: 3 };

/** The App Store's "write a review" page for this app (iOS only; Android has no listing yet). */
export const WRITE_REVIEW_URL = Platform.OS === 'ios' ? `${APP_STORE_URL}?action=write-review` : null;

/** Count a good moment and maybe ask. Fire and forget: it never throws and never blocks the caller. */
export function noteRatingMoment(): void {
  void noteGoodMoment(RATING_POLICY).catch(() => false);
}
