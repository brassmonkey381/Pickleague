#!/usr/bin/env node
/**
 * PKL-097 apply prep (run by Triage after Brian approves on the review page).
 *   node scripts/agents/approved-csv.mjs --run=p1-2026-11-30 --ids=ev-abc,ev-def
 * Writes state/agents/review/<run>/events-<run>-approved.csv with only those rows (CSV-SPEC columns), for the run-queue
 * step "node scripts/import-outside-events.mjs <csv>" (dry run) then "--apply". Writes nothing to the database itself.
 */
import fs from 'node:fs';
import path from 'node:path';
import { AG, flag, fail, readJson } from './lib.mjs';
import { CSV_COLS as COLS } from './p1-events.mjs';

const run = flag('run'), ids = new Set(flag('ids').split(',').filter(Boolean));
if (!run || !ids.size) fail('pass --run=<runId> and --ids=<comma-separated item ids>', 2);
const data = readJson(path.join(AG, 'review', run, 'data.json'));
if (!data) fail(`no review data for ${run}`, 2);
const items = data.sections.flatMap((s) => s.items).filter((i) => ids.has(i.id));
const missing = [...ids].filter((id) => !items.some((i) => i.id === id));
if (missing.length) fail(`not in ${run}: ${missing.join(', ')}`, 2);
if (items.some((i) => !i.csv)) fail('only New events / Left out cards can be imported; sessions, schedule pages and sources are done by hand', 2);
const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const out = path.join(AG, 'review', run, `events-${run}-approved.csv`);
fs.writeFileSync(out, [COLS.join(','), ...items.map((i) => COLS.map((c) => q(i.csv[c])).join(','))].join('\n') + '\n');
console.log(`ok: ${items.length} approved rows -> ${out}`);
