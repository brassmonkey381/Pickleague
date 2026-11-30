/**
 * PKL-097 shared helpers: paths, the day log, flags, JSON files, token estimates, read-only SQL.
 * Ported from marketing-studio scripts/setdrop/lib.mjs (MKT-066). Note for later: the runner pieces here (lib, ledger,
 * client, fetcher, review) are meant to move into the expo-foundation kit so PickLeague (PKL-097) shares them.
 * Logs never hold a key, a header or a request body.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const SUPABASE_BIN = (process.env.SUPABASE_BIN || '').trim() || 'C:/Users/Brian/tools/supabase/supabase.exe';

export const ROOT = path.resolve(import.meta.dirname, '../..');
export const AG = path.join(ROOT, 'state/agents');
export const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

export const args = process.argv.slice(2);
export const flag = (n) => (args.find((a) => a.startsWith(`--${n}=`)) || '').split('=').slice(1).join('=');
export const has = (n) => args.includes(`--${n}`);

export const today = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
fs.mkdirSync(path.join(AG, 'logs'), { recursive: true });
const logFile = path.join(AG, 'logs', `${today()}.log`);
export const log = (msg) => { console.log(msg); fs.appendFileSync(logFile, `${new Date().toISOString()} ${msg}\n`); };
export const fail = (msg, code) => { log(`FAILED: ${msg} (exit ${code})`); process.exit(code); };

export const readJson = (f, d = null) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d);
export const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 1)); };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Input token estimate for a request: text at 3 characters a token (on the high side). */
export function estimateInput(params) {
  let t = 0;
  const walk = (c) => { if (typeof c === 'string') { t += Math.ceil(c.length / 3); return; } for (const b of c || []) if (b.type === 'text') t += Math.ceil(b.text.length / 3); };
  walk(typeof params.system === 'string' ? params.system : params.system || []);
  for (const m of params.messages || []) walk(m.content);
  if (params.output_config?.format?.schema) t += Math.ceil(JSON.stringify(params.output_config.format.schema).length / 3);
  return t + 50;
}

/** Read-only SELECT on the linked project (same path the importers use). Returns rows. Never runs DDL or DML. */
export function sqlRows(query) {
  if (!/^\s*(select|with)\b/i.test(query) || /\b(insert|update|delete|alter|drop|create|grant|truncate)\b/i.test(query.replace(/'[^']*'/g, '')))
    throw new Error('sqlRows is read-only: SELECT only');
  const r = spawnSync(SUPABASE_BIN, ['db', 'query', '--linked', query, '-o', 'json'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`db query failed: ${(r.stderr || '').split('\n').filter(Boolean).slice(-1)[0] || r.status}`);
  const out = r.stdout.slice(r.stdout.indexOf('['));
  try { return JSON.parse(out); } catch { const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); return j.rows || []; }
}
export const lit = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
