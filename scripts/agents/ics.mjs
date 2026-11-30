/**
 * PKL-097 minimal iCalendar (RFC 5545) reader for event feeds: VEVENTs with SUMMARY, DTSTART/DTEND (UTC, TZID or
 * all-day), LOCATION, URL, UID, ORGANIZER CN, CATEGORIES, STATUS, GEO. Recurrence rules are not expanded: the feeds we
 * read (The Events Calendar "?ical=1") list each occurrence as its own VEVENT. Times come back as ISO 8601 with the
 * venue's offset (America/Los_Angeles unless the TZID says otherwise).
 */
export function parseIcs(text) {
  const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const out = [];
  let cur = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') { if (cur) out.push(toEvent(cur)); cur = null; continue; }
    if (!cur) continue;
    const m = line.match(/^([A-Z-]+)((?:;[^:]*)?):(.*)$/);
    if (!m) continue;
    const params = Object.fromEntries((m[2] || '').split(';').filter(Boolean).map((p) => { const [k, ...v] = p.split('='); return [k.toUpperCase(), v.join('=').replace(/^"|"$/g, '')]; }));
    if (!(m[1] in cur)) cur[m[1]] = { value: unescape(m[3]), params };
  }
  return out;
}
const unescape = (v) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

function toEvent(p) {
  const start = toIso(p.DTSTART), end = toIso(p.DTEND);
  const geo = p.GEO ? p.GEO.value.split(';').map(Number) : null;
  return {
    uid: p.UID?.value || null,
    title: (p.SUMMARY?.value || '').trim(),
    starts_at: start?.iso || null, ends_at: end?.iso || null, allDay: !!start?.allDay,
    location: (p.LOCATION?.value || '').replace(/\s+/g, ' ').trim(),
    url: (p.URL?.value || '').trim() || null,
    organizer: p.ORGANIZER?.params?.CN || null,
    categories: (p.CATEGORIES?.value || '').split(',').map((s) => s.trim()).filter(Boolean),
    status: (p.STATUS?.value || '').toUpperCase() || null,
    lat: geo && Number.isFinite(geo[0]) ? geo[0] : null, lng: geo && Number.isFinite(geo[1]) ? geo[1] : null,
    description: (p.DESCRIPTION?.value || '').slice(0, 1500),   // for the model check only; never copied into a summary
  };
}

function toIso(prop) {
  if (!prop) return null;
  const v = prop.value.trim();
  let m = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m || prop.params.VALUE === 'DATE') { m ||= v.match(/^(\d{4})(\d{2})(\d{2})/); return { iso: localIso(+m[1], +m[2], +m[3], 0, 0, 'America/Los_Angeles'), allDay: true }; }
  m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!m) return null;
  if (m[7]) return { iso: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])).toISOString().replace('.000Z', 'Z'), allDay: false };
  return { iso: localIso(+m[1], +m[2], +m[3], +m[4], +m[5], prop.params.TZID || 'America/Los_Angeles'), allDay: false };
}

/** Wall-clock time in a zone, as ISO 8601 with that zone's offset at that moment ("2026-12-05T11:00:00-08:00"). */
export function localIso(y, mo, d, h, mi, tz) {
  let zone = tz;
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); } catch { zone = 'America/Los_Angeles'; }
  const off = (utcMs) => {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(new Date(utcMs)).find((x) => x.type === 'timeZoneName').value;
    const mm = part.match(/GMT([+-])(\d{2}):?(\d{2})?/);
    return mm ? (mm[1] === '-' ? -1 : 1) * (+mm[2] * 60 + +(mm[3] || 0)) : 0;
  };
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const o = off(guess - off(guess) * 60_000);
  const sign = o < 0 ? '-' : '+', a = Math.abs(o);
  const pad = (x) => String(x).padStart(2, '0');
  return `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:00${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
