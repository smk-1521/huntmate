import { describe, expect, it } from 'vitest';
import { decide, initialState, send } from '../src/agent/loop';
import { createGroqProvider, findSources, GROQ_MODEL, GROQ_SEARCH_MODEL, recentMessages } from '../src/agent/providers/groq';
import { keyKind, pickProvider } from '../src/agent/providers/pick';
import type { Message } from '../src/agent/types';
import { makeWorld } from './helpers';

type Fake = { status?: number; headers?: Record<string, string>; json?: unknown };
const words = (content: string): Fake => ({ json: { choices: [{ finish_reason: 'stop', message: { content } }] } });
const calls = (name: string, args: string): Fake => ({
  json: { choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name, arguments: args } }] } }] },
});

function setup(replies: Fake[]) {
  const sent: { url: string; auth: string; body: any }[] = [];
  const waits: number[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    sent.push({ url, auth: (init.headers as Record<string, string>).authorization, body: JSON.parse(String(init.body)) });
    const r = replies.shift()!;
    return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: r.headers });
  }) as unknown as typeof fetch;
  return { sent, waits, provider: createGroqProvider('gsk_test', fetchFn, async (ms) => void waits.push(ms)) };
}

describe('Groq provider', () => {
  it('looks up jobs, then answers', async () => {
    const { sent, provider } = setup([calls('get_due_followups', '{}'), words('**Banyan Labs** first.')]);
    const state = await send(initialState, 'What should I do?', provider, makeWorld());
    expect(state).toMatchObject({ status: 'idle' });
    expect(state.messages.at(-1)).toMatchObject({ role: 'assistant', text: '**Banyan Labs** first.' });
    expect(sent[0]).toMatchObject({ url: 'https://api.groq.com/openai/v1/chat/completions', auth: 'Bearer gsk_test', body: { model: GROQ_MODEL } });
    const [, , assistant, tool] = sent[1].body.messages;
    expect(assistant.tool_calls[0]).toMatchObject({ id: 'c1', type: 'function', function: { name: 'get_due_followups' } });
    expect(tool).toMatchObject({ role: 'tool', tool_call_id: 'c1' });
    expect(tool.content).toContain('Banyan Labs');
  });

  it('still needs approval before a change', async () => {
    const world = makeWorld();
    const id = world.getApplications()[0].id;
    const { provider } = setup([calls('change_stage', JSON.stringify({ id, stage: 'offer' })), words('Done.')]);
    const waiting = await send(initialState, 'Move it to offer', provider, world);
    expect(waiting.status).toBe('awaiting_approval');
    expect(world.getApplications()[0].stage).not.toBe('offer');
    await decide(waiting, { c1: 'approve' }, provider, world);
    expect(world.getApplications()[0].stage).toBe('offer');
  });

  it('ignores null filters and survives broken arguments', async () => {
    const nulls = setup([calls('list_applications', '{"company":null,"min_silent_days":7}'), words('ok')]);
    const a = await send(initialState, 'x', nulls.provider, makeWorld());
    expect(a.messages[2]).toMatchObject({ role: 'tool', results: [{ isError: false }] });
    const broken = setup([calls('list_applications', '{"company":'), words('ok')]);
    const b = await send(initialState, 'x', broken.provider, makeWorld());
    expect(b.messages[2]).toMatchObject({ role: 'tool', results: [{ isError: true }] });
  });

  it('waits and tries once more on a short limit', async () => {
    const { waits, sent, provider } = setup([{ status: 429, headers: { 'retry-after': '3' } }, words('hi')]);
    expect((await send(initialState, 'x', provider, makeWorld())).status).toBe('idle');
    expect(waits).toEqual([3250]);
    expect(sent).toHaveLength(2);
  });

  it.each([[401, /did not accept/], [429, /free limit/], [413, /New chat/], [404, /needs an update/], [503, /busy/], [400, /different way/]])('explains error %i', async (status, text) => {
    const { provider } = setup([{ status }]);
    expect(await send(initialState, 'x', provider, makeWorld())).toMatchObject({ status: 'error', error: expect.stringMatching(text) });
  });

  it('remembers older words but drops their lookup results', () => {
    const turn = (text: string): Message[] => [
      { role: 'user', text },
      { role: 'assistant', text: '', toolCalls: [{ id: `c${text}`, name: 'get_stats', input: {} }] },
      { role: 'tool', results: [{ callId: `c${text}`, name: 'get_stats', output: '{}', isError: false }] },
      { role: 'assistant', text: `answer ${text}`, toolCalls: [] },
    ];
    const kept = recentMessages(['1', '2', '3'].flatMap(turn));
    expect(kept.slice(0, 2)).toEqual([{ role: 'user', text: '1' }, { role: 'assistant', text: 'answer 1', toolCalls: [] }]);
    expect(kept.slice(2)).toEqual(['2', '3'].flatMap(turn));
    expect(recentMessages(turn('1').slice(0, 1))).toHaveLength(1);
    expect(recentMessages(Array.from({ length: 20 }, (_, i) => turn(String(i))).flat())[0]).toEqual({ role: 'user', text: '12' });
  });

  it('searches the web with a second model and passes the result on', async () => {
    const { sent, provider } = setup([
      calls('search_web', '{"query":"Banyan funding"}'),
      { json: { choices: [{ finish_reason: 'stop', message: { content: 'Banyan raised money【1†L2-L3】. https://news.example.com/banyan', executed_tools: [{ search_results: { results: [{ title: 'Banyan', url: 'https://banyan.example/about' }, { title: 'bad', url: 'javascript:alert(1)' }] } }] } }] } },
      words('They raised money.'),
    ]);
    const state = await send(initialState, 'Tell me about Banyan', provider, makeWorld());
    expect(sent[0].body.tools.map((t: any) => t.function.name)).toContain('search_web');
    expect(sent[1].body).toMatchObject({ model: GROQ_SEARCH_MODEL, tools: [{ type: 'browser_search' }], tool_choice: 'required' });
    const tool = state.messages[2];
    if (tool.role !== 'tool') throw new Error('expected a tool result');
    expect(JSON.parse(tool.results[0].output)).toEqual({
      answer: 'Banyan raised money. https://news.example.com/banyan',
      sources: [{ title: 'Banyan', url: 'https://banyan.example/about' }, { title: 'news.example.com', url: 'https://news.example.com/banyan' }],
    });
  });

  it('keeps answering when the web search fails', async () => {
    const { provider } = setup([calls('search_web', '{"query":"x y"}'), { status: 413 }, words('I could not check that live.')]);
    const state = await send(initialState, 'x', provider, makeWorld());
    expect(state).toMatchObject({ status: 'idle' });
    expect(state.messages[2]).toMatchObject({ results: [{ isError: true }] });
  });

  it('keeps a long answer that was cut off', async () => {
    const { provider } = setup([{ json: { choices: [{ finish_reason: 'length', message: { content: 'Half an answer' } }] } }]);
    expect((await send(initialState, 'x', provider, makeWorld())).messages.at(-1)).toMatchObject({ text: expect.stringMatching(/^Half an answer[\s\S]*cut off/) });
  });

  it('never treats other text as a link', () => {
    expect(findSources({ url: 'file:///etc/passwd' }, 'no links')).toEqual([]);
  });

  it('tells the model how many jobs there are', async () => {
    const { sent, provider } = setup([words('hi')]);
    await send(initialState, 'x', provider, makeWorld([]));
    expect(sent[0].body.messages[0].content).toContain('Jobs in their list: 0');
  });
});

describe('choosing the service', () => {
  it('goes by the start of the key', () => {
    expect([keyKind('gsk_a'), keyKind('sk-ant-a'), keyKind('hello'), keyKind('')]).toEqual(['groq', 'claude', null, null]);
    expect([pickProvider('gsk_a').name, pickProvider('sk-ant-a').name, pickProvider('').name]).toEqual(['Groq', 'Claude', 'Demo']);
  });
});
