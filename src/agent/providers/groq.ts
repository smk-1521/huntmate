import { z } from 'zod';
import type { Message, Provider } from '../types';
import { systemPrompt } from './anthropic';

const URL = 'https://api.groq.com/openai/v1/chat/completions';
export const GROQ_MODEL = 'openai/gpt-oss-120b';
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
  return [...older, ...messages.slice(full)];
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

export function createGroqProvider(apiKey: string, fetchFn: typeof fetch = fetch, wait: (ms: number) => Promise<unknown> = sleep): Provider {
  return {
    name: 'Groq',
    async next(req) {
      const body = JSON.stringify({
        model: GROQ_MODEL,
        max_completion_tokens: 2000,
        reasoning_effort: 'medium',
        include_reasoning: false,
        messages: [{ role: 'system', content: systemPrompt(req) }, ...toChatMessages(recentMessages(req.messages))],
        tools: req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema } })),
      });
      const post = async () => {
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
        try {
          return await fetchFn(URL, { method: 'POST', signal: abort.signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` }, body });
        } catch {
          throw new Error(abort.signal.aborted ? 'The AI took too long to answer. Try again.' : 'Could not reach the AI service. Check your internet.');
        } finally {
          clearTimeout(timer);
        }
      };
      let res = await post();
      if (res.status === 429) {
        const seconds = Number(res.headers.get('retry-after') ?? NaN);
        if (seconds > 0 && seconds <= MAX_WAIT_S) {
          await wait(seconds * 1000 + 250);
          res = await post();
        }
      }
      if (!res.ok) throw new Error(explain(res.status));
      const { finish_reason, message } = responseSchema.parse(await res.json()).choices[0];
      if (finish_reason === 'length') throw new Error('The answer was too long and got cut off. Ask for something shorter.');
      return {
        text: (message.content ?? '').replace(/\*\*/g, '').trim(),
        toolCalls: (message.tool_calls ?? []).map((c) => ({ id: c.id, name: c.function.name, input: parseArguments(c.function.arguments) })),
      };
    },
  };
}
