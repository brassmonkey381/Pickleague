// PKL-098 DEV-ONLY: every session-parts path with fixture data, so a script
// can screenshot them on the web for Brian's review. Registered only when
// __DEV__, at /dev/session-parts/<scene>. No sign-in, no reads or writes
// (the sheets' Save and Switch would call the server; don't tap them here).
//   switch       the island's Switch mode: Drill since 1 hr ago
//   switch-log   after switching away from a drill: "Log it now?"
//   end          the end sheet of a 2-part session (open play, then drill)
//   end-single   the end sheet of a 1-part session: "Change mode or times"
//   edit         Edit a part: Drill, from 10 minutes in to the end
//   edit-custom  Edit a part: Drill, a range inside it
//   history      Play history with a 2-part session
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { textStyles } from '@just-messin-around/expo-foundation/typography';
import { SPACE } from '@just-messin-around/expo-foundation/styles';
import { useTheme } from '../lib/ThemeContext';
import SwitchModeSheet from '../components/play/SwitchModeSheet';
import PartEditSheet from '../components/play/PartEditSheet';
import PlayEndSheetHost from '../components/play/PlayEndSheet';
import { PlayHistoryList } from './PlayHistoryScreen';
import type { SessionPart } from '../lib/sessionParts';
import type { PlayHistoryRow } from '../lib/playHistory';
import type { RootStackParamList } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'DevSessionParts'>;

const MIN = 60_000;
// Brian's case: an auto check-in at "70 minutes ago", drilling for the last hour.
const NOW = Math.floor(Date.now() / (5 * MIN)) * 5 * MIN;
const iso = (ms: number) => new Date(ms).toISOString();

function part(id: string, kind: 'open_play' | 'drill', startMin: number, endMin: number | null, extra: Partial<SessionPart> = {}): SessionPart {
  return {
    id, kind, playMode: null, sourceId: null,
    startedAt: iso(NOW - startMin * MIN), endedAt: endMin == null ? null : iso(NOW - endMin * MIN),
    valid: false, validReason: 'no_match_or_drill', drillLogged: false, ...extra,
  };
}

const HEAD = part('p-head', 'open_play', 70, 60);
const DRILL = part('p-drill', 'drill', 60, 0);

function histRow(id: string, kind: 'open_play' | 'drill', startMin: number, endMin: number, visitId: string, extra: Partial<PlayHistoryRow> = {}): PlayHistoryRow {
  return {
    id, kind, venueId: 'v', venueName: 'Lakeside Park', startedAt: iso(NOW - startMin * MIN), endedAt: iso(NOW - endMin * MIN),
    valid: false, validReason: 'no_match_or_drill', atCourt: true, rewardsPending: false, matchCount: 0,
    visitId, playMode: null, sourceId: null, ...extra,
  };
}

const HISTORY: PlayHistoryRow[] = [
  histRow('h-drill', 'drill', 60, 0, 'visit-1'),
  histRow('h-head', 'open_play', 70, 60, 'visit-1'),
  histRow('h-old', 'open_play', 26 * 60, 24 * 60, 'visit-0', { valid: true, validReason: 'linked_match', matchCount: 3, playMode: 'closed' }),
];

const noop = () => {};

export default function DevSessionPartsScreen({ route }: Props) {
  const { colors: c } = useTheme();
  const t = textStyles(c);
  const scene = route.params?.scene ?? 'switch';

  const backdrop = (line: string) => (
    <View style={[S.page, { backgroundColor: c.bg }]}>
      <Text style={t.title}>PKL-098 preview: {scene}</Text>
      <Text style={t.sub}>{line}</Text>
    </View>
  );

  if (scene === 'history') {
    return (
      <View style={[S.fill, { backgroundColor: c.bg }]}>
        <PlayHistoryList previewRows={HISTORY} />
      </View>
    );
  }
  if (scene === 'end' || scene === 'end-single') {
    const single = scene === 'end-single';
    return (
      <>
        {backdrop('The end sheet after Check out')}
        <PlayEndSheetHost
          signedIn
          preview={{
            ended: { id: single ? 'p-one' : DRILL.id, kind: single ? 'open_play' : 'drill', sourceId: null, startedAtMs: NOW - (single ? 70 : 60) * MIN, endedAtMs: NOW, recorded: null },
            parts: single ? [part('p-one', 'open_play', 70, 0)] : [HEAD, DRILL],
          }}
        />
      </>
    );
  }
  if (scene === 'edit' || scene === 'edit-custom') {
    return (
      <>
        {backdrop('Edit a part, from the end sheet or Play history')}
        <PartEditSheet
          part={part('p-one', 'open_play', 70, 0)}
          onClose={noop}
          onSaved={noop}
          previewMode="drill"
          previewRange={scene === 'edit' ? { fromMin: 10, toMinBeforeEnd: 0 } : { fromMin: 15, toMinBeforeEnd: 23 }}
        />
      </>
    );
  }
  const live = {
    id: 'p-live',
    startedAtMs: NOW - 70 * MIN,
    meta: { kind: 'open_play' as const, label: 'Open play', sourceId: null, venueId: 'v', venueName: 'Lakeside Park' },
  };
  return (
    <>
      {backdrop('The play island: Open play, 1:10:00, Lakeside Park')}
      <SwitchModeSheet
        open
        onClose={noop}
        checkinId={null}
        venue={{ id: 'v', name: 'Lakeside Park' }}
        live={live}
        previewToLog={scene === 'switch-log' ? part('p-drill-ended', 'drill', 60, 0) : null}
        previewFromMinAgo={scene === 'switch' ? 60 : undefined}
      />
    </>
  );
}

const S = StyleSheet.create({
  fill: { flex: 1 },
  page: { flex: 1, padding: SPACE.lg, gap: SPACE.sm },
});
