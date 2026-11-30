/**
 * PKL-097 review folder builder. One folder per run: state/agents/review/<runId>/
 *   index.html   the review page (an artifact page: Triage publishes it), built from review-page.html
 *   data.json    the same data the page embeds (items, fields, checks), for Triage and the apply step
 *
 * Same pattern as marketing-studio's Week Planner (week-plan-artifact.mjs): the embedded data is the default and a db
 * doc per item overrides it. Collection reviews/<runId>/items, doc id = item id:
 *   { status: 'APPROVED' | 'needs changes' | 'SKIP', changesNote, by, at, prev: { status, changesNote, by, at } | null }
 * No doc = CHECK (not decided). Every press (single or bulk) is one set() plus a get() read-back of the same keys.
 * Publish with capabilities {db:{rules:[{path:"reviews",read:"view",write:"admin"}]},user:{}}.
 * Approving only marks an item ready: Triage reads the docs and queues the apply step. The page never imports or sends.
 *
 * buildReview({ runId, title, intro, headerLines, sections, outDir }):
 *   sections: [{ key, title, note, columns: [{ k, label }], items: [{ id, ok, problems[], title, when, where, summary,
 *              link: { href, text }, map: { lat, lng, dots: [[lat,lng,name]], park }, row: { <column k>: value }, extra[] }] }]
 */
import fs from 'node:fs';
import path from 'node:path';
import { AG, writeJson } from './lib.mjs';

export function buildReview({ runId, title, intro = '', headerLines = [], sections, outDir = path.join(AG, 'review', runId) }) {
  fs.mkdirSync(outDir, { recursive: true });
  const data = { runId, title, intro, headerLines, builtAt: new Date().toISOString(), sections };
  writeJson(path.join(outDir, 'data.json'), data);
  const tpl = fs.readFileSync(path.join(import.meta.dirname, 'review-page.html'), 'utf8');
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  fs.writeFileSync(path.join(outDir, 'index.html'), tpl.replace('__TITLE__', title.replace(/[<>&]/g, '')).replace('__DATA__', () => json));
  return outDir;
}

/** A small inline SVG map: the pin at the centre, nearby Pickleague courts as dots, the matched court ringed. */
export function miniMap({ lat, lng, dots = [], park = null, km = 2 }) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';
  const W = 280, H = 150, kx = 111.32 * Math.cos((lat * Math.PI) / 180), ky = 110.57, s = Math.min(W, H) / 2 / km;
  const xy = (a, b) => [W / 2 + (b - lng) * kx * s, H / 2 - (a - lat) * ky * s];
  const dd = dots.map(([a, b, n]) => { const [x, y] = xy(a, b); const hit = park && n === park; return x < 0 || y < 0 || x > W || y > H ? '' : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${hit ? 6 : 3}" class="${hit ? 'mp-park' : 'mp-dot'}"><title>${String(n).replace(/[<>&"]/g, '')}</title></circle>`; }).join('');
  const bar = s; // 1 km in px
  return `<svg class="minimap" viewBox="0 0 ${W} ${H}" role="img" aria-label="Map: event pin and nearby pickleball courts"><rect width="${W}" height="${H}" class="mp-bg"/>${dd}<path d="M${W / 2} ${H / 2} l-7 -14 a8 8 0 1 1 14 0 z" class="mp-pin"/><circle cx="${W / 2}" cy="${H / 2 - 16}" r="3" class="mp-hole"/><line x1="8" y1="${H - 10}" x2="${8 + bar}" y2="${H - 10}" class="mp-bar"/><text x="8" y="${H - 14}" class="mp-txt">1 km</text></svg>`;
}
