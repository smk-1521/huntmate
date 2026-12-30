import { describe, expect, it } from 'vitest';
import { createHandlers, readRequest } from '../server/ai.mjs';
import { initialState, retry, send } from '../src/agent/loop';
import { createSharedProvider, type Usage } from '../src/agent/providers/shared';
import { makeWorld } from './helpers';

type Groq = { status?: number; retry?: number; text?: string; call?: string };
const KEY = 'gsk_secret';

/** The real server code, with a pretend database and a pretend Groq. */
function setup(groq: Groq[], { left = 10, key = KEY, database = 200, blocked = false } = {}) {
  const models: string[] = [];
  const bodies: any[] = [];
  let questions = 0;
  const outside = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    const body = JSON.parse(String(init.body));
    if (url.includes('supabase')) {
      if (database !== 200) return new Response('{}', { status: database });
      if (headers.authorization !== 'Bearer good') return new Response('{}', { status: 401 });
      if (body.step === 'question') questions++;
      return Response.json({ blocked, left: left - questions, limit: 10 });
    }
    expect(headers.authorization).toBe(`Bearer ${KEY}`);
    models.push(body.model);
    bodies.push(body);
    const g = groq.shift() ?? { text: 'ok' };
    if (g.status) return new Response('{"error":{"message":"secret detail"}}', { status: g.status, headers: g.retry ? { 'retry-after': String(g.retry) } : {} });
    const message = g.call ? { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: g.call, arguments: '{}' } }] } : { content: g.text };
    return Response.json({ choices: [{ finish_reason: 'stop', message }], usage: { x: 1 } });
  }) as unknown as typeof fetch;
  const server = createHandlers({ key, fetchFn: outside });
  const usage: Usage[] = [];
  const provider = (token = 'good') => createSharedProvider('https://x/api/ai', async () => token, (u) => usage.push(u), ((url: string, init: RequestInit) => server.POST(new Request(url, init))) as unknown as typeof fetch, async () => undefined);
  const post = (body: unknown, token = 'good') => server.POST(new Request('https://x/api/ai', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
  return { server, provider, post, models, bodies, usage, counted: () => questions };
}
const ask = { kind: 'chat', messages: [{ role: 'user', content: 'hi' }] };

describe('the included AI', () => {
  it('answers without a key in the app, and one question with two steps counts once', async () => {
    const t = setup([{ call: 'get_due_followups' }, { text: 'Banyan Labs first.' }]);
    const state = await send(initialState, 'What should I do?', t.provider(), makeWorld());
    expect(state.messages.at(-1)).toMatchObject({ text: 'Banyan Labs first.' });
    expect(t.counted()).toBe(1);
    expect(t.usage.at(-1)).toEqual({ left: 9, limit: 10 });
  });
  it('moves to the next model when one is full, gone or confused', async () => {
    for (const status of [429, 404, 400, 500]) {
      const t = setup([{ status, retry: 500 }, { text: 'hello' }]);
      expect((await send(initialState, 'x', t.provider(), makeWorld())).status).toBe('idle');
      expect(t.models).toEqual(['openai/gpt-oss-120b', 'qwen/qwen3.8-27b']);
      expect(t.bodies[1]).not.toHaveProperty('include_reasoning');
    }
  });
  it('does not count a question nobody answered, and it can be tried again', async () => {
    const full = { status: 429, retry: 3000 };
    const t = setup([full, full, full, { text: 'now it works' }]);
    const failed = await send(initialState, 'x', t.provider(), makeWorld());
    expect(failed.error).toContain('used up for everyone');
    expect(t.counted()).toBe(0);
    expect((await retry(failed, t.provider(), makeWorld())).messages.at(-1)).toMatchObject({ text: 'now it works' });
  });
  it('stops at the daily limit without calling Groq, but finishes the last question', async () => {
    const t = setup([], { left: 0 });
    expect((await send(initialState, 'x', t.provider(), makeWorld())).error).toContain('free AI questions for today');
    expect(t.models).toEqual([]);
    expect((await t.post({ kind: 'chat', messages: [...ask.messages, { role: 'tool', tool_call_id: 'c1', content: '{}' }] })).status).toBe(200);
    expect((await setup([], { blocked: true }).post({ kind: 'search', messages: ask.messages })).status).toBe(429);
  });
  it('refuses people who are not signed in', async () => {
    const t = setup([]);
    expect((await t.post(ask, 'forged')).status).toBe(401);
    expect((await send(initialState, 'x', t.provider(''), makeWorld())).error).toContain('Sign in again');
    expect(t.models).toEqual([]);
  });
  it('never lets the caller choose the model, the size or other tools', async () => {
    const t = setup([]);
    await t.post({ ...ask, model: 'expensive', max_completion_tokens: 99999, tool_choice: 'x', stream: true });
    expect(t.bodies[0]).toMatchObject({ model: 'openai/gpt-oss-120b', max_completion_tokens: 2500 });
    expect(t.bodies[0]).not.toHaveProperty('stream');
    expect(readRequest({ ...ask, tools: [{ type: 'browser_search' }] })).toBeNull();
    for (const bad of ['not json', '[]', '{}', { kind: 'chat', messages: [] }, { kind: 'x', messages: ask.messages }, { kind: 'chat', messages: [{ role: 'boss', content: 'x' }] }]) expect((await t.post(bad)).status).toBe(400);
    expect((await t.post({ ...ask, messages: [{ role: 'user', content: 'x'.repeat(70_000) }] })).status).toBe(413);
  });
  it('never shows the key or the details of an error', async () => {
    const t = setup([{ status: 401 }]);
    const res = await t.post(ask);
    expect(res.status).toBe(503);
    expect(await res.text()).toBe('{"error":"off"}');
  });
  it('says whether it is switched on', async () => {
    const get = async (o: Parameters<typeof setup>[1], token?: string) => (await setup([], o).server.GET(new Request('https://x', { headers: token ? { authorization: `Bearer ${token}` } : {} }))).json();
    expect(await get({ key: '' })).toEqual({ ready: false });
    expect(await get({ database: 404 })).toEqual({ ready: false });
    expect(await get({})).toEqual({ ready: true });
    expect(await get({}, 'good')).toEqual({ ready: true, left: 10, limit: 10 });
  });
});
