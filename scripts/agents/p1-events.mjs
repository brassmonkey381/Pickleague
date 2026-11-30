/**
 * PKL-097 P1: PickLeague events ingest (scope section 4, P1). Daily. Drafts only: nothing is imported.
 *   1. Code reads sources/p1.json. A source whose URL is also a court_schedule_sources fetch row is skipped (the Monday
 *      pickleague-schedule-check job hashes those pages); that job's pending "page changed" rows are listed instead.
 *      ICS feeds are parsed by code (free). A changed HTML page goes to Haiku 5.5 ("list the pickleball events on this
 *      page"); an unchanged page reuses the last extraction from state/agents/cache/p1/<source>.json (no model call).
 *   2. Code keeps the next window_days (14), drops cancelled events, events outside the region's cities and events
 *      already in outside_events (read-only SELECT by URL key + start). Repeating sessions are split off: they are
 *      proposals for court_sessions, not importer rows.
 *   3. Sonnet 5.5 checks each new one-off event (pickleball, public, real date), sets its kind (1 or 2 of the importer's
 *      kinds) and writes our own summary (max 160 chars).
 *   4. Code writes the CSV (CSV-SPEC columns plus kind), runs the importer's dry run (Nominatim lookup + court match,
 *      nothing written), then the review folder: one card per event with a map pin and nearby courts.
 *   5. Sundays (or --sources): Sonnet 5.5 with web search proposes new sources (club and city calendars, CourtReserve
 *      booking pages). A proposal is a link to read terms for, never a fetch.
 * Approve on the review page only marks a card ready. Triage then runs approved-csv.mjs and queues the importer
 * --apply. Outside events stay OFF in the app (PKL-081) until Brian switches them on; no agent touches that switch.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { AG, ROOT, log, has, readJson, writeJson, rel, sqlRows, lit, today } from './lib.mjs';
import { fetchSource, htmlToText } from './fetcher.mjs';
import { parseIcs, localIso } from './ics.mjs';
import { MODELS } from './ledger.mjs';
import { buildReview, miniMap } from './review.mjs';

export const CSV_COLS = ['title', 'starts_at', 'ends_at', 'place_name', 'place_address', 'organizer', 'source_name', 'source_url', 'summary', 'kind'];
const KINDS = ['open_play', 'round_robin', 'clinic', 'ladder', 'tournament', 'social'];
const MAX_PAGE_CHARS = 40_000;
// scope section 3: never fetched, never proposed as a source
const BANNED = /(^|\.)(pickleheads\.com|pickleball\.com|pickleballbrackets\.com|pickleballtournaments\.com|usapickleball\.org|eventbrite\.[a-z.]+|meetup\.com|facebook\.com|fb\.me|bounce\.game|reclub\.co|swishtournaments\.com|playtimescheduler\.com|allevents\.in|instagram\.com|nextdoor\.com)$/i;
export const bannedUrl = (u) => { try { return BANNED.test(new URL(u).hostname); } catch { return true; } };

const EXTRACT_SCHEMA = { type: 'object', additionalProperties: false, required: ['events'], properties: { events: { type: 'array', items: { type: 'object', additionalProperties: false,
  required: ['title', 'date', 'start_time', 'end_time', 'venue_name', 'street_address', 'city', 'organizer', 'event_url', 'cancelled', 'repeats', 'repeat_rule'],
  properties: { title: { type: 'string' }, date: { type: 'string', description: 'YYYY-MM-DD of this occurrence (for a repeating session: the next one)' },
    start_time: { type: 'string', description: 'HH:MM 24 h local, or empty if the page gives none' }, end_time: { type: 'string', description: 'HH:MM 24 h local, or empty' },
    venue_name: { type: 'string' }, street_address: { type: 'string', description: 'street number and street, exactly as on the page, or empty' }, city: { type: 'string' },
    organizer: { type: 'string' }, event_url: { type: 'string', description: 'the event link from the page, or empty' }, cancelled: { type: 'boolean' },
    repeats: { type: 'boolean', description: 'true for a weekly or regular session (open play every Tuesday), false for a one-off dated event' },
    repeat_rule: { type: 'string', description: 'for a repeating session, the pattern in plain words ("Tue and Thu 6-8 pm"), else empty' } } } } } };
const VERIFY_SCHEMA = { type: 'object', additionalProperties: false, required: ['verdict', 'is_pickleball', 'is_public', 'date_ok', 'kinds', 'summary', 'reason'],
  properties: { verdict: { type: 'string', enum: ['OK', 'CHECK', 'DROP'] }, is_pickleball: { type: 'boolean' }, is_public: { type: 'boolean' }, date_ok: { type: 'boolean' },
    kinds: { type: 'array', items: { type: 'string', enum: KINDS }, description: '1 or 2 kinds' },
    summary: { type: 'string', description: 'our own words, at most 160 characters, one line' }, reason: { type: 'string' } } };
const SOURCES_SCHEMA = { type: 'object', additionalProperties: false, required: ['sources'], properties: { sources: { type: 'array', items: { type: 'object', additionalProperties: false,
  required: ['name', 'url', 'city', 'what', 'feed_url', 'why'],
  properties: { name: { type: 'string' }, url: { type: 'string', description: 'the organization\'s own page that lists dated pickleball events' }, city: { type: 'string' },
    what: { type: 'string', description: 'what it lists: open play, clinics, tournaments, leagues' }, feed_url: { type: 'string', description: 'an iCal or RSS link on that page, or empty' },
    why: { type: 'string', description: 'one line: why it is worth reading' } } } } } };

const EXTRACT_SYSTEM = `You read one public web page of a pickleball club, city recreation department or venue and list its upcoming pickleball events.
Rules: list only pickleball items whose date or weekly pattern is on the page. Never guess a date, time or address: leave a field empty when the page does not give it.
Copy the street address only if the page shows it. event_url is the event's own link from the page (the text shows links as <url>), else empty.
repeats is true for regular sessions (weekly open play, drop-in hours, a league night); give the next date and the pattern in repeat_rule.
Mark cancelled true when the page says cancelled or postponed. Skip events before today. Return JSON only.`;
const VERIFY_SYSTEM = `You check one candidate event for Pickleague, an app that lists public pickleball events near players.
Decide:
- is_pickleball: the event is pickleball play, instruction or a pickleball social.
- is_public: anyone can sign up or drop in (free or paid). Members-only, staff-only, private lessons and invitation-only play are not public.
- date_ok: the start date and time look real and are not in the past.
- kinds: 1 or 2 of open_play, round_robin, clinic, ladder, tournament, social.
verdict: OK when all three hold; DROP for private lessons, members-only play, multi-week paid class series already running, and non-pickleball items; CHECK when unsure.
summary: one plain line in your own words, at most 160 characters, saying what happens and for whom (level if stated). Never copy the source text. No em or en dashes. Never use the words wager, bet, pot, payout, ante or prize pool.
reason: one short line on why. Return JSON only.`;
const SOURCES_SYSTEM = `You look for public web pages where pickleball clubs, city recreation departments and venues in one region publish their own dated events (open play, clinics, round robins, ladders, tournaments).
Only the organization's own site or its city's site. Never list pickleheads.com, pickleball.com, pickleballbrackets.com, pickleballtournaments.com, usapickleball.org, Eventbrite, Meetup, Facebook, Instagram, Bounce, Reclub, Swish or other aggregators. A club's CourtReserve booking page may be listed as the url when the club links it from its own site.
Skip anything in the "already known" list. At most 8 proposals. Return JSON only.`;

const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
const startKey = (iso) => (iso ? new Date(iso).toISOString().slice(0, 16) : '');
const pgIso = (s) => String(s).replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');

/** "Star of the Sea Gym, 4420 Geary Blvd, San Francisco, CA, 94118, United States" -> name + street address. */
export function splitLocation(loc) {
  const parts = String(loc || '').split(',').map((s) => s.trim()).filter(Boolean).filter((s) => !/^(United States|USA)$/i.test(s));
  const i = parts.findIndex((s) => /^\d+[A-Za-z]?\s+\S/.test(s));
  if (i < 0) return { place_name: parts.join(', '), place_address: '' };
  const rest = parts.slice(i).join(', ').replace(/,\s*(CA|California),\s*(\d{5})/i, ', CA $2');
  return { place_name: parts.slice(0, i).join(', ').replace(/\s*[–—-]\s*/g, ' - '), place_address: rest };
}
export const cityIn = (text, cities) => cities.find((c) => new RegExp(`(^|[,\\s])${c.replace(/ /g, '\\s+')}(,|\\s|$)`, 'i').test(text || '')) || null;
const normKinds = (k) => [...new Set((k || []).filter((x) => KINDS.includes(x)))].slice(0, 2);

/** One importer dry-run "ok" line: "ok   Title (start) -> address; court "X" (12 m) @37.8,-122.2". */
export function parseDryRun(stdout) {
  const out = new Map();
  for (const line of `${stdout}`.split(/\r?\n/)) {
    let m = line.match(/^ok\s+(.*) -> (.*?)(?: @(-?[\d.]+),(-?[\d.]+))?$/);
    if (m) { const court = m[2].match(/court "(.*)" \((\d+) m\)/); out.set(m[1], { ok: true, where: m[2], lat: m[3] ? +m[3] : null, lng: m[4] ? +m[4] : null, court: court ? court[1] : null, courtM: court ? +court[2] : null }); continue; }
    m = line.match(/^skip (.*?): (.*)$/);
    if (m) out.set(m[1], { ok: false, why: m[2] });
  }
  return out;
}

export async function runP1({ caller, ledger, dry, runId }) {
  const cfg = readJson(path.join(import.meta.dirname, 'sources/p1.json'));
  const now = Date.now(), until = now + cfg.window_days * 86400_000;
  const header = [], cand = [], repeating = [], dropped = [];
  const cacheDir = path.join(AG, 'cache/p1');

  // 0. pages the Monday schedule check already hashes: skip them, list its pending "page changed" rows instead
  const srcs = cfg.sources.filter((s) => s.enabled !== false && !bannedUrl(s.url));
  for (const s of cfg.sources) if (s.enabled === false) header.push(`${s.name}: off (${s.checked})`); else if (bannedUrl(s.url)) header.push(`${s.name}: not read (site is on the never-fetch list)`);
  let watched = new Set(), changed = [];
  try {
    const keys = sqlRows(`select u, public._pl_outside_url_key(u) as k from unnest(array[${srcs.map((s) => lit(s.url)).join(',') || "''"}]::text[]) u`);
    const fetchKeys = new Set(sqlRows(`select url_key from public.court_schedule_sources where method = 'fetch' and active`).map((r) => r.url_key));
    watched = new Set(keys.filter((r) => fetchKeys.has(r.k)).map((r) => r.u));
    changed = sqlRows(`select p.id, s.name, s.url, p.created_at from public.court_schedule_proposals p join public.court_schedule_sources s on s.id = p.source_id
      where p.status = 'pending' and p.kind = 'page_changed' order by p.created_at`);
  } catch (e) { header.push(`Schedule check rows: not read (${e.message}); no source was skipped for it`); }

  // 1. sources
  for (const src of srcs) {
    if (watched.has(src.url)) { header.push(`${src.name}: skipped, the Monday schedule check already watches this page`); continue; }
    const r = await fetchSource(src.url, { key: `p1:${src.id}` });
    if (!r.ok) { header.push(`${src.name}: not read (${r.reason})`); log(`  ${src.id}: ${r.reason}`); continue; }
    let events = [];
    if (src.kind === 'ics') {
      events = parseIcs(r.body).map((e) => ({ ...e, ...splitLocation(e.location), source: src, cancelled: e.status === 'CANCELLED', repeats: !!src.repeats, repeatRule: src.repeats ? 'weekly pattern in the feed' : '' }));
      header.push(`${src.name}: feed read, ${events.length} events (code, no model)`);
    } else {
      const cacheFile = path.join(cacheDir, `${src.id}.json`);
      const prev = readJson(cacheFile);
      let ext;
      if (!r.changed && prev && !prev.dry) { ext = prev; header.push(`${src.name}: page unchanged, last extraction reused (no model call)`); }
      else {
        const text = htmlToText(r.body, src.url).slice(0, MAX_PAGE_CHARS);
        const { json } = await caller.call('extract', { model: MODELS.haiku, max_tokens: 4096, output_config: { effort: 'low', format: { type: 'json_schema', schema: EXTRACT_SCHEMA } },
          system: EXTRACT_SYSTEM, messages: [{ role: 'user', content: `Today is ${today()} (America/Los_Angeles). Page: ${src.url}\nOrganizer: ${src.organizer}\n<page>\n${text}\n</page>` }] }, { item: src.id });
        if (json._error) { header.push(`${src.name}: extraction failed (${json._error})`); continue; }
        ext = { at: new Date().toISOString(), dry, events: json.events || [] };
        writeJson(cacheFile, ext);
        header.push(`${src.name}: page ${r.changed ? 'changed' : 'read'}, ${dry ? 'not sent to a model (dry run)' : `${ext.events.length} items extracted (Haiku)`}`);
      }
      events = (ext.events || []).map((e) => {
        const [y, mo, d] = (e.date || '').split('-').map(Number);
        const t = (s) => (s || '').match(/^(\d{1,2}):(\d{2})$/);
        const st = t(e.start_time), en = t(e.end_time);
        return { uid: null, title: e.title, starts_at: y ? localIso(y, mo, d, st ? +st[1] : 0, st ? +st[2] : 0, 'America/Los_Angeles') : null, ends_at: y && en ? localIso(y, mo, d, +en[1], +en[2], 'America/Los_Angeles') : null,
          allDay: !st, place_name: e.venue_name, place_address: [e.street_address, e.city].filter(Boolean).join(', ') + (e.street_address ? ', CA' : ''), url: e.event_url || null, organizer: e.organizer || src.organizer,
          cancelled: e.cancelled, repeats: e.repeats, repeatRule: e.repeat_rule || '', description: '', source: src, location: [e.venue_name, e.street_address, e.city].filter(Boolean).join(', ') };
      });
    }
    for (const e of events) {
      const t = e.starts_at ? Date.parse(e.starts_at) : NaN;
      if (!Number.isFinite(t)) { dropped.push({ e, why: 'no date' }); continue; }
      if (t < now - 3600_000 || t > until) continue;      // outside the window: not shown
      if (e.cancelled) { dropped.push({ e, why: 'cancelled or postponed on the source' }); continue; }
      const city = cityIn(`${e.place_address} ${e.location}`, cfg.region.cities);
      if (!city) { dropped.push({ e, why: `outside ${cfg.region.name}` }); continue; }
      if (e.url && bannedUrl(e.url)) e.url = null;          // never link an event to a never-fetch site
      (e.repeats ? repeating : cand).push({ ...e, city });
    }
  }

  // 2. already listed? (read-only, same URL key + start the server dedupes on)
  for (const e of [...cand, ...repeating]) e.source_url = e.url || e.source.page || e.source.url;
  let listed = new Set();
  const urls = [...new Set(cand.map((e) => e.source_url))];
  if (urls.length) {
    const rows = sqlRows(`select x.u, o.starts_at from unnest(array[${urls.map(lit).join(',')}]::text[]) x(u)
      join public.outside_events o on public._pl_outside_url_key(o.source_url) = public._pl_outside_url_key(x.u)`);
    listed = new Set(rows.map((x) => `${x.u}|${startKey(pgIso(x.starts_at))}`));
  }
  const seen = new Set(), fresh = [];
  for (const e of cand) {
    const k = `${e.source_url}|${startKey(e.starts_at)}`;
    if (listed.has(k)) { dropped.push({ e, why: 'already listed in Pickleague' }); continue; }
    if (seen.has(k)) continue;
    seen.add(k); fresh.push(e);
  }
  // one card per repeating session (its next date in the window), not one per occurrence
  const reps = [...new Map(repeating.sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map((e) => [`${e.source.id}|${e.title}|${e.place_name}`, e])).values()];
  log(`  candidates: ${fresh.length} new one-off events, ${reps.length} repeating sessions, ${dropped.length} left out`);

  // 3. model check per one-off event
  for (const e of fresh) {
    e.id = `ev-${hash(`${e.source_url}|${startKey(e.starts_at)}`)}`;
    const facts = { title: e.title, starts_at: e.starts_at, ends_at: e.ends_at, all_day: e.allDay, place: e.place_name, address: e.place_address, organizer: e.organizer || e.source.organizer, categories: e.categories || [], source: e.source.name, url: e.source_url };
    const { json } = await caller.call('verify', { model: MODELS.sonnet, max_tokens: 1024, output_config: { effort: 'low', format: { type: 'json_schema', schema: VERIFY_SCHEMA } },
      system: VERIFY_SYSTEM, messages: [{ role: 'user', content: `Today is ${today()}.\n<event>${JSON.stringify(facts)}</event>\n<source_text>${(e.description || '').slice(0, 1200)}</source_text>` }] }, { item: e.id });
    e.check = json._error ? { verdict: 'CHECK', reason: `model check failed: ${json._error}`, summary: '', kinds: [] } : json;
  }

  // 4. CSV + importer dry run
  const outDir = path.join(AG, 'review', runId);
  fs.mkdirSync(outDir, { recursive: true });
  const csvFile = path.join(outDir, `events-${today()}.csv`);
  const keep = fresh.filter((e) => e.check.verdict !== 'DROP');
  const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csvRow = (e) => ({ title: e.title.slice(0, 120), starts_at: e.starts_at, ends_at: e.ends_at || '', place_name: e.place_name, place_address: e.place_address,
    organizer: e.organizer || e.source.organizer, source_name: e.source.name, source_url: e.source_url, summary: (e.check.summary || '').replace(/\s+/g, ' ').trim(), kind: normKinds(e.check.kinds).join('|') });
  for (const e of fresh) e.csv = csvRow(e);
  fs.writeFileSync(csvFile, [CSV_COLS.join(','), ...keep.map((e) => CSV_COLS.map((c) => q(e.csv[c])).join(','))].join('\n') + '\n');

  const problems = (e) => {
    const p = [];
    if (e.check.verdict !== 'OK') p.push(`model check: ${e.check.verdict}${e.check.reason ? `: ${e.check.reason}` : ''}`);
    if (!/^\d+[A-Za-z]?\s/.test(e.csv.place_address)) p.push('no street address on the source (the importer needs one)');
    if (e.allDay) p.push('no start time on the source');
    if (!e.csv.kind) p.push('no kind yet');
    if (!e.csv.summary) p.push('no summary yet');
    if (e.csv.summary.length > 160) p.push(`summary is ${e.csv.summary.length} characters (max 160)`);
    if (/[–—]/.test(e.csv.summary)) p.push('summary has an em or en dash');
    if (/\b(wager|bet|pot|payout|ante|prize pool)\b/i.test(e.csv.summary)) p.push('summary uses a word the app never uses');
    return p;
  };

  let dryRun = new Map(), dryNote = 'not run (no rows)';
  if (keep.length) {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/import-outside-events.mjs'), csvFile], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    dryRun = parseDryRun(r.stdout);
    dryNote = `exit ${r.status}: ${(`${r.stdout}`.trim().split('\n').filter((l) => /^dry run|nothing to import|FAILED/.test(l)).slice(-1)[0]) || (r.stderr || '').trim().split('\n').slice(-1)[0] || ''}`;
  }

  // map dots: Pickleague courts around the pins (one read-only query)
  const pins = keep.map((e) => dryRun.get(`${e.csv.title} (${e.csv.starts_at})`)).filter((d) => d?.lat != null);
  let courts = [];
  if (pins.length) {
    const la = pins.map((d) => d.lat), ln = pins.map((d) => d.lng);
    courts = sqlRows(`select name, lat, lng from public.venues where sport @> array['pickleball'] and lat between ${Math.min(...la) - 0.03} and ${Math.max(...la) + 0.03} and lng between ${Math.min(...ln) - 0.04} and ${Math.max(...ln) + 0.04} limit 3000`);
  }

  // 5. weekly source search (Sundays, or --sources)
  const sundays = new Date().toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short' }) === 'Sun';
  let proposals = [];
  if (sundays || has('sources')) {
    const known = [...cfg.sources.map((s) => s.url)];
    try { known.push(...sqlRows(`select url from public.court_schedule_sources`).map((r) => r.url)); } catch {}
    const { json } = await caller.call('sources', { model: MODELS.sonnet, max_tokens: 4096, output_config: { effort: 'medium', format: { type: 'json_schema', schema: SOURCES_SCHEMA } },
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }], system: SOURCES_SYSTEM,
      messages: [{ role: 'user', content: `Region: ${cfg.region.name}. Cities: ${cfg.region.cities.join(', ')}.\nAlready known:\n${known.join('\n')}` }] }, { item: 'sources' });
    if (json._error) header.push(`Source search: failed (${json._error})`);
    else {
      const knownSet = new Set(known.map((u) => u.replace(/\/+$/, '').toLowerCase()));
      proposals = (json.sources || []).filter((s) => /^https:\/\//.test(s.url) && !bannedUrl(s.url) && !knownSet.has(s.url.replace(/\/+$/, '').toLowerCase()));
      header.push(`Source search (Sonnet + web search): ${dry ? 'dry run, no search made' : `${proposals.length} new sources proposed`}`);
    }
  }

  const fmt = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const fmtD = (iso) => new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric' });
  const fmtT = (iso) => new Date(iso).toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });
  const item = (e, extraProblems = []) => {
    const d = dryRun.get(`${e.csv.title} (${e.csv.starts_at})`);
    const probs = [...problems(e), ...extraProblems];
    if (e.check.verdict !== 'DROP') { if (!d) probs.push('importer dry run: no result for this row'); else if (!d.ok) probs.push(`importer dry run: ${d.why}`); }
    const near = d?.lat != null ? courts.filter((p) => Math.abs(p.lat - d.lat) < 0.02 && Math.abs(p.lng - d.lng) < 0.026).slice(0, 80).map((p) => [p.lat, p.lng, p.name]) : [];
    return { id: e.id, ok: probs.filter((p) => !/^info:/.test(p)).length === 0, problems: probs, title: e.title,
      when: `${fmt(e.starts_at)}${e.ends_at ? ` to ${fmtT(e.ends_at)}` : ''}`, where: [e.place_name, e.place_address].filter(Boolean).join(', '),
      summary: e.csv.summary, link: { href: e.source_url, text: `${e.source.name}: open the source` },
      mapSvg: d?.lat != null ? miniMap({ lat: d.lat, lng: d.lng, dots: near, park: d.court }) : '',
      extra: [d?.ok ? `Pins to: ${d.court ? `court "${d.court}" (${d.courtM} m)` : 'no Pickleague court within 150 m'}` : null, e.csv.kind ? `Kind: ${e.csv.kind.replace(/\|/g, ', ').replace(/_/g, ' ')}` : null,
        e.check.reason && e.check.verdict === 'OK' ? `Check: ${e.check.reason}` : null].filter(Boolean),
      row: { title: e.title, date: fmtD(e.starts_at), time: e.allDay ? 'no time' : `${fmtT(e.starts_at)}${e.ends_at ? ` to ${fmtT(e.ends_at)}` : ''}`, venue: e.place_name, city: e.city,
        court: d?.court || (d?.ok ? 'none within 150 m' : ''), kind: e.csv.kind.replace(/\|/g, ', '), summary: e.csv.summary, source: e.source.name }, csv: e.csv };
  };
  const COLS = [{ k: 'title', label: 'Event' }, { k: 'date', label: 'Date' }, { k: 'time', label: 'Time' }, { k: 'venue', label: 'Venue' }, { k: 'city', label: 'City' }, { k: 'court', label: 'Court match' }, { k: 'kind', label: 'Kind' }, { k: 'summary', label: 'Summary' }, { k: 'source', label: 'Source' }];
  const repItem = (e) => ({ id: `rs-${hash(`${e.source.id}|${e.title}|${e.place_name}`)}`, ok: false, problems: ['info: a repeating session: approve = add it as a court session by hand in the admin Schedules screen'],
    title: e.title, when: `${e.repeatRule || 'repeats'}; next ${fmt(e.starts_at)}`, where: [e.place_name, e.place_address].filter(Boolean).join(', '), summary: '',
    link: { href: e.source_url, text: `${e.source.name}: open the source` }, extra: [],
    row: { title: e.title, pattern: e.repeatRule || 'repeats', next: fmt(e.starts_at), venue: e.place_name, city: e.city, source: e.source.name } });
  const chItem = (c) => ({ id: `sc-${c.id}`, ok: false, problems: ['info: the Monday schedule check saw this page change; check its sessions in the admin Schedules screen'],
    title: c.name, when: `changed, flagged ${fmtD(pgIso(c.created_at))}`, where: '', summary: '', link: { href: c.url, text: 'Open the page' }, extra: [],
    row: { source: c.name, flagged: fmtD(pgIso(c.created_at)), url: c.url } });
  const propItem = (s) => ({ id: `src-${hash(s.url)}`, ok: false, problems: ['info: read the site terms and robots.txt before it is added to sources/p1.json'],
    title: s.name, when: s.what, where: s.city, summary: s.why, link: { href: s.url, text: 'Open the page' }, extra: [s.feed_url ? `Feed: ${s.feed_url}` : null].filter(Boolean),
    row: { name: s.name, city: s.city, what: s.what, feed: s.feed_url || '', url: s.url } });

  const sections = [
    { key: 'events', title: 'New events', note: `One-off events in the next ${cfg.window_days} days, ${cfg.region.name}. Not in Pickleague yet. Approve = ready to import; Triage queues the import after you approve. Events stay hidden in the app until you switch them on (PKL-081).`, columns: COLS, items: keep.map((e) => item(e)) },
    { key: 'sessions', title: 'Repeating sessions', note: 'Weekly or regular play found on the sources. These are court sessions, not events: approve = worth adding by hand in the admin Schedules screen.',
      columns: [{ k: 'title', label: 'Session' }, { k: 'pattern', label: 'Pattern' }, { k: 'next', label: 'Next' }, { k: 'venue', label: 'Venue' }, { k: 'city', label: 'City' }, { k: 'source', label: 'Source' }], items: reps.map(repItem) },
    { key: 'changed', title: 'Schedule pages that changed', note: 'From the Monday schedule check (not fetched by this agent). Approve = you checked it.',
      columns: [{ k: 'source', label: 'Source' }, { k: 'flagged', label: 'Flagged' }, { k: 'url', label: 'Page' }], items: changed.map(chItem) },
    ...(proposals.length || sundays || has('sources') ? [{ key: 'sources', title: 'New sources proposed', note: 'Found by a web search. Approve = worth adding after its terms are read; nothing is fetched until then.',
      columns: [{ k: 'name', label: 'Name' }, { k: 'city', label: 'City' }, { k: 'what', label: 'Lists' }, { k: 'feed', label: 'Feed' }, { k: 'url', label: 'Page' }], items: proposals.map(propItem) }] : []),
    { key: 'dropped', title: 'Left out by the agent', note: 'Dropped by the model check (private, members-only, class series, not pickleball). Approve one here to import it anyway.', columns: COLS,
      items: fresh.filter((e) => e.check.verdict === 'DROP').map((e) => item(e, ['info: dropped by the model check'])) },
  ];
  const cost = ledger.summary();
  const headerLines = [
    `Run ${runId}${dry ? ': DRY RUN with the fake client. No model was called, so every card is CHECK; fetches, dedupe, CSV and the importer dry run are real.' : ''}`,
    `API cost this run: $${cost.run.toFixed(4)} (${cost.calls} calls); month so far $${cost.month.toFixed(2)} of $${ledger.caps.month}; run cap $${ledger.caps.run}.`,
    ...header,
    `Left out before the check: ${dropped.length} (${[...new Set(dropped.map((x) => x.why))].join('; ') || 'none'})`,
    `CSV: ${rel(csvFile)} (${keep.length} rows). Importer dry run: ${dryNote}.`,
  ];
  const dir = buildReview({ runId, title: `Pickleague events review ${today()}`, intro: 'P1 events agent (PKL-097). Nothing is imported or posted from this page.', headerLines, sections, outDir });
  return { dir, csvFile, counts: { new: keep.length, sessions: reps.length, changed: changed.length, proposed: proposals.length, dropped: fresh.length - keep.length, leftOut: dropped.length, ok: sections[0].items.filter((i) => i.ok).length } };
}
