#!/usr/bin/env node
/**
 * PKL-097 agents runner.
 *   node scripts/agents/run.mjs --loop=P1 --dry-run     fake client: no key read, no API call (feeds and checks are real)
 *   node scripts/agents/run.mjs --loop=P1               live: needs ANTHROPIC_API_KEY, set only by scripts/win/agents-daily.ps1
 * Caps: $3 a run, $40 a month (ledger.mjs), checked before every call. The agent never imports, sends, publishes or deploys.
 * Exit codes: 0 ok, 2 bad args, 3 budget stop, 4 error.
 */
import { ROOT, flag, has, log, fail, today } from './lib.mjs';
import { openLedger, BudgetError } from './ledger.mjs';
import { makeCaller } from './client.mjs';

const LOOPS = { P1: () => import('./p1-events.mjs').then((m) => m.runP1) };
const loop = (flag('loop') || '').toUpperCase();
if (!LOOPS[loop]) fail(`--loop must be one of ${Object.keys(LOOPS).join(', ')}`, 2);
const dry = has('dry-run') || has('mock');
const runId = `${loop.toLowerCase()}-${today()}${dry ? '-dry' : ''}`;
log(`=== PKL-097 ${loop} ${runId} ${dry ? '(dry run)' : '(live)'} ===`);
const ledger = openLedger({ root: ROOT, runId, mock: dry, log });
try {
  const caller = await makeCaller({ mock: dry, ledger, loop });
  const run = await LOOPS[loop]();
  const r = await run({ caller, ledger, dry, runId });
  const c = ledger.summary();
  log(`DONE ${loop}: ${JSON.stringify(r.counts)}; cost $${c.run.toFixed(4)} (${c.calls} calls). Review folder: ${r.dir}`);
} catch (e) {
  if (e instanceof BudgetError) fail(`PKL-097 agent stopped: ${e.message}`, 3);
  fail(`PKL-097 agent stopped: ${e.stack || e.message}`, 4);
}
