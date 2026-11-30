/**
 * PKL-097 source fetcher (scope section 6, fetch rules). Plain code, free, no model:
 *   - identifying User-Agent, robots.txt honoured (our agent name and *, Crawl-delay too), one request per second per host at most;
 *   - no logins, no cookies, no paywalls; a 401/403/429 drops the source for this run, never retried with other headers;
 *   - a SHA-256 of each body is kept in state/agents/cache/hashes.json, so a loop calls a model only when a page changed.
 * Returns { url, ok, status, changed, hash, body, contentType, reason }. Never logs headers or bodies.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { AG, readJson, writeJson } from './lib.mjs';

export const UA = 'PickleagueAgent/1.0 (+https://pickleague.club; pickleball event and court info for players)';
const AGENT = 'pickleagueagent';
const HASHES = path.join(AG, 'cache/hashes.json');
const GAP_MS = 1000, TIMEOUT_MS = 20_000, MAX_BYTES = 5 * 1024 * 1024;

const lastHit = new Map(), robots = new Map(), delays = new Map();   // delays: host -> robots.txt Crawl-delay in ms
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function polite(host) { const t = lastHit.get(host) || 0, wait = t + Math.max(GAP_MS, delays.get(host) || 0) - Date.now(); if (wait > 0) await sleep(wait); lastHit.set(host, Date.now()); }

async function rawGet(url) {
  const u = new URL(url);
  await polite(u.host);
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/calendar, text/html, application/xhtml+xml, */*;q=0.5' }, redirect: 'follow', signal: ctl.signal });
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, contentType: res.headers.get('content-type') || '', body: buf.subarray(0, MAX_BYTES).toString('utf8') };
  } finally { clearTimeout(timer); }
}

/** robots.txt rules for our agent, falling back to the * group. Missing or unreadable robots.txt = allowed (RFC 9309). */
async function rulesFor(origin) {
  if (robots.has(origin)) return robots.get(origin);
  let groups = [];
  try {
    const r = await rawGet(`${origin}/robots.txt`);
    if (r.status >= 200 && r.status < 300) {
      let cur = null;
      for (const line of r.body.split(/\r?\n/)) {
        const m = line.replace(/#.*/, '').trim().match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
        if (!m) continue;
        const k = m[1].toLowerCase(), v = m[2].trim();
        if (k === 'user-agent') { if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); }
        else if ((k === 'disallow' || k === 'allow') && cur) cur.rules.push({ allow: k === 'allow', path: v });
        else if (k === 'crawl-delay' && cur && Number(v) > 0) cur.delay = Math.min(Number(v), 120) * 1000;   // honoured, capped at 2 min
      }
    }
  } catch { groups = []; }
  const g = groups.find((x) => x.agents.some((a) => a !== '*' && AGENT.startsWith(a))) || groups.find((x) => x.agents.includes('*'));
  const rules = g ? g.rules.filter((x) => x.path) : [];
  if (g?.delay) delays.set(new URL(origin).host, g.delay);
  robots.set(origin, rules);
  return rules;
}
const pathMatch = (rule, p) => { const re = new RegExp('^' + rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')); return re.test(p); };
export async function allowed(url) {
  const u = new URL(url), p = u.pathname + u.search;
  const hits = (await rulesFor(u.origin)).filter((r) => pathMatch(r.path, p)).sort((a, b) => b.path.length - a.path.length || (b.allow ? 1 : -1));
  return !hits.length || hits[0].allow;
}

/** Fetch one source. key: a stable id for the hash cache (defaults to the URL). */
export async function fetchSource(url, { key = url } = {}) {
  const hashes = readJson(HASHES, {});
  const out = { url, ok: false, status: 0, changed: false, hash: null, body: '', contentType: '', reason: '' };
  if (!/^https:\/\//.test(url)) { out.reason = 'not https'; return out; }
  if (!(await allowed(url))) { out.reason = 'robots.txt disallows it'; return out; }
  let r;
  try { r = await rawGet(url); } catch (e) { out.reason = `fetch error: ${e.name === 'AbortError' ? 'timeout' : e.message}`; return out; }
  out.status = r.status; out.contentType = r.contentType;
  if ([401, 403, 429].includes(r.status)) { out.reason = `HTTP ${r.status}: dropped (not retried)`; return out; }
  if (r.status < 200 || r.status >= 300) { out.reason = `HTTP ${r.status}`; return out; }
  out.ok = true; out.body = r.body;
  out.hash = crypto.createHash('sha256').update(normalizeForHash(r.body)).digest('hex');
  const prev = hashes[key];
  out.changed = !prev || prev.hash !== out.hash;
  hashes[key] = { hash: out.hash, at: new Date().toISOString(), status: r.status };
  writeJson(HASHES, hashes);
  return out;
}
/** Strip things that change on every load (timestamps, nonces) so the hash only moves when content does. */
const normalizeForHash = (s) => s.replace(/^DTSTAMP[^\n]*\n/gm, '').replace(/nonce="[^"]*"/g, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\s+/g, ' ');

/** HTML to plain text for a model: drops scripts, styles, nav, footer and tags; keeps link URLs as "text <url>". */
export function htmlToText(html, base) {
  let s = html.replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, ' ');
  s = s.replace(/<a\s[^>]*href="([^"#][^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, h, t) => { let abs = h; try { abs = new URL(h, base).href; } catch {} return `${t} <${abs}> `; });
  s = s.replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr|\/section|\/article)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ');
  s = s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;|&lsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/&ndash;|&mdash;/g, '-').replace(/&#\d+;/g, ' ');
  return s.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');
}
