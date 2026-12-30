import { z } from 'zod';
import { removeFakeFile } from '../../domain/files';
import { isWebUrl } from '../../domain/markdown';
import { FILE_TOOL } from '../tools';
import type { Message, Provider, WebResult } from '../types';
import { systemPrompt } from './anthropic';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const GROQ_MODEL = 'openai/gpt-oss-120b';
/** A second model with its own free limit does the searching, so the main chat keeps its own. */
export const GROQ_SEARCH_MODEL = 'openai/gpt-oss-20b';
const MAX_SOURCES = 5;
const TIMEOUT_MS = 60_000;
/** The free plan allows few tokens a minute. Older questions keep their words but lose their long lookup results. */
const FULL_QUESTIONS = 2;
const REMEMBERED_QUESTIONS = 8;
const MAX_WAIT_S = 20;

const responseSchema = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullable().optional(),
        message: z.object({
          content: z.string().nullable().optional(),
          tool_calls: z.array(z.object({ id: z.string(), function: z.object({ name: z.string(), arguments: z.string() }) })).nullable().optional(),
          /** Its exact shape is not documented, so it is only searched for links. */
          executed_tools: z.unknown().optional(),
        }),
      }),
    )
    .min(1),
});

export function recentMessages(messages: Message[]): Message[] {
  const starts = messages.flatMap((m, i) => (m.role === 'user' ? [i] : []));
  const from = (keep: number) => starts[Math.max(0, starts.length - keep)] ?? 0;
  const full = from(FULL_QUESTIONS);
  const older = messages.slice(from(REMEMBERED_QUESTIONS), full).filter((m) => m.role === 'user' || (m.role === 'assistant' && m.text && !m.toolCalls.length));
  return shorten([...older, ...messages.slice(full)]);
}

const LONG_ANSWER = 2500;
const FILE_MEMORY = 6000;
/** Long answers and finished files would fill the small free limit, so the AI is reminded of them in short. */
function shorten(messages: Message[]): Message[] {
  const lastFile = messages.findLastIndex((m) => m.role === 'assistant' && m.toolCalls.some((c) => c.name === FILE_TOOL));
  const newQuestion = messages.at(-1)?.role === 'user';
  const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}\n[shortened]` : text);
  return messages.map((m, i) => {
    if (m.role !== 'assistant') return m;
    return {
      ...m,
      text: cut(m.text, LONG_ANSWER),
      toolCalls: m.toolCalls.map((c) => {
        const files = c.name === FILE_TOOL && (c.input as { files?: { path: string; content: string }[] })?.files;
        if (!Array.isArray(files)) return c;
        // "Now change the colours" needs the newest file. Nothing else does.
        const max = i === lastFile && newQuestion ? Math.floor(FILE_MEMORY / files.length) : 0;
        return { ...c, input: { ...(c.input as object), files: files.map((f) => ({ ...f, content: max ? cut(String(f.content), max) : '[already saved for the user]' })) } };
      }),
    };
  });
}

/** Groq counts the question and the room kept for the answer together, and the free plan allows 8,000 a minute. */
export function answerRoom(messages: unknown, tools: unknown): number {
  const asked = Math.ceil((JSON.stringify(messages).length + JSON.stringify(tools ?? []).length) / 3.8);
  return Math.max(1500, Math.min(5000, 7600 - asked));
}

/** Our message list in the OpenAI shape that Groq uses. */
export function toChatMessages(messages: Message[]): Record<string, unknown>[] {
  return messages.flatMap<Record<string, unknown>>((m) => {
    if (m.role === 'user') return [{ role: 'user', content: m.text }];
    if (m.role === 'tool') return m.results.map((r) => ({ role: 'tool', tool_call_id: r.callId, content: r.output }));
    const tool_calls = m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input) } }));
    return [{ role: 'assistant', content: m.text, ...(tool_calls.length ? { tool_calls } : {}) }];
  });
}

/** Broken JSON is passed on as text. The agent loop then rejects it and tells the model why. */
function parseArguments(raw: string): unknown {
  try {
    const value: unknown = JSON.parse(raw || '{}');
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return value ?? {};
    // This model often writes null for a filter it does not want.
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null));
  } catch {
    return raw;
  }
}

function explain(status: number): string {
  if (status === 401 || status === 403) return 'Groq did not accept your API key. Check it in Settings.';
  if (status === 429) return 'You reached the free limit for now. Wait a minute and try again. If it keeps happening, the limit for today is used up.';
  if (status === 413) return 'That was too much for the free plan. Tap New chat and ask a smaller question.';
  if (status === 404) return 'This AI model is no longer offered by Groq. The app needs an update.';
  if (status >= 500) return 'The AI service is busy. Try again soon.';
  return `The AI could not finish this request (error ${status}). Try asking in a different way.`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const hostOf = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#]/)[0];

/** Collects links from the search details and from the answer itself. */
export function findSources(details: unknown, answer: string): WebResult['sources'] {
  const found = new Map<string, string>();
  const walk = (node: unknown, depth: number) => {
    if (depth > 8 || node === null || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach((n) => walk(n, depth + 1));
    const { url, title } = node as Record<string, unknown>;
    if (typeof url === 'string' && isWebUrl(url) && !found.has(url)) found.set(url, typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : hostOf(url));
    for (const v of Object.values(node)) walk(v, depth + 1);
  };
  walk(details, 0);
  for (const [url] of answer.matchAll(/https?:\/\/[^\s)\]>"']+[^\s)\]>"'.,;:]/g)) if (!found.has(url)) found.set(url, hostOf(url));
  return [...found].slice(0, MAX_SOURCES).map(([url, title]) => ({ title, url }));
}

/** The search model marks its sources like 【2†L6-L10】, which means nothing to a reader. */
const stripMarks = (text: string) => text.replace(/\s*【[^】]*】/g, '');

type ChatRequest = { kind: 'chat' | 'search'; messages: Record<string, unknown>[]; tools?: unknown[] };
/** Where requests go: straight to Groq with the person's own key, or to the HuntMate server, which holds a shared one. */
export type Connection = {
  name: string;
  url: string;
  headers: () => Promise<Record<string, string>>;
  body: (req: ChatRequest) => Record<string, unknown>;
  explain: (res: Response) => string | Promise<string>;
  onReply?: (json: unknown) => void;
};

export function createGroqProvider(apiKey: string, fetchFn: typeof fetch = fetch, wait: (ms: number) => Promise<unknown> = sleep): Provider {
  return connect(
    {
      name: 'Groq',
      url: GROQ_URL,
      headers: async () => ({ authorization: `Bearer ${apiKey}` }),
      body: ({ kind, messages, tools }) =>
        kind === 'chat'
          ? { model: GROQ_MODEL, max_completion_tokens: answerRoom(messages, tools), reasoning_effort: 'medium', include_reasoning: false, messages, tools }
          : { model: GROQ_SEARCH_MODEL, max_completion_tokens: 2000, reasoning_effort: 'low', messages, tools: [{ type: 'browser_search' }], tool_choice: 'required' },
      explain: (res) => explain(res.status),
    },
    fetchFn,
    wait,
  );
}

export function connect(to: Connection, fetchFn: typeof fetch = fetch, wait: (ms: number) => Promise<unknown> = sleep): Provider {
  const post = async (body: string) => {
    const headers = { 'content-type': 'application/json', ...(await to.headers()) };
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      return await fetchFn(to.url, { method: 'POST', signal: abort.signal, headers, body });
    } catch {
      throw new Error(abort.signal.aborted ? 'The AI took too long to answer. Try again.' : 'Could not reach the AI service. Check your internet.');
    } finally {
      clearTimeout(timer);
    }
  };
  const complete = async (request: ChatRequest) => {
    const body = JSON.stringify(to.body(request));
    let res = await post(body);
    if (res.status === 429) {
      const seconds = Number(res.headers.get('retry-after') ?? NaN);
      if (seconds > 0 && seconds <= MAX_WAIT_S) {
        await wait(seconds * 1000 + 250);
        res = await post(body);
      }
    }
    if (!res.ok) throw new Error(await to.explain(res));
    const json: unknown = await res.json();
    to.onReply?.(json);
    return responseSchema.parse(json).choices[0];
  };

  return {
    name: to.name,
    async next(req) {
      const { finish_reason, message } = await complete({
        kind: 'chat',
        messages: [{ role: 'system', content: systemPrompt(req, true) }, ...toChatMessages(recentMessages(req.messages))],
        tools: req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema } })),
      });
      const text = removeFakeFile(stripMarks(message.content ?? '').trim());
      // A long answer that got cut off is still useful. A cut-off tool call is not.
      if (finish_reason === 'length' && !text) throw new Error('The answer or file got too long and was cut off. Ask for a shorter one, or for part 1 first.');
      return {
        text: finish_reason === 'length' ? `${text}\n\n(This answer was cut off. Ask me to continue.)` : text,
        toolCalls: finish_reason === 'length' ? [] : (message.tool_calls ?? []).map((c) => ({ id: c.id, name: c.function.name, input: parseArguments(c.function.arguments) })),
      };
    },
    async searchWeb(query, today) {
      const { message } = await complete({
        kind: 'search',
        messages: [
          { role: 'system', content: `Today is ${today}. Search the web and answer in under 150 words, using only what you find. Give dates and numbers where they matter. End with the full web addresses of the pages you used.` },
          { role: 'user', content: query },
        ],
      });
      const answer = stripMarks(message.content ?? '').trim();
      if (!answer) throw new Error('The web search found nothing useful');
      return { answer, sources: findSources(message.executed_tools, answer) };
    },
  };
}
