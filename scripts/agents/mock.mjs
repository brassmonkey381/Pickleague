/**
 * PKL-097 fake Anthropic client for dry runs (--dry-run). Same surface the runner uses (messages.create,
 * beta.messages.create, messages.batches.*), no network, no key. It never invents data: extraction answers
 * "nothing found", checks answer "not checked (dry run)" and the source search proposes nothing, so every card from a
 * dry run stays CHECK.
 * Usage numbers are the request's input estimate x 0.85 and the step's typical output, so the ledger math runs as live.
 */
import { estimateInput } from './lib.mjs';

const ANSWER = {
  extract: () => ({ events: [], note: 'dry run: page text was not sent to a model' }),
  verify: () => ({ verdict: 'CHECK', is_pickleball: null, is_public: null, date_ok: null, kinds: [], summary: '', reason: 'dry run: not checked by a model' }),
  sources: () => ({ sources: [], note: 'dry run: no web search was made' }),
  facts: () => ({ facts: [], note: 'dry run: page text was not sent to a model' }),
  confirm: () => ({ verdict: 'CHECK', line: '', reason: 'dry run: not checked by a model' }),
};
const OUT = { extract: 400, verify: 160, sources: 600, facts: 300, confirm: 120 };
const WEB = { sources: 5 };   // web searches a live source search would use at most

export function createMockClient() {
  let n = 0;
  const respond = (params) => {
    const step = String(params.__step).split(/[ :]/)[0];
    const json = (ANSWER[step] || (() => ({ _error: `mock: no answer for step ${step}` })))(params);
    return { id: `msg_mock_${++n}`, type: 'message', role: 'assistant', model: params.model, stop_reason: 'end_turn', stop_details: null,
      content: [{ type: 'text', text: JSON.stringify(json) }],
      usage: { input_tokens: Math.round(estimateInput(params) * 0.85), output_tokens: OUT[step] || 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0,
        server_tool_use: { web_search_requests: WEB[step] || 0 } } };
  };
  const batches = new Map();
  const messages = {
    create: async (params) => respond(params),
    batches: {
      create: async ({ requests }) => { const id = `msgbatch_mock_${batches.size + 1}`; batches.set(id, requests.map((r) => ({ custom_id: r.custom_id, result: { type: 'succeeded', message: respond(r.params) } }))); return { id, processing_status: 'in_progress' }; },
      retrieve: async (id) => ({ id, processing_status: 'ended' }),
      results: async (id) => (async function* () { yield* batches.get(id); })(),
      cancel: async (id) => ({ id, processing_status: 'canceling' }),
    },
  };
  return { messages, beta: { messages: { create: async (p) => respond(p) } } };
}
