// Session parts (PKL-098; supabase/migration_session_parts.sql). Pure, so
// vitest covers it.
//
// Brian, 2026-11-30: "I came into an auto checked in session and it turned
// out to be impromptu drilling. I wanted to enter that I had been drilling
// for an hour, but I was in open play mode the whole time. I switched to
// drilling and I had no option to actually enter a review for an impromptu
// drill session."
//
// A visit (one stay at the courts) is made of parts, each with its own mode
// (open play, closed group, drill) and times. relabel_play_part gives a
// stretch of one part another mode: "Switch mode" on the island (from now, or
// from 15 / 30 / 60 minutes ago, or since the start), and Edit on a part in
// the end sheet and Play history (the whole part, its last or first stretch,
// or exact times). Each part then logs or reviews its own drill or match; one
// drill counts per visit.
import type { PlayKind } from '../data/playSessions';
import { MIN_SESSION_MS } from './sessionValidity';
import { LATE_ADD_MS } from './sessionAdds';

/** The modes a part can take (relabel_play_part's p_mode). */
export type PartMode = 'open' | 'closed' | 'drill';
export const PART_MODES: readonly PartMode[] = ['open', 'closed', 'drill'];
export const PART_MODE_LABEL: Record<PartMode, string> = { open: 'Open play', closed: 'Closed group', drill: 'Drill' };

export type SessionPart = {
  id: string;
  kind: PlayKind;
  /** 'open' | 'closed' for open play; null: not said (open play) or another kind. */
  playMode: 'open' | 'closed' | null;
  sourceId: string | null;
  startedAt: string;
  /** Null: the live part. */
  endedAt: string | null;
  valid: boolean;
  validReason: string | null;
  /** A drill was logged for it (log_session_drill). */
  drillLogged: boolean;
};

export type VisitParts = { visitId: string; parts: SessionPart[] };

/** my_visit_parts' answer; null when it isn't mine (or nothing came back). */
export function parseVisitParts(raw: unknown): VisitParts | null {
  const r = raw as { visit_id?: unknown; parts?: unknown } | null;
  if (!r || typeof r.visit_id !== 'string') return null;
  const parts: SessionPart[] = [];
  for (const p of Array.isArray(r.parts) ? (r.parts as Record<string, unknown>[]) : []) {
    if (!p || typeof p.id !== 'string' || typeof p.started_at !== 'string') continue;
    parts.push({
      id: p.id,
      kind: (typeof p.kind === 'string' ? p.kind : 'open_play') as PlayKind,
      playMode: p.play_mode === 'open' || p.play_mode === 'closed' ? p.play_mode : null,
      sourceId: typeof p.source_id === 'string' ? p.source_id : null,
      startedAt: p.started_at,
      endedAt: typeof p.ended_at === 'string' ? p.ended_at : null,
      valid: p.valid === true,
      validReason: typeof p.valid_reason === 'string' ? p.valid_reason : null,
      drillLogged: p.drill_logged === true,
    });
  }
  return { visitId: r.visit_id, parts };
}

/** A part's mode for the chips: null for a match, event or tournament (no chips). */
export function partModeOf(p: { kind: PlayKind; playMode?: 'open' | 'closed' | null }): PartMode | null {
  if (p.kind === 'drill') return 'drill';
  if (p.kind === 'open_play') return p.playMode === 'closed' ? 'closed' : 'open';
  return null;
}

/** "Open play", "Closed group", "Drill", "Match", "Group session". */
export function partLabel(p: { kind: PlayKind; playMode?: 'open' | 'closed' | null }): string {
  const m = partModeOf(p);
  if (m) return PART_MODE_LABEL[m];
  return p.kind === 'match' ? 'Match' : 'Group session';
}

/**
 * Whether a part's mode and times can still change (relabel_play_part's
 * rules): not a group session, no drill or match of its own (source_id), and
 * within 7 days of its end.
 */
export function canEditPart(
  p: { kind: PlayKind; sourceId: string | null; endedAt: string | null },
  nowMs: number,
): boolean {
  if (p.kind === 'event' || p.kind === 'tournament') return false;
  if (p.sourceId) return false;
  if (p.endedAt) {
    const end = Date.parse(p.endedAt);
    if (!Number.isFinite(end) || nowMs - end > LATE_ADD_MS) return false;
  }
  return true;
}

/** What a finished part offers next to Edit. */
export type PartAction = 'log_drill' | 'review_drill' | 'add_match' | null;

/**
 * A drill part with nothing logged: Log drill (unless another part of the
 * visit has its drill: one counts per visit). A drill part started from a
 * scheduled drill: Review drill. Open play that doesn't count yet: Add match.
 * Nothing for a live part (it logs once it ends), a part that counts, or one
 * too old or too short.
 */
export function partAction(p: SessionPart, visit: readonly SessionPart[], nowMs: number): PartAction {
  if (!p.endedAt) return null;
  const start = Date.parse(p.startedAt);
  const end = Date.parse(p.endedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (end - start < MIN_SESSION_MS || nowMs - end > LATE_ADD_MS) return null;
  if (p.kind === 'drill') {
    if (p.drillLogged) return null;
    if (p.sourceId) return p.valid ? null : 'review_drill';
    return visit.some((o) => o.id !== p.id && o.drillLogged) ? null : 'log_drill';
  }
  if (p.valid) return null;
  return p.kind === 'open_play' || p.kind === 'match' ? 'add_match' : null;
}

export const PART_ACTION_TITLE: Record<Exclude<PartAction, null>, string> = {
  log_drill: 'Log drill',
  review_drill: 'Review drill',
  add_match: 'Add match',
};

// ── "Since when?" on the island's Switch mode ──────────────────────────────
export type SinceOption = { key: string; label: string; minutesAgo: number | 'start' };

/** Never a stretch shorter than this left behind (the server takes it into the range). */
export const MIN_PART_MIN = 5;

/**
 * Switch mode's "Since when?": Now, then 15, 30, 60 and 90 minutes ago while
 * the part has run that long (and 5 more, so the time before isn't a sliver),
 * then "Since <the part's start>".
 */
export function sinceOptions(partStartedAtMs: number, nowMs: number, startLabel: string): SinceOption[] {
  const ranMin = Math.floor((nowMs - partStartedAtMs) / 60_000);
  const out: SinceOption[] = [{ key: 'now', label: 'Now', minutesAgo: 0 }];
  for (const m of [15, 30, 60, 90]) {
    if (ranMin >= m + MIN_PART_MIN) out.push({ key: String(m), label: m < 60 ? `${m} min ago` : m === 60 ? '1 hr ago' : '1.5 hr ago', minutesAgo: m });
  }
  if (ranMin >= MIN_PART_MIN) out.push({ key: 'start', label: `Since ${startLabel}`, minutesAgo: 'start' });
  return out;
}

/** The p_from a "Since when?" option sends. */
export function sinceFrom(o: SinceOption, partStartedAtMs: number, nowMs: number): Date {
  return new Date(o.minutesAgo === 'start' ? partStartedAtMs : nowMs - o.minutesAgo * 60_000);
}

// ── Edit on a finished part ──────────────────────────────────────────────────
export type EditSpan = 'whole' | 'last' | 'first' | 'custom';

/**
 * Edit's quick picks for a finished part of `lenMin` minutes: the whole
 * part, and its last or first 15 / 30 / 60 minutes where that leaves 5+
 * minutes on the other side. "Exact times" always.
 */
export function editSpanOptions(lenMin: number): { key: string; label: string; span: EditSpan; minutes?: number }[] {
  const out: { key: string; label: string; span: EditSpan; minutes?: number }[] = [
    { key: 'whole', label: 'The whole part', span: 'whole' },
  ];
  for (const m of [15, 30, 60]) {
    if (lenMin >= m + MIN_PART_MIN) out.push({ key: `last${m}`, label: `Last ${m < 60 ? `${m} min` : '1 hr'}`, span: 'last', minutes: m });
  }
  for (const m of [15, 30, 60]) {
    if (lenMin >= m + MIN_PART_MIN) out.push({ key: `first${m}`, label: `First ${m < 60 ? `${m} min` : '1 hr'}`, span: 'first', minutes: m });
  }
  out.push({ key: 'custom', label: 'Exact times', span: 'custom' });
  return out;
}

/** The [from, to) a quick pick means for a part; null for 'custom'. */
export function editSpanRange(
  span: EditSpan,
  minutes: number | undefined,
  part: { startedAtMs: number; endedAtMs: number },
): { fromMs: number; toMs: number } | null {
  const { startedAtMs: s, endedAtMs: e } = part;
  if (span === 'whole') return { fromMs: s, toMs: e };
  if (span === 'last' && minutes) return { fromMs: Math.max(s, e - minutes * 60_000), toMs: e };
  if (span === 'first' && minutes) return { fromMs: s, toMs: Math.min(e, s + minutes * 60_000) };
  return null;
}

/** Exact times: steps of 5 minutes, kept inside the part and 5+ minutes long. */
export function stepEditTime(
  which: 'from' | 'to',
  dirMin: number,
  range: { fromMs: number; toMs: number },
  part: { startedAtMs: number; endedAtMs: number },
): { fromMs: number; toMs: number } {
  const min = MIN_PART_MIN * 60_000;
  if (which === 'from') {
    const fromMs = Math.min(Math.max(range.fromMs + dirMin * 60_000, part.startedAtMs), range.toMs - min);
    return { fromMs: Math.max(fromMs, part.startedAtMs), toMs: range.toMs };
  }
  const toMs = Math.max(Math.min(range.toMs + dirMin * 60_000, part.endedAtMs), range.fromMs + min);
  return { fromMs: range.fromMs, toMs: Math.min(toMs, part.endedAtMs) };
}

/** relabel_play_part's answer. */
export type RelabelResult = { success: boolean; message: string; partId: string | null; visitId: string | null };

export function parseRelabel(raw: unknown): RelabelResult {
  const r = (raw ?? {}) as Record<string, unknown>;
  return {
    success: r.success === true,
    message: typeof r.message === 'string' ? r.message : "That didn't save. Try again.",
    partId: typeof r.part_id === 'string' ? r.part_id : null,
    visitId: typeof r.visit_id === 'string' ? r.visit_id : null,
  };
}

/** The toast after a switch on the island: "Drill since 6:10 PM." / "Closed group from now." */
export function switchedNote(mode: PartMode, fromMs: number, nowMs: number, clock: (d: Date) => string): string {
  const label = PART_MODE_LABEL[mode];
  return nowMs - fromMs < 60_000 ? `${label} from now.` : `${label} since ${clock(new Date(fromMs))}.`;
}

/**
 * After a switch: the part that just ended, when it was a drill with nothing
 * logged and long enough to log ("Your drill part ended. Log it now?").
 */
export function endedDrillToLog(before: VisitParts | null, after: VisitParts | null, liveId: string, nowMs: number): SessionPart | null {
  if (!after) return null;
  const visit = after.parts;
  const ended = visit.filter((p) => p.endedAt && p.id !== liveId);
  const last = ended[ended.length - 1];
  if (!last || last.kind !== 'drill') return null;
  // It ended with this switch (it wasn't an ended part before).
  if (before?.parts.some((p) => p.id === last.id && p.endedAt)) return null;
  return partAction(last, visit, nowMs) === 'log_drill' ? last : null;
}

/** "4:00 PM", "3:20 PM": always with minutes, so the times in a sheet line up. */
export function clockFull(d: Date): string {
  const h = d.getHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** The whole visit's span (first part's start to last part's end), or null for one part. */
export function visitSpan(parts: readonly SessionPart[] | null): { startedAtMs: number; endedAtMs: number } | null {
  if (!parts || parts.length < 2) return null;
  const starts = parts.map((p) => Date.parse(p.startedAt)).filter(Number.isFinite);
  const ends = parts.map((p) => (p.endedAt ? Date.parse(p.endedAt) : NaN)).filter(Number.isFinite);
  if (!starts.length || !ends.length) return null;
  return { startedAtMs: Math.min(...starts), endedAtMs: Math.max(...ends) };
}

/** The end sheet's line for a session of several parts: its whole length, and what each part needs. */
export function multiPartBody(lengthLabel: string, count: number, byLabel: string): string {
  return `Session ended after ${lengthLabel}, in ${count} parts. Each part counts once it has a match or drill: record one by ${byLabel}.`;
}
