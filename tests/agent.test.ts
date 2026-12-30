import { describe, expect, it, vi } from 'vitest';
import { MAX_TURNS, decide, initialState, send } from '../src/agent/loop';
import { createAnthropicProvider, toApiMessages } from '../src/agent/providers/anthropic';
import { TOOLS, TOOL_SPECS } from '../src/agent/tools';
import { changeStage } from '../src/domain/operations';
import type { Decision, Message } from '../src/agent/types';
import { app, makeWorld, scripted } from './helpers';

const move = (stage = 'offer', id = 'a1', callId = 'c1') => ({ id: callId, name: 'change_stage', input: { id, stage } });

describe('approval', () => {
  it('changes nothing until the user approves', async () => {
    const world = makeWorld([app()]);
    const provider = scripted({ toolCalls: [move()] }, { text: 'Done' });
    const waiting = await send(initialState, 'move it', provider, world);
    expect(waiting.status).toBe('awaiting_approval');
    expect(waiting.pending[0].detail).toBe('Applied → Offer');
    expect(world.getApplications()[0].stage).toBe('applied');

    const after = await decide(waiting, { c1: 'approve' }, provider, world);
    expect(world.getApplications()[0].stage).toBe('offer');
    expect(after).toMatchObject({ status: 'idle', pending: [] });
  });
  it('treats declined and missing decisions as no', async () => {
    const noes: Record<string, Decision>[] = [{ c1: 'decline' }, {}];
    for (const decision of noes) {
      const world = makeWorld([app()]);
      const provider = scripted({ toolCalls: [move()] }, { text: 'Okay' });
      const after = await decide(await send(initialState, 'x', provider, world), decision, provider, world);
      expect(world.getApplications()[0].stage).toBe('applied');
      expect(after.messages.find((m) => m.role === 'tool')).toMatchObject({ results: [{ isError: true }] });
    }
  });
  it('can approve one change and decline another in the same turn', async () => {
    const world = makeWorld([app(), app({ id: 'a2', company: 'Beta' })]);
    const provider = scripted({ toolCalls: [move('offer'), move('rejected', 'a2', 'c2')] }, { text: 'ok' });
    await decide(await send(initialState, 'x', provider, world), { c1: 'approve', c2: 'decline' }, provider, world);
    expect(world.getApplications().map((a) => a.stage)).toEqual(['offer', 'applied']);
  });
  it('checks again at approval, in case the job was deleted meanwhile', async () => {
    const world = makeWorld([app()]);
    const provider = scripted({ toolCalls: [move()] }, { text: 'It is gone' });
    const waiting = await send(initialState, 'x', provider, world);
    world.setApplications([]);
    const after = await decide(waiting, { c1: 'approve' }, provider, world);
    expect(JSON.stringify(after.messages)).toContain('No application has id');
    expect(after.status).toBe('idle');
  });
  it('refuses a card that is out of date', async () => {
    const world = makeWorld([app({ stage: 'interview' })]);
    const provider = scripted({ toolCalls: [move()] }, { text: 'It changed' });
    const waiting = await send(initialState, 'x', provider, world); // the card says Interview → Offer
    world.setApplications(changeStage(world.getApplications(), 'a1', 'rejected', '2026-12-27'));
    await decide(waiting, { c1: 'approve' }, provider, world);
    expect(world.getApplications()[0].stage).toBe('rejected');
  });
  it('can apply two approved changes to the same job', async () => {
    const world = makeWorld([app()]);
    const provider = scripted({ toolCalls: [move('interview'), { id: 'c2', name: 'log_followup', input: { id: 'a1' } }] }, { text: 'ok' });
    await decide(await send(initialState, 'x', provider, world), { c1: 'approve', c2: 'approve' }, provider, world);
    expect(world.getApplications()[0]).toMatchObject({ stage: 'interview', followUpsSent: 1 });
  });
  it('refuses a new question while a change is waiting', async () => {
    const world = makeWorld([app()]);
    const provider = scripted({ toolCalls: [move()] });
    const waiting = await send(initialState, 'x', provider, world);
    await expect(send(waiting, 'hello', provider, world)).rejects.toThrow(/Approve or decline/);
  });
});

describe('a badly behaved model', () => {
  it('gets an error back for unknown tools and bad input, and nothing changes', async () => {
    const world = makeWorld([app()]);
    const before = world.getApplications();
    const provider = scripted(
      { toolCalls: [{ id: '1', name: 'delete_everything', input: {} }, move('ghosted'), { id: '3', name: 'log_followup', input: { id: 'made-up' } }] },
      { text: 'Sorry' },
    );
    const s = await send(initialState, 'x', provider, world);
    const tool = s.messages.find((m) => m.role === 'tool') as Extract<Message, { role: 'tool' }>;
    expect(tool.results.map((r) => r.isError)).toEqual([true, true, true]);
    expect(world.getApplications()).toBe(before);
  });
  it('is stopped if it never answers', async () => {
    const provider = scripted({ toolCalls: [{ id: '1', name: 'get_stats', input: {} }] });
    const s = await send(initialState, 'x', provider, makeWorld());
    expect(provider.calls).toBe(MAX_TURNS);
    expect(s.status).toBe('error');
  });
  it('failing keeps the conversation so the user can try again', async () => {
    const s = await send(initialState, 'hello', { name: 'x', next: () => Promise.reject(new Error('offline')) }, makeWorld());
    expect(s).toMatchObject({ status: 'error', error: 'offline', messages: [{ role: 'user', text: 'hello' }] });
  });
});

describe('tools', () => {
  it('every write tool explains itself and every spec is a JSON object schema', () => {
    for (const t of TOOLS) if (t.kind === 'write') expect(t.describe).toBeTypeOf('function');
    for (const s of TOOL_SPECS) expect(s.inputSchema.type).toBe('object');
    // The default stage must be optional for the model.
    expect(TOOL_SPECS.find((s) => s.name === 'add_application')!.inputSchema.required).toEqual(['company', 'role']);
  });
});

describe('Claude provider', () => {
  const req = { messages: [{ role: 'user', text: 'hi' }] as Message[], tools: TOOL_SPECS, today: '2026-12-27', jobCount: 1, profile: { name: 'Mani', skills: [] } };
  const respond = (body: unknown, status = 200) => vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));

  it('reads text and tool calls, and skips block types it does not know', async () => {
    const f = respond({ stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '…' }, { type: 'text', text: 'Looking' }, { type: 'tool_use', id: 't1', name: 'get_stats', input: {} }] });
    const r = await createAnthropicProvider('key', f as unknown as typeof fetch).next(req);
    expect(r).toEqual({ text: 'Looking', toolCalls: [{ id: 't1', name: 'get_stats', input: {} }] });
    const init = f.mock.calls[0][1]!;
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('key');
    expect(String(init.body)).not.toContain('"key"');
    expect(JSON.parse(String(init.body)).thinking).toEqual({ type: 'disabled' });
  });
  it('gives a plain reason for a bad key, and rejects cut-off replies', async () => {
    await expect(createAnthropicProvider('k', respond({}, 401) as unknown as typeof fetch).next(req)).rejects.toThrow(/API key/);
    await expect(createAnthropicProvider('k', respond({ stop_reason: 'max_tokens', content: [] }) as unknown as typeof fetch).next(req)).rejects.toThrow(/cut off/);
  });
  it('puts tool results in a user message and never sends two of the same role in a row', () => {
    const out = toApiMessages([
      { role: 'user', text: 'a' },
      { role: 'assistant', text: '', toolCalls: [{ id: '1', name: 'get_stats', input: {} }] },
      { role: 'tool', results: [{ callId: '1', name: 'get_stats', output: '{}', isError: false }] },
      { role: 'user', text: 'b' },
    ]);
    expect(out.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(out[2].content.map((c) => c.type)).toEqual(['tool_result', 'text']);
  });
});
