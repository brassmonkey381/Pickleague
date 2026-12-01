// "Switch mode" on the play island (PKL-098): Open play / Closed group /
// Drill, and since when: "Since start of session", or a time picked to the
// minute between this part's start and now (InlineTimeField; it opens on
// now). No preset lengths (Brian, round 3: "allow granular time picking, or
// 'since start of session'"). A time outside that range is moved to its edge
// and says so. Switch sends relabel_play_part on the live part: the session,
// its timer and its check-in carry on, and the time before becomes a part of
// its own in the old mode (Brian: "it turned out to be impromptu drilling ...
// I wanted to enter that I had been drilling for an hour").
//
// Then:
//   * the island shows the new mode and the new part's time,
//   * my check-in's plan follows from now (Closed group / Open play / Drill
//     windows, set_checkin_plan), so others at the court see it,
//   * a drill part that just ended with nothing logged asks "Log it now?"
//     here, and Log drill opens its review (log_session_drill, pickle rain
//     after the sheet closes, as everywhere else).
// "Change court or length" opens the ▶ Play sheet over the session, as Switch
// mode did before (its Start replaces the session). A live part the server
// won't relabel (started from a scheduled drill or match, or a group
// session) goes straight there too.
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@just-messin-around/expo-foundation/forms';
import { BottomSheet, Chip, SegmentedToggle, TextLink } from '@just-messin-around/expo-foundation/ui';
import { SPACE, SMALL_TEXT_MAX_SCALE } from '@just-messin-around/expo-foundation/styles';
import { textStyles } from '@just-messin-around/expo-foundation/typography';
import { formatDurationMinutes } from '@just-messin-around/expo-foundation/scheduling/timeWindows';
import { useTheme } from '../../lib/ThemeContext';
import { useToast } from '../../lib/useToast';
import { explainRefusal } from '../../lib/refusalNotices';
import { PLAY_LABEL, openPlayStart, playSession, type PlayMeta } from '../../lib/playSession';
import { getMyVisitParts, relabelPlayPart } from '../../data/playSessions';
import { getCheckinPlan, setCheckinPlan } from '../../data/courtRoutines';
import { switchToOpenPlan } from '../../lib/courtRoutineRules';
import { loggedDrillDraftId } from '../../lib/sessionAdds';
import {
  PART_MODES,
  PART_MODE_LABEL,
  canEditPart,
  endedDrillToLog,
  partModeOf,
  placeClockTime,
  switchedNote,
  toMinute,
  type PartMode,
  type SessionPart,
  clockFull,
} from '../../lib/sessionParts';
import InlineTimeField from './InlineTimeField';
import DrillReviewModal, { type ReviewableDrill } from '../DrillReviewModal';
import DrillShareStudio, { type DrillShareTarget } from '../share/DrillShareStudio';

const MODE_OPTIONS = PART_MODES.map((m) => ({ value: m, label: PART_MODE_LABEL[m] }));

export default function SwitchModeSheet({
  open,
  onClose,
  checkinId,
  venue,
  live,
  previewToLog,
  previewFromMinAgo,
}: {
  open: boolean;
  onClose: () => void;
  /** My open check-in, when the session has one: its plan follows the switch. */
  checkinId: string | null;
  venue: { id: string; name: string } | null;
  /** The running session (the island's): its id, when its part started, its meta. */
  live: { id: string; startedAtMs: number; meta: PlayMeta } | null;
  /** Dev preview only (/dev/session-parts): open on "Log it now?" for this part. */
  previewToLog?: SessionPart | null;
  /** Dev preview only: open with the picker this many minutes before now. */
  previewFromMinAgo?: number;
}) {
  const { colors: c } = useTheme();
  const t = textStyles(c);
  const toast = useToast();
  const meta = live?.meta ?? null;
  const liveId = live?.id ?? null;
  const startedAtMs = live?.startedAtMs ?? Date.now();
  const current: PartMode | null = meta ? partModeOf({ kind: meta.kind, playMode: meta.playMode ?? null }) : null;

  const [mode, setMode] = useState<PartMode>('drill');
  // When the new mode started; null: now (the picker shows the current minute).
  const [fromMs, setFromMs] = useState<number | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A drill part that just ended: "Log it now?"
  const [toLog, setToLog] = useState<SessionPart | null>(null);
  const [logging, setLogging] = useState<ReviewableDrill | null>(null);
  const [drillShare, setDrillShare] = useState<DrillShareTarget | null>(null);

  const editable = !!meta && !!liveId && canEditPart({ kind: meta.kind, sourceId: meta.sourceId, endedAt: null }, Date.now());

  useEffect(() => {
    if (!open) return;
    setMode(current === 'drill' ? 'open' : 'drill');
    setFromMs(previewFromMinAgo != null ? toMinute(Date.now() - previewFromMinAgo * 60_000) : null);
    setMoved(null);
    setError(null);
    setBusy(false);
    setToLog(previewToLog ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const fromStart = fromMs != null && fromMs <= startedAtMs;
  const pickFrom = (h: number, m: number) => {
    const now = Date.now();
    const placed = placeClockTime(h, m, fromMs ?? now, startedAtMs, now);
    // The current minute (or later) is "now".
    setFromMs(placed.ms >= toMinute(now) ? null : placed.ms);
    setMoved(
      placed.clamped
        ? `Moved to ${clockFull(new Date(placed.ms))}: pick a time between ${clockFull(new Date(startedAtMs))} and now.`
        : null,
    );
  };

  const changeCourtOrLength = () => {
    onClose();
    // After this sheet has slid away: one modal at a time on iOS.
    setTimeout(() => openPlayStart({ switching: true, ...(venue ? { venue } : {}) }), 350);
  };

  // A part the server won't relabel: the old way, straight away.
  useEffect(() => {
    if (open && !editable) changeCourtOrLength();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editable]);

  const doSwitch = async () => {
    if (!liveId || !meta || busy) return;
    const from = new Date(fromMs ?? Date.now());
    setBusy(true);
    setError(null);
    try {
      const before = await getMyVisitParts(liveId).catch(() => null);
      const r = await relabelPlayPart({ id: liveId, mode, from });
      if (!r.success) {
        setBusy(false);
        setError(r.message);
        return;
      }
      const after = await getMyVisitParts(liveId).catch(() => null);
      const live = after?.parts.find((p) => p.id === liveId);
      // Still mine and still running: the island shows the new part.
      const cur = playSession.get();
      if (cur.id === liveId && cur.meta) {
        const kind = mode === 'drill' ? 'drill' : 'open_play';
        playSession.start(
          liveId,
          { ...(cur.meta as PlayMeta), kind, label: mode === 'closed' ? PART_MODE_LABEL.closed : PLAY_LABEL[kind], playMode: mode === 'drill' ? null : mode, recorded: undefined },
          live ? Date.parse(live.startedAt) : from.getTime(),
        );
      }
      // Others at the court see the new mode from now (best effort).
      if (checkinId) {
        void getCheckinPlan(checkinId)
          .then((plan) => {
            const next = plan ? switchToOpenPlan(plan, new Date(), mode) : null;
            return next ? setCheckinPlan(checkinId, next.plannedEnd, next.windows) : null;
          })
          .catch(() => {});
      }
      toast.success(switchedNote(mode, live ? Date.parse(live.startedAt) : from.getTime(), Date.now(), clockFull));
      setBusy(false);
      const drill = endedDrillToLog(before, after, liveId, Date.now());
      if (drill) setToLog(drill);
      else onClose();
    } catch (e) {
      setBusy(false);
      setError(explainRefusal(e, "Couldn't switch. Try again.", {}));
    }
  };

  const logNow = () => {
    const p = toLog;
    onClose();
    if (!p) return;
    const len = Math.round((Date.parse(p.endedAt ?? p.startedAt) - Date.parse(p.startedAt)) / 60_000);
    setTimeout(() => {
      setLogging({ id: loggedDrillDraftId(p.id), partner_name: '', logForPlaySession: p.id, heading: `Your drill, ${formatDurationMinutes(len)}` });
    }, 350);
  };

  const fromLabel = fromMs == null ? 'from now' : `since ${clockFull(new Date(fromMs))}`;

  return (
    <>
      <BottomSheet visible={open && editable} onClose={onClose} title={toLog ? 'Your drill part ended' : 'Switch mode'}>
        {toLog ? (
          <View style={S.body}>
            <Text style={t.sub}>
              {`Drill, ${clockFull(new Date(toLog.startedAt))}–${clockFull(new Date(toLog.endedAt ?? toLog.startedAt))}. Log it now, or later from the end sheet or Me › Play history.`}
            </Text>
            <View style={S.actions}>
              <Button title="Log drill" variant="success" onPress={logNow} />
              <Button title="Later" variant="outline" onPress={onClose} />
            </View>
          </View>
        ) : (
          <View style={S.body}>
            {current ? <Text style={t.sub}>{`Now: ${PART_MODE_LABEL[current]}, since ${clockFull(new Date(startedAtMs))}`}</Text> : null}
            <Text style={[t.label, S.heading]}>Switch to</Text>
            <SegmentedToggle options={MODE_OPTIONS} value={mode} onChange={setMode} size="sm" fullWidth />
            <Text style={[t.label, S.heading]}>Since when?</Text>
            <View style={S.chips}>
              <Chip
                label="Since start of session"
                selected={fromStart}
                onPress={() => {
                  setFromMs(startedAtMs);
                  setMoved(null);
                }}
                maxFontSizeMultiplier={SMALL_TEXT_MAX_SCALE}
              />
            </View>
            <View style={S.timeRow}>
              <Text style={[t.body, S.timeLabel]}>Started at</Text>
              <InlineTimeField
                value={new Date(fromMs ?? toMinute(Date.now()))}
                minimumDate={new Date(startedAtMs)}
                maximumDate={new Date()}
                onChange={pickFrom}
                accessibilityLabel="Started at"
              />
              {fromMs == null ? <Text style={[t.meta, { color: c.textSub }]}>Now</Text> : null}
            </View>
            {moved ? <Text style={[t.meta, { color: c.textSub }]} accessibilityLiveRegion="polite">{moved}</Text> : null}
            {fromMs != null ? (
              <Text style={[t.meta, { color: c.textSub }]}>
                {`Your time before that stays ${current ? PART_MODE_LABEL[current].toLowerCase() : 'as it was'}.`}
              </Text>
            ) : null}
            {error ? <Text style={[t.meta, { color: c.danger }]} accessibilityLiveRegion="polite">{error}</Text> : null}
            <View style={S.actions}>
              <Button
                title={`Switch to ${PART_MODE_LABEL[mode].toLowerCase()} ${fromLabel}`}
                variant="success"
                onPress={() => void doSwitch()}
                loading={busy}
                disabled={busy || (mode === current && fromMs == null)}
              />
              <TextLink label="Change court or length" onPress={changeCourtOrLength} style={S.link} />
            </View>
          </View>
        )}
      </BottomSheet>
      <DrillReviewModal
        session={logging}
        onClose={() => setLogging(null)}
        onSubmitted={() => setLogging(null)}
        onShare={(drillSessionId) => setTimeout(() => setDrillShare({ drillSessionId }), 350)}
      />
      <DrillShareStudio target={drillShare} onClose={() => setDrillShare(null)} />
    </>
  );
}

const S = StyleSheet.create({
  body: { gap: SPACE.sm, paddingBottom: SPACE.sm },
  heading: { marginTop: SPACE.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.xs },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, minHeight: 44 },
  timeLabel: { minWidth: 80 },
  actions: { gap: SPACE.sm, marginTop: SPACE.sm },
  link: { alignSelf: 'center', minHeight: 44 },
});
