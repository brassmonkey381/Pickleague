/**
 * PKL-097 Claude API caller (ported from marketing-studio MKT-066): every call is priced before it is made (ledger.preflight) and after (ledger.record).
 *
 * Live: @anthropic-ai/sdk with the key in ANTHROPIC_API_KEY, which scripts/win/agents-daily.ps1 sets for its own process
 * only. Nothing here reads a key file, and no key, header or request body is logged.
 * Dry (--dry-run / --mock): the fake client in mock.mjs answers from recorded fixtures (scripts/agents/fixtures/),
 * with the same response shape and usage numbers, so the ledger math runs exactly as live. No network call is made.
 *
 * Non-batch Sonnet 5.5 and Opus 5.5 calls carry the server-side refusal fallback (beta server-side-fallback-2026-07-01,
 * fallbacks "default"); a fallback is priced at the dearer of the two models. Batches cannot carry it.
 */
import { estimateInput, log } from './lib.mjs';
import { costOf } from './ledger.mjs';
import { createMockClient } from './mock.mjs';

const FALLBACK = new Set(['claude-sonnet-5-5', 'claude-opus-5-5']);
const POLL_MS = 60_000, BATCH_MAX_MS = 24 * 3600_000;

export async function makeCaller({ mock, ledger, loop }) {
  let client;
  if (mock) client = createMockClient();
  else {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set: start live runs through scripts/win/agents-daily.ps1 (it reads the key file for its own process only)');
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    client = new Anthropic({ maxRetries: 2 });
  }
  const webUses = (p) => (p.tools || []).filter((t) => /^web_(search|fetch)/.test(t.type || '')).reduce((a, t) => a + (t.max_uses || 5), 0);
  const priceModel = (res, asked) => {
    const fell = (res.content || []).find((b) => b.type === 'fallback');
    if (!fell || !res.model) return res.model || asked;
    // a fallback bills part at each model; price it all at the dearer one
    const probe = { input_tokens: 1e6, output_tokens: 1e6 };
    return costOf(res.model, probe) > costOf(asked, probe) ? res.model : asked;
  };
  const note = (step, model, usage, cost, extra = '') => log(`      ${step}: ${model}${extra} in ${usage?.input_tokens ?? 0} (+cache r ${usage?.cache_read_input_tokens ?? 0} w ${usage?.cache_creation_input_tokens ?? 0}) out ${usage?.output_tokens ?? 0} = $${cost.toFixed(4)}`);

  return {
    mock,
    /** One Messages call. Returns { res, json, cost }; json is the parsed structured output (or { _error }). */
    async call(step, params, meta = {}) {
      const worst = ledger.preflight({ step, model: params.model, estIn: estimateInput(params), maxOut: params.max_tokens, webUses: webUses(params), loop, item: meta.item });
      let res;
      if (mock) res = await client.messages.create({ ...params, __step: step, __meta: meta });
      else if (FALLBACK.has(params.model)) res = await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
      else res = await client.messages.create(params);
      const model = priceModel(res, params.model);
      const cost = ledger.record({ step, model, usage: res.usage, loop, item: meta.item, id: res.id, worst });
      note(step, model, res.usage, cost);
      return { res, json: parseJson(res), cost };
    },
    /** A Message Batch (50% off). items: [{ custom_id, params, meta }]. Returns Map custom_id -> { res, json }. */
    async batch(step, items) {
      if (!items.length) return new Map();
      const model = items[0].params.model;
      // the whole batch is checked at once: its largest request's worst case times the number of requests
      const estIn = Math.max(...items.map((it) => estimateInput(it.params))), maxOut = Math.max(...items.map((it) => it.params.max_tokens));
      const worst = ledger.preflight({ step, model, estIn, maxOut, batch: true, n: items.length, loop });
      const reqs = items.map((it) => ({ custom_id: it.custom_id, params: mock ? { ...it.params, __step: step, __meta: it.meta } : it.params }));
      const b = await client.messages.batches.create({ requests: reqs });
      log(`      ${step}: batch ${b.id} with ${items.length} requests (worst case $${worst.toFixed(4)})`);
      const t0 = Date.now();
      let st = b;
      while (st.processing_status !== 'ended') {
        if (Date.now() - t0 > BATCH_MAX_MS) { await client.messages.batches.cancel(b.id); throw new Error(`${step}: batch ${b.id} passed 24 h, cancelled`); }
        await new Promise((r) => setTimeout(r, mock ? 0 : POLL_MS));
        st = await client.messages.batches.retrieve(b.id);
      }
      const out = new Map();
      for await (const r of await client.messages.batches.results(b.id)) {
        if (r.result.type !== 'succeeded') { out.set(r.custom_id, { json: { _error: r.result.type } }); log(`      ${step} ${r.custom_id}: ${r.result.type}`); continue; }
        const res = r.result.message;
        const cost = ledger.record({ step, model: res.model || model, usage: res.usage, batch: true, loop, item: r.custom_id, id: r.custom_id });
        note(`${step} ${r.custom_id}`, res.model || model, res.usage, cost, ' (batch)');
        out.set(r.custom_id, { res, json: parseJson(res) });
      }
      return out;
    },
  };
}

export function parseJson(res) {
  if (res.stop_reason === 'refusal') return { _error: `refusal${res.stop_details?.category ? ` (${res.stop_details.category})` : ''}` };
  if (res.stop_reason === 'max_tokens') return { _error: 'max_tokens: output cut off' };
  const text = (res.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  try { return JSON.parse(text); } catch { return { _error: 'output is not JSON', _text: text.slice(0, 500) }; }
}
