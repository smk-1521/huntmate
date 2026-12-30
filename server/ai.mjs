// The included AI. The app sends a question here, and this adds the secret Groq key that no app or web page may hold.
// Nothing people write is stored or logged.

const SUPABASE_URL = 'https://nxtnrpyndtnjqzqfayzx.supabase.co';
const SUPABASE_KEY = 'sb_publishable_b7Gtz2DhHBgn0G2jdexqlg__tj8fm56'; // public by design
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

const OSS = { include_reasoning: false };
/** Each model has its own free limit, so when one is full the next one answers. Best first. */
const CHAT = [
  { model: 'openai/gpt-oss-120b', reasoning_effort: 'medium', ...OSS },
  { model: 'qwen/qwen3.8-27b', reasoning_effort: 'low', reasoning_format: 'hidden' },
  { model: 'openai/gpt-oss-20b', reasoning_effort: 'medium', ...OSS },
];
const SEARCH = [
  { model: 'openai/gpt-oss-20b', reasoning_effort: 'low' },
  { model: 'openai/gpt-oss-120b', reasoning_effort: 'low' },
];
const MAX_BODY = 60_000;
const MAX_TOOLS = 15;
const TIMEOUT_MS = 27_000; // leaves room for a second model inside the 60 seconds Vercel allows

const reply = (status, body, headers = {}) => Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } });
const stop = (status, code, headers) => reply(status, { error: code }, headers);

/** Groq counts the question and the room kept for the answer together, and the free plan allows 8,000 a minute. */
function answerRoom(messages, tools) {
  const asked = Math.ceil((JSON.stringify(messages).length + JSON.stringify(tools).length) / 3.8);
  return Math.max(1500, Math.min(5000, 7600 - asked));
}

/** Picks out only what a chat needs. The caller can never choose the model, the size of an answer, or other tools. */
export function readRequest(body) {
  if (!body || typeof body !== 'object' || !['chat', 'search'].includes(body.kind)) return null;
  if (!Array.isArray(body.messages) || !body.messages.length) return null;
  const messages = [];
  for (const m of body.messages) {
    if (!m || !['system', 'user', 'assistant', 'tool'].includes(m.role) || (m.content != null && typeof m.content !== 'string')) return null;
    messages.push({
      role: m.role,
      content: m.content ?? '',
      ...(m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length ? { tool_calls: m.tool_calls } : {}),
      ...(m.role === 'tool' ? { tool_call_id: String(m.tool_call_id ?? '') } : {}),
    });
  }
  if (body.kind === 'search') return { kind: 'search', question: false, request: { messages, max_completion_tokens: 2000, tools: [{ type: 'browser_search' }], tool_choice: 'required' } };
  const tools = Array.isArray(body.tools) ? body.tools : [];
  if (tools.length > MAX_TOOLS || tools.some((t) => t?.type !== 'function')) return null;
  // The person wrote last, so this starts a question. Otherwise the AI is still working on one.
  return { kind: 'chat', question: messages.at(-1).role === 'user', request: { messages, max_completion_tokens: answerRoom(messages, tools), ...(tools.length ? { tools } : {}) } };
}

export function createHandlers({ key, fetchFn = fetch }) {
  const useAi = (login, step) =>
    fetchFn(`${SUPABASE_URL}/rest/v1/rpc/use_ai`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json', ...(login ? { authorization: login } : {}) }, body: JSON.stringify({ step }) });

  /** Tells the app whether the included AI is switched on here, and how many questions this person has left. */
  async function GET(request) {
    if (!key) return reply(200, { ready: false });
    const login = request.headers.get('authorization');
    const res = await useAi(login, 'peek').catch(() => null);
    // Without a login the database says "not allowed". "Not found" means ai-limit.sql was never run.
    if (!res || res.status === 404 || res.status >= 500) return reply(200, { ready: false });
    return reply(200, { ready: true, ...(login && res.ok ? { ...pick(await res.json()), blocked: undefined } : {}) });
  }

  async function POST(request) {
    if (!key) return stop(503, 'off');
    const login = request.headers.get('authorization');
    if (!login?.startsWith('Bearer ')) return stop(401, 'sign_in');
    const text = await request.text();
    if (text.length > MAX_BODY) return stop(413, 'too_long');
    let ask = null;
    try {
      ask = readRequest(JSON.parse(text));
    } catch {
      // Answered just below, like any other request we cannot read.
    }
    if (!ask) return stop(400, 'bad_request');

    const gate = await useAi(login, 'request').catch(() => null);
    if (!gate || gate.status === 404 || gate.status >= 500) return stop(503, 'off');
    if (!gate.ok) return stop(401, 'sign_in');
    let usage = pick(await gate.json());
    // Someone on their last question still gets it finished: only a new question needs one left.
    if (usage.blocked || (ask.question && usage.left < 1)) return stop(429, 'daily_limit');

    let waitFor = Infinity;
    let failed = 502;
    for (const settings of ask.kind === 'search' ? SEARCH : CHAT) {
      let res;
      try {
        res = await fetchFn(GROQ_URL, { method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...ask.request, ...settings }) });
      } catch {
        continue;
      }
      if (res.ok) {
        const { choices } = await res.json();
        if (ask.question) {
          const counted = await useAi(login, 'question').catch(() => null);
          if (counted?.ok) usage = pick(await counted.json());
        }
        return reply(200, { choices, left: usage.left, limit: usage.limit });
      }
      if (res.status === 401 || res.status === 403) return stop(503, 'off'); // our key, not the person's login
      if (res.status === 429) waitFor = Math.min(waitFor, Number(res.headers.get('retry-after')) || 60);
      else if (res.status === 413) failed = 413;
    }
    if (waitFor < Infinity) return stop(429, waitFor <= 120 ? 'busy' : 'shared_limit', { 'retry-after': String(Math.ceil(waitFor)) });
    return stop(failed, failed === 413 ? 'too_long' : 'failed');
  }
  return { GET, POST };
}

const pick = ({ left, limit, blocked = false }) => ({ left, limit, blocked });
