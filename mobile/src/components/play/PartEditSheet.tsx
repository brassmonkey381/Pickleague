// "Change this part" (PKL-098): the mode and times of one finished part of a
// session, from the end sheet's parts list and from Play history. Mode: Open
// play / Closed group / Drill. Which time: the whole part, its last or first
// 15 / 30 / 60 minutes, or exact times in 5-minute steps (steppers, not a
// time list: a second modal can't open over this sheet on iOS). Save sends
// relabel_play_part; the rest of the part keeps its mode, and the server
// joins neighbours that end up the same. A refusal shows its why here.
//
// The live part changes from the island's Switch mode (SwitchModeSheet).
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@just-messin-around/expo-foundation/forms';
import { BottomSheet, Chip, SegmentedToggle } from '@just-messin-around/expo-foundation/ui';
import { SPACE, SMALL_TEXT_MAX_SCALE } from '@just-messin-around/expo-foundation/styles';
import { textStyles } from '@just-messin-around/expo-foundation/typography';
import { formatDurationMinutes } from '@just-messin-around/expo-foundation/scheduling/timeWindows';
import { useTheme } from '../../lib/ThemeContext';
import { shortTime } from '../../lib/agenda';
import { explainRefusal } from '../../lib/refusalNotices';
import { relabelPlayPart } from '../../data/playSessions';
import {
  PART_MODES,
  PART_MODE_LABEL,
  editSpanOptions,
  editSpanRange,
  partLabel,
  partModeOf,
  stepEditTime,
  type PartMode,
  type RelabelResult,
  type SessionPart,
} from '../../lib/sessionParts';

const MODE_OPTIONS = PART_MODES.map((m) => ({ value: m, label: PART_MODE_LABEL[m] }));

export default function PartEditSheet({
  part,
  onClose,
  onSaved,
  previewMode,
  previewSpan,
}: {
  /** The finished part to change; null: closed. */
  part: SessionPart | null;
  onClose: () => void;
  onSaved: (r: RelabelResult, mode: PartMode) => void;
  /** Dev preview only (/dev/session-parts): open on this mode and "When?" pick. */
  previewMode?: PartMode;
  previewSpan?: string;
}) {
  const { colors: c } = useTheme();
  const t = textStyles(c);
  const startMs = part ? Date.parse(part.startedAt) : 0;
  const endMs = part?.endedAt ? Date.parse(part.endedAt) : 0;
  const lenMin = Math.round((endMs - startMs) / 60_000);
  const spans = useMemo(() => editSpanOptions(lenMin), [lenMin]);
  const current = part ? partModeOf(part) : null;

  const [mode, setMode] = useState<PartMode>('drill');
  const [spanKey, setSpanKey] = useState('whole');
  const [range, setRange] = useState({ fromMs: 0, toMs: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A new part: start from "another mode, the whole part".
  useEffect(() => {
    if (!part) return;
    setMode(previewMode ?? (current === 'drill' ? 'open' : 'drill'));
    setSpanKey('whole');
    setRange({ fromMs: startMs, toMs: endMs });
    setError(null);
    setBusy(false);
    if (previewSpan) {
      const o = spans.find((x) => x.key === previewSpan);
      setSpanKey(previewSpan);
      const r = o ? editSpanRange(o.span, o.minutes, { startedAtMs: startMs, endedAtMs: endMs }) : null;
      if (r) setRange(r);
      else if (previewSpan === 'custom') setRange({ fromMs: startMs + 10 * 60_000, toMs: endMs - 20 * 60_000 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part?.id]);

  const pickSpan = (key: string) => {
    setSpanKey(key);
    const o = spans.find((x) => x.key === key);
    const r = o ? editSpanRange(o.span, o.minutes, { startedAtMs: startMs, endedAtMs: endMs }) : null;
    if (r) setRange(r);
  };
  const step = (which: 'from' | 'to', dir: number) => {
    setRange((r) => stepEditTime(which, dir, r, { startedAtMs: startMs, endedAtMs: endMs }));
  };

  const whole = range.fromMs <= startMs && range.toMs >= endMs;
  const unchanged = whole && mode === current;
  const minutes = Math.round((range.toMs - range.fromMs) / 60_000);

  const save = async () => {
    if (!part || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await relabelPlayPart({
        id: part.id,
        mode,
        from: range.fromMs > startMs ? new Date(range.fromMs) : null,
        to: range.toMs < endMs ? new Date(range.toMs) : null,
      });
      if (!r.success) {
        setError(r.message);
        setBusy(false);
        return;
      }
      setBusy(false);
      onSaved(r, mode);
    } catch (e) {
      setBusy(false);
      setError(explainRefusal(e, "Couldn't change it. Try again.", {}));
    }
  };

  const stepper = (which: 'from' | 'to') => {
    const at = which === 'from' ? range.fromMs : range.toMs;
    const label = which === 'from' ? 'From' : 'To';
    return (
      <View style={S.stepRow}>
        <Text style={[t.body, S.stepLabel]}>{label}</Text>
        <Button title="−5" size="sm" variant="outline" onPress={() => step(which, -5)} accessibilityLabel={`${label} 5 minutes earlier`} />
        <Text style={[t.title, S.stepTime]} accessibilityLiveRegion="polite">{shortTime(new Date(at))}</Text>
        <Button title="+5" size="sm" variant="outline" onPress={() => step(which, 5)} accessibilityLabel={`${label} 5 minutes later`} />
      </View>
    );
  };

  return (
    <BottomSheet visible={!!part} onClose={onClose} title="Change this part">
      {part ? (
        <View style={S.body}>
          <Text style={t.sub}>
            {`${partLabel(part)}, ${shortTime(new Date(startMs))}–${shortTime(new Date(endMs))}`}
          </Text>

          <Text style={[t.label, S.heading]}>What were you doing?</Text>
          <SegmentedToggle options={MODE_OPTIONS} value={mode} onChange={setMode} size="sm" fullWidth />

          <Text style={[t.label, S.heading]}>When?</Text>
          <View style={S.chips}>
            {spans.map((o) => (
              <Chip
                key={o.key}
                label={o.label}
                selected={spanKey === o.key}
                onPress={() => pickSpan(o.key)}
                maxFontSizeMultiplier={SMALL_TEXT_MAX_SCALE}
              />
            ))}
          </View>
          {spanKey === 'custom' ? (
            <View style={S.steppers}>
              {stepper('from')}
              {stepper('to')}
            </View>
          ) : null}

          <Text style={[t.body, S.preview]}>
            {`${PART_MODE_LABEL[mode]}, ${shortTime(new Date(range.fromMs))}–${shortTime(new Date(range.toMs))} (${formatDurationMinutes(minutes)})`}
          </Text>
          {!whole ? (
            <Text style={[t.meta, { color: c.textSub }]}>The rest of this part stays {partLabel(part).toLowerCase()}.</Text>
          ) : null}
          {error ? <Text style={[t.meta, { color: c.danger }]} accessibilityLiveRegion="polite">{error}</Text> : null}

          <View style={S.actions}>
            <Button title="Save" variant="success" onPress={() => void save()} loading={busy} disabled={unchanged || busy} />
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
  steppers: { gap: SPACE.xs, marginTop: SPACE.xs },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  stepLabel: { width: 44 },
  stepTime: { minWidth: 84, textAlign: 'center' },
  preview: { marginTop: SPACE.sm },
  actions: { gap: SPACE.sm, marginTop: SPACE.sm },
});
