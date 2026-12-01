// "Change this part" (PKL-098): the mode and times of one finished part of a
// session, from the end sheet's parts list and from Play history. Mode: Open
// play / Closed group / Drill. When: "The whole part", or From and To picked
// to the minute (InlineTimeField), kept inside the part: a time outside it is
// moved to its edge and says so (Brian, round 3: "allow granular time
// picking ... as well as a time range within the start time and current
// time"; no preset lengths). Save sends relabel_play_part; the rest of the
// part keeps its mode, and the server joins neighbours that end up the same.
// A refusal shows its why here.
//
// The live part changes from the island's Switch mode (SwitchModeSheet).
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@just-messin-around/expo-foundation/forms';
import { BottomSheet, Chip, SegmentedToggle } from '@just-messin-around/expo-foundation/ui';
import { SPACE, SMALL_TEXT_MAX_SCALE } from '@just-messin-around/expo-foundation/styles';
import { textStyles } from '@just-messin-around/expo-foundation/typography';
import { formatDurationMinutes } from '@just-messin-around/expo-foundation/scheduling/timeWindows';
import { useTheme } from '../../lib/ThemeContext';
import { explainRefusal } from '../../lib/refusalNotices';
import { relabelPlayPart } from '../../data/playSessions';
import {
  PART_MODES,
  PART_MODE_LABEL,
  clockFull,
  partLabel,
  partModeOf,
  placeClockTime,
  rangeProblem,
  type PartMode,
  type RelabelResult,
  type SessionPart,
} from '../../lib/sessionParts';
import InlineTimeField from './InlineTimeField';

const MODE_OPTIONS = PART_MODES.map((m) => ({ value: m, label: PART_MODE_LABEL[m] }));

export default function PartEditSheet({
  part,
  onClose,
  onSaved,
  previewMode,
  previewRange,
}: {
  /** The finished part to change; null: closed. */
  part: SessionPart | null;
  onClose: () => void;
  onSaved: (r: RelabelResult, mode: PartMode) => void;
  /** Dev preview only (/dev/session-parts): open on this mode and these minutes into / before the end of the part. */
  previewMode?: PartMode;
  previewRange?: { fromMin: number; toMinBeforeEnd: number };
}) {
  const { colors: c } = useTheme();
  const t = textStyles(c);
  const startMs = part ? Date.parse(part.startedAt) : 0;
  const endMs = part?.endedAt ? Date.parse(part.endedAt) : 0;
  const current = part ? partModeOf(part) : null;

  const [mode, setMode] = useState<PartMode>('drill');
  const [range, setRange] = useState({ fromMs: 0, toMs: 0 });
  const [moved, setMoved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A new part: start from "another mode, the whole part".
  useEffect(() => {
    if (!part) return;
    setMode(previewMode ?? (current === 'drill' ? 'open' : 'drill'));
    setRange(
      previewRange
        ? { fromMs: startMs + previewRange.fromMin * 60_000, toMs: endMs - previewRange.toMinBeforeEnd * 60_000 }
        : { fromMs: startMs, toMs: endMs },
    );
    setMoved(null);
    setError(null);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part?.id]);

  const whole = range.fromMs <= startMs && range.toMs >= endMs;
  const problem = rangeProblem(range.fromMs, range.toMs);
  const unchanged = whole && mode === current;
  const minutes = Math.round((range.toMs - range.fromMs) / 60_000);

  const pick = (which: 'from' | 'to', h: number, m: number) => {
    const ref = which === 'from' ? range.fromMs : range.toMs;
    const placed = placeClockTime(h, m, ref, startMs, endMs);
    setRange((r) => (which === 'from' ? { ...r, fromMs: placed.ms } : { ...r, toMs: placed.ms }));
    setMoved(
      placed.clamped
        ? `Moved to ${clockFull(new Date(placed.ms))}: this part ran ${clockFull(new Date(startMs))}–${clockFull(new Date(endMs))}.`
        : null,
    );
  };

  const save = async () => {
    if (!part || busy || problem) return;
    setBusy(true);
    setError(null);
    try {
      const r = await relabelPlayPart({
        id: part.id,
        mode,
        from: range.fromMs > startMs ? new Date(range.fromMs) : null,
        to: range.toMs < endMs ? new Date(range.toMs) : null,
      });
      setBusy(false);
      if (!r.success) {
        setError(r.message);
        return;
      }
      onSaved(r, mode);
    } catch (e) {
      setBusy(false);
      setError(explainRefusal(e, "Couldn't change it. Try again.", {}));
    }
  };

  return (
    <BottomSheet visible={!!part} onClose={onClose} title="Change this part">
      {part ? (
        <View style={S.body}>
          <Text style={t.sub}>{`${partLabel(part)}, ${clockFull(new Date(startMs))}–${clockFull(new Date(endMs))}`}</Text>

          <Text style={[t.label, S.heading]}>What were you doing?</Text>
          <SegmentedToggle options={MODE_OPTIONS} value={mode} onChange={setMode} size="sm" fullWidth />

          <Text style={[t.label, S.heading]}>When?</Text>
          <View style={S.chips}>
            <Chip
              label="The whole part"
              selected={whole}
              onPress={() => {
                setRange({ fromMs: startMs, toMs: endMs });
                setMoved(null);
              }}
              maxFontSizeMultiplier={SMALL_TEXT_MAX_SCALE}
            />
          </View>
          <View style={S.timeRow}>
            <Text style={[t.body, S.timeLabel]}>From</Text>
            <InlineTimeField
              value={new Date(range.fromMs)}
              minimumDate={new Date(startMs)}
              maximumDate={new Date(endMs)}
              onChange={(h, m) => pick('from', h, m)}
              accessibilityLabel="From"
            />
          </View>
          <View style={S.timeRow}>
            <Text style={[t.body, S.timeLabel]}>To</Text>
            <InlineTimeField
              value={new Date(range.toMs)}
              minimumDate={new Date(startMs)}
              maximumDate={new Date(endMs)}
              onChange={(h, m) => pick('to', h, m)}
              accessibilityLabel="To"
            />
          </View>
          {moved ? <Text style={[t.meta, { color: c.textSub }]} accessibilityLiveRegion="polite">{moved}</Text> : null}

          <Text style={[t.body, S.preview]}>
            {`${PART_MODE_LABEL[mode]}, ${clockFull(new Date(range.fromMs))}–${clockFull(new Date(range.toMs))} (${formatDurationMinutes(Math.max(minutes, 0))})`}
          </Text>
          {!whole && !problem ? (
            <Text style={[t.meta, { color: c.textSub }]}>The rest of this part stays {partLabel(part).toLowerCase()}.</Text>
          ) : null}
          {problem ? <Text style={[t.meta, { color: c.danger }]} accessibilityLiveRegion="polite">{problem}</Text> : null}
          {error ? <Text style={[t.meta, { color: c.danger }]} accessibilityLiveRegion="polite">{error}</Text> : null}

          <View style={S.actions}>
            <Button title="Save" variant="success" onPress={() => void save()} loading={busy} disabled={unchanged || busy || !!problem} />
            <Button title="Cancel" variant="outline" onPress={onClose} />
          </View>
        </View>
      ) : null}
    </BottomSheet>
  );
}

const S = StyleSheet.create({
  body: { gap: SPACE.sm, paddingBottom: SPACE.sm },
  heading: { marginTop: SPACE.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.xs },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, minHeight: 44 },
  timeLabel: { width: 48 },
  preview: { marginTop: SPACE.sm },
  actions: { gap: SPACE.sm, marginTop: SPACE.sm },
});
