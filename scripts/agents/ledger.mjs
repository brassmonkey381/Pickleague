/**
 * PKL-097 spend ledger (ported from marketing-studio MKT-066). Every Claude API call a PickLeague agent makes goes through here:
 *   1. preflight(): the call's worst case (estimated input + max_tokens output, every token at full price) is added to
 *      what this run and this month have spent; if either would pass its cap ($3 a run, $40 a month: Console workspace "pickleague") the call is NOT
 *      made and a BudgetError stops the run.
 *   2. record(): after the call, the real cost from response.usage is appended to the ledger file, one JSON line each.
 *
 * Live calls: state/agents/spend.jsonl (the month cap counts this file only). Dry runs with the fake client write
 * state/agents/spend-dry.jsonl, marked mock, so test runs never eat the real month.
 *
 * Prices: $ per 1M tokens, from the claude-api skill (model table cached 2026-11-03, checked 2026-11-30):
 * Haiku 5.5 $0.10 / $0.50 for prompts up to 100K tokens ($0.50 / $2.50 above), Sonnet 5.5 $2 / $10, Opus 5.5 $4 / $20.
 * Cache writes 1.25x input (5 min) or 2x (1 h; Sonnet 5.5 $4, Opus 5.5 $8); cache reads Haiku 0.1x, Sonnet 5.5 $0.10,
 * Opus 5.5 $0.20. Batch API: 50% off tokens. Web search $10 per 1,000 searches. Fallback models are listed so a
 * server-side fallback is priced at its own rate. Re-check against the pricing page before a live run.
 */
import fs from 'node:fs';
import path from 'node:path';

export const PRICES = {
  'claude-haiku-5-5': { in: 0.10, out: 0.50, cw5m: 0.125, cw1h: 0.20, cr: 0.01, long: { at: 100_000, in: 0.50, out: 2.50, cw5m: 0.625, cw1h: 1.00, cr: 0.05 } },
  'claude-sonnet-5-5': { in: 2, out: 10, cw5m: 2.5, cw1h: 4, cr: 0.10 },
  'claude-opus-5-5': { in: 4, out: 20, cw5m: 5, cw1h: 8, cr: 0.20 },
  // server-side fallback targets (priced at their own rates)
  'claude-sonnet-5': { in: 2, out: 10, cw5m: 2.5, cw1h: 4, cr: 0.20 },
  'claude-opus-5': { in: 5, out: 25, cw5m: 6.25, cw1h: 10, cr: 0.50 },
  'claude-opus-4-8': { in: 5, out: 25, cw5m: 6.25, cw1h: 10, cr: 0.50 },
};
export const BATCH_DISCOUNT = 0.5;
export const WEB_SEARCH_EACH = 10 / 1000;
export const CAPS = { run: 3, month: 40 };
export const MODELS = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5' };

export class BudgetError extends Error {}

const rateOf = (model, promptTokens) => {
  const p = PRICES[model] || PRICES[String(model).replace(/-\d{8}$/, '')];
  if (!p) throw new Error(`ledger: no price for model "${model}"; add it to PRICES before calling it`);
  return p.long && promptTokens > p.long.at ? { ...p, ...p.long } : p;
};

/** Dollar cost of one response's usage. */
export function costOf(model, usage = {}, { batch = false } = {}) {
  const u = normUsage(usage);
  const p = rateOf(model, u.in + u.cw5m + u.cw1h + u.cr);
  const tokens = (u.in * p.in + u.cw5m * p.cw5m + u.cw1h * p.cw1h + u.cr * p.cr + u.out * p.out) / 1e6;
  return round(tokens * (batch ? BATCH_DISCOUNT : 1) + u.web * WEB_SEARCH_EACH);
}

export function normUsage(usage = {}) {
  const cw = usage.cache_creation_input_tokens || 0;
  const split = usage.cache_creation || {};
  const cw1h = split.ephemeral_1h_input_tokens || 0;
  const cw5m = split.ephemeral_5m_input_tokens ?? Math.max(0, cw - cw1h);
  return { in: usage.input_tokens || 0, out: usage.output_tokens || 0, cw5m, cw1h, cr: usage.cache_read_input_tokens || 0,
    web: usage.server_tool_use?.web_search_requests || 0 };
}

/** Worst case for a call not made yet: estimated input at full price, max_tokens output, web searches at max_uses. */
export function worstCase(model, { estIn = 0, maxOut = 0, webUses = 0, batch = false }) {
  const p = rateOf(model, estIn);
  // cache writes cost up to 2x input, so the input side is priced at the 1 h write rate (the most it can cost)
  return round(((estIn * Math.max(p.in, p.cw1h) + maxOut * p.out) / 1e6) * (batch ? BATCH_DISCOUNT : 1) + webUses * WEB_SEARCH_EACH);
}

const round = (v) => Math.round(v * 1e6) / 1e6;
const monthOf = (iso) => iso.slice(0, 7);

export function openLedger({ root, runId, mock = false, caps = CAPS, log = console.log, now = () => new Date() }) {
  const dir = path.join(root, 'state/agents');
  fs.mkdirSync(dir, { recursive: true });
  const liveFile = path.join(dir, 'spend.jsonl');
  const file = mock ? path.join(dir, 'spend-dry.jsonl') : liveFile;
  const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)) : []);
  const month = monthOf(now().toISOString());
  const spentMonthLive = read(liveFile).filter((e) => e.cost && monthOf(e.ts) === month).reduce((a, e) => a + e.cost, 0);
  const entries = [];
  const runSpent = () => entries.reduce((a, e) => a + e.cost, 0);
  const append = (e) => fs.appendFileSync(file, JSON.stringify(e) + '\n');
  return {
    file, runId, mock, caps,
    get spentRun() { return round(runSpent()); },
    get spentMonth() { return round(spentMonthLive + (mock ? 0 : runSpent())); },
    entries,
    /** Throws BudgetError (and logs a stop line) if the worst case would pass a cap. Returns the worst case. */
    preflight({ step, model, estIn, maxOut, webUses = 0, batch = false, n = 1, loop, item }) {   // n: requests of one batch, checked together
      const worst = round(worstCase(model, { estIn, maxOut, webUses, batch }) * n);
      const run = runSpent(), mon = spentMonthLive + (mock ? 0 : run);
      if (run + worst > caps.run || mon + worst > caps.month) {
        const why = run + worst > caps.run ? `run cap $${caps.run}: spent $${run.toFixed(4)} + worst case $${worst.toFixed(4)}` : `month cap $${caps.month}: spent $${mon.toFixed(4)} + worst case $${worst.toFixed(4)}`;
        append({ ts: now().toISOString(), run: runId, mock, step, loop, item, model, stopped: why, cost: 0 });
        log(`STOP before ${step} (${model}${batch ? ', batch' : ''}): ${why}`);
        throw new BudgetError(`budget: ${why}`);
      }
      return worst;
    },
    record({ step, model, usage, batch = false, loop, item, id, worst }) {
      const cost = costOf(model, usage, { batch });
      const e = { ts: now().toISOString(), run: runId, mock, step, loop, item, id, model, batch, usage: normUsage(usage), cost, worst };
      entries.push(e);
      append(e);
      return cost;
    },
    summary() {
      const by = (k) => entries.reduce((m, e) => ((m[e[k]] = round((m[e[k]] || 0) + e.cost)), m), {});
      return { run: this.spentRun, month: this.spentMonth, byStep: by('step'), byLoop: by('loop'), calls: entries.length };
    },
  };
}
