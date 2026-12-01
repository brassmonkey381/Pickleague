import { describe, expect, it } from 'vitest';
import {
  canEditPart,
  clockFull,
  multiPartBody,
  visitSpan,
  editSpanOptions,
  editSpanRange,
  endedDrillToLog,
  parseRelabel,
  parseVisitParts,
  partAction,
  partLabel,
  partModeOf,
  sinceFrom,
  sinceOptions,
  stepEditTime,
  switchedNote,
  type SessionPart,
} from '../sessionParts';
import { historyAdds } from '../sessionAdds';

const MIN = 60_000;
const NOW = Date.parse('2026-11-30T19:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();

function part(p: Partial<SessionPart> & { id: string; startMin: number; endMin: number | null }): SessionPart {
  return {
    id: p.id,
    kind: p.kind ?? 'open_play',
    playMode: p.playMode ?? null,
    sourceId: p.sourceId ?? null,
    startedAt: iso(NOW - p.startMin * MIN),
    endedAt: p.endMin == null ? null : iso(NOW - p.endMin * MIN),
    valid: p.valid ?? false,
    validReason: p.validReason ?? null,
    drillLogged: p.drillLogged ?? false,
  };
}

describe('parts from the server', () => {
  it('parses my_visit_parts, skipping broken rows', () => {
    const v = parseVisitParts({
      visit_id: 'v1',
      parts: [
        { id: 'a', kind: 'open_play', play_mode: 'closed', started_at: iso(NOW - 70 * MIN), ended_at: iso(NOW - 60 * MIN), valid: false },
        { id: 'b', kind: 'drill', started_at: iso(NOW - 60 * MIN), ended_at: null, drill_logged: true },
        { kind: 'drill' },
      ],
    });
    expect(v?.visitId).toBe('v1');
    expect(v?.parts.map((p) => p.id)).toEqual(['a', 'b']);
    expect(v?.parts[0].playMode).toBe('closed');
    expect(v?.parts[1].endedAt).toBeNull();
    expect(v?.parts[1].drillLogged).toBe(true);
    expect(parseVisitParts(null)).toBeNull();
  });

  it('parses relabel_play_part, refusals keep their why', () => {
    expect(parseRelabel({ success: true, message: 'Changed', part_id: 'p', visit_id: 'v' })).toEqual({
      success: true, message: 'Changed', partId: 'p', visitId: 'v',
    });
    expect(parseRelabel({ success: false, message: 'A part needs 5 minutes or more.' }).message).toBe('A part needs 5 minutes or more.');
    expect(parseRelabel(null).success).toBe(false);
  });
});

describe('modes and labels', () => {
  it('names open play, closed group and drill', () => {
    expect(partModeOf({ kind: 'open_play' })).toBe('open');
    expect(partModeOf({ kind: 'open_play', playMode: 'closed' })).toBe('closed');
    expect(partModeOf({ kind: 'drill' })).toBe('drill');
    expect(partModeOf({ kind: 'event' })).toBeNull();
    expect(partLabel({ kind: 'open_play', playMode: 'closed' })).toBe('Closed group');
    expect(partLabel({ kind: 'match' })).toBe('Match');
  });

  it('edits only my own timers, for 7 days', () => {
    expect(canEditPart({ kind: 'open_play', sourceId: null, endedAt: null }, NOW)).toBe(true);
    expect(canEditPart({ kind: 'drill', sourceId: 'drill-1', endedAt: iso(NOW) }, NOW)).toBe(false);
    expect(canEditPart({ kind: 'event', sourceId: null, endedAt: iso(NOW) }, NOW)).toBe(false);
    expect(canEditPart({ kind: 'open_play', sourceId: null, endedAt: iso(NOW - 8 * 86_400_000) }, NOW)).toBe(false);
  });
});

describe("Brian's case: the last hour was drilling", () => {
  // Auto check-in at 6:00 (open play); at 7:00 he says "drill since 6:00 + 10".
  const head = part({ id: 'head', startMin: 70, endMin: 60 });
  const drill = part({ id: 'live', kind: 'drill', startMin: 60, endMin: null });

  it('offers 15 / 30 / 60 minutes ago and since the start, never a sliver', () => {
    const opts = sinceOptions(NOW - 70 * MIN, NOW, '6:00 PM');
    expect(opts.map((o) => o.key)).toEqual(['now', '15', '30', '60', 'start']);
    expect(sinceOptions(NOW - 62 * MIN, NOW, 'x').map((o) => o.key)).toEqual(['now', '15', '30', 'start']);
    expect(sinceOptions(NOW - 3 * MIN, NOW, 'x').map((o) => o.key)).toEqual(['now']);
    expect(sinceFrom(opts[3], NOW - 70 * MIN, NOW).getTime()).toBe(NOW - 60 * MIN);
    expect(sinceFrom(opts[4], NOW - 70 * MIN, NOW).getTime()).toBe(NOW - 70 * MIN);
  });

  it('the live drill part logs only once it ends', () => {
    expect(partAction(drill, [head, drill], NOW)).toBeNull();
    const ended = { ...drill, endedAt: iso(NOW) };
    expect(partAction(ended, [head, ended], NOW)).toBe('log_drill');
    expect(partAction(head, [head, ended], NOW)).toBe('add_match');
  });

  it('switching away from the drill asks to log it', () => {
    const before = { visitId: 'v', parts: [head, drill] };
    const endedDrill = { ...drill, id: 'drill-part', endedAt: iso(NOW) };
    const live = part({ id: 'live', startMin: 0, endMin: null });
    const after = { visitId: 'v', parts: [head, endedDrill, live] };
    expect(endedDrillToLog(before, after, 'live', NOW)?.id).toBe('drill-part');
    // A drill already logged elsewhere in the visit: one counts per visit.
    const logged = { ...head, kind: 'drill' as const, drillLogged: true };
    expect(endedDrillToLog(before, { visitId: 'v', parts: [logged, endedDrill, live] }, 'live', NOW)).toBeNull();
    // Switching away from open play: nothing to log.
    expect(endedDrillToLog(before, { visitId: 'v', parts: [head, live] }, 'live', NOW)).toBeNull();
  });

  it('says what changed', () => {
    const clock = (d: Date) => `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
    expect(switchedNote('drill', NOW - 60 * MIN, NOW, clock)).toBe('Drill since 18:00.');
    expect(switchedNote('closed', NOW, NOW, clock)).toBe('Closed group from now.');
  });
});

describe('part actions', () => {
  it('one drill per visit, a scheduled drill reviews, a counted part is done', () => {
    const a = part({ id: 'a', kind: 'drill', startMin: 120, endMin: 60, drillLogged: true, sourceId: 'd1', valid: true });
    const b = part({ id: 'b', kind: 'drill', startMin: 60, endMin: 0 });
    expect(partAction(a, [a, b], NOW)).toBeNull();
    expect(partAction(b, [a, b], NOW)).toBeNull();
    const sched = part({ id: 's', kind: 'drill', startMin: 60, endMin: 0, sourceId: 'd9' });
    expect(partAction(sched, [sched], NOW)).toBe('review_drill');
    const counted = part({ id: 'c', startMin: 60, endMin: 0, valid: true });
    expect(partAction(counted, [counted], NOW)).toBeNull();
    const short = part({ id: 'x', kind: 'drill', startMin: 3, endMin: 0 });
    expect(partAction(short, [short], NOW)).toBeNull();
  });
});

describe('Edit on a finished part', () => {
  const p = { startedAtMs: NOW - 120 * MIN, endedAtMs: NOW };

  it('offers last and first stretches that leave 5+ minutes', () => {
    expect(editSpanOptions(120).map((o) => o.key)).toEqual(['whole', 'last15', 'last30', 'last60', 'first15', 'first30', 'first60', 'custom']);
    expect(editSpanOptions(40).map((o) => o.key)).toEqual(['whole', 'last15', 'last30', 'first15', 'first30', 'custom']);
    expect(editSpanOptions(12).map((o) => o.key)).toEqual(['whole', 'custom']);
  });

  it('turns a pick into times', () => {
    expect(editSpanRange('whole', undefined, p)).toEqual({ fromMs: p.startedAtMs, toMs: p.endedAtMs });
    expect(editSpanRange('last', 60, p)).toEqual({ fromMs: NOW - 60 * MIN, toMs: NOW });
    expect(editSpanRange('first', 30, p)).toEqual({ fromMs: p.startedAtMs, toMs: p.startedAtMs + 30 * MIN });
    expect(editSpanRange('custom', undefined, p)).toBeNull();
  });

  it('steps exact times inside the part, 5+ minutes long', () => {
    const r = { fromMs: NOW - 60 * MIN, toMs: NOW - 30 * MIN };
    expect(stepEditTime('from', -5, r, p).fromMs).toBe(NOW - 65 * MIN);
    expect(stepEditTime('to', 5, { ...r, toMs: NOW }, p).toMs).toBe(NOW);
    expect(stepEditTime('from', 5, { fromMs: NOW - 35 * MIN, toMs: NOW - 30 * MIN }, p).fromMs).toBe(NOW - 35 * MIN);
    expect(stepEditTime('from', -5, { fromMs: p.startedAtMs, toMs: NOW }, p).fromMs).toBe(p.startedAtMs);
  });
});

describe('Play history Add a drill', () => {
  const row = { kind: 'drill' as const, startedAt: iso(NOW - 60 * MIN), endedAt: iso(NOW), validReason: 'no_match_or_drill' };
  it('a drill part with no drill of its own takes one', () => {
    expect(historyAdds({ ...row, sourceId: null }, NOW).drill).toBe(true);
  });
  it('a drill session with its drill, or an older server (unknown), does not', () => {
    expect(historyAdds({ ...row, sourceId: 'd1' }, NOW).drill).toBe(false);
    expect(historyAdds(row, NOW).drill).toBe(false);
  });
});

describe('end sheet for several parts', () => {
  it('times always have minutes', () => {
    expect(clockFull(new Date(2026, 10, 30, 16, 0))).toBe('4:00 PM');
    expect(clockFull(new Date(2026, 10, 30, 0, 5))).toBe('12:05 AM');
  });
  it('the whole visit, not the last part', () => {
    const a = part({ id: 'a', startMin: 70, endMin: 60 });
    const b = part({ id: 'b', kind: 'drill', startMin: 60, endMin: 0 });
    expect(visitSpan([a, b])).toEqual({ startedAtMs: NOW - 70 * MIN, endedAtMs: NOW });
    expect(visitSpan([b])).toBeNull();
    expect(multiPartBody('1 h 10 min', 2, '6:20 PM')).toBe(
      'Session ended after 1 h 10 min, in 2 parts. Each part counts once it has a match or drill: record one by 6:20 PM.',
    );
  });
});
