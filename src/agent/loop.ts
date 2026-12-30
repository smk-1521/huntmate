import { findTool, toolSpecs, type AnyTool } from './tools';
import type { AgentState, AgentWorld, Decision, Message, Proposal, Provider, ToolCall, ToolResult, WebSearch } from './types';

/** Stops a confused model from calling tools forever. */
export const MAX_TURNS = 8;

export const initialState: AgentState = { messages: [], status: 'idle', pending: [], readyResults: [] };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const ok = (call: { id: string; name: string }, value: unknown): ToolResult => ({ callId: call.id, name: call.name, output: JSON.stringify(value), isError: false });
const fail = (call: { id: string; name: string }, text: string): ToolResult => ({ callId: call.id, name: call.name, output: text, isError: true });

/** Never trust tool input: the model wrote it, so check it like a form from the internet. */
function check(name: string, input: unknown): { tool: AnyTool; input: any } {
  const tool = findTool(name);
  if (!tool) throw new Error(`There is no tool called "${name}"`);
  const parsed = tool.schema.safeParse(input);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i: { path: PropertyKey[]; message: string }) => `${i.path.map(String).join('.') || 'input'}: ${i.message}`);
    throw new Error(`Bad input. ${problems.join('; ')}`);
  }
  return { tool, input: parsed.data };
}

/** Splits one turn's calls: lookups run now, changes become proposals, mistakes become error results. */
async function handleCalls(calls: ToolCall[], world: AgentWorld, searchWeb?: WebSearch) {
  const results: ToolResult[] = [];
  const proposals: Proposal[] = [];
  for (const call of calls) {
    try {
      const { tool, input } = check(call.name, call.input);
      if (tool.kind === 'read') results.push(ok(call, await tool.run(input, world, searchWeb)));
      else proposals.push({ callId: call.id, toolName: call.name, input, ...tool.describe(input, world) });
    } catch (e) {
      results.push(fail(call, message(e)));
    }
  }
  return { results, proposals };
}

/** Ask the model, run its lookups, show it the results, repeat. Stops for words, for approval, or at the limit. */
async function run(messages: Message[], provider: Provider, world: AgentWorld): Promise<AgentState> {
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    let reply;
    try {
      reply = await provider.next({ messages, tools: toolSpecs(!!provider.searchWeb), today: world.today(), profile: world.profile(), jobCount: world.getApplications().length });
    } catch (e) {
      return { messages, status: 'error', pending: [], readyResults: [], error: message(e) };
    }
    messages = [...messages, { role: 'assistant', text: reply.text, toolCalls: reply.toolCalls }];
    if (reply.toolCalls.length === 0) return { ...initialState, messages };

    const { results, proposals } = await handleCalls(reply.toolCalls, world, provider.searchWeb);
    if (proposals.length > 0) return { messages, status: 'awaiting_approval', pending: proposals, readyResults: results };
    messages = [...messages, { role: 'tool', results }];
  }
  return { messages, status: 'error', pending: [], readyResults: [], error: `Stopped after ${MAX_TURNS} steps without an answer. Try a smaller question.` };
}

export async function send(state: AgentState, text: string, provider: Provider, world: AgentWorld): Promise<AgentState> {
  if (state.status === 'awaiting_approval') throw new Error('Approve or decline the pending change first');
  if (!text.trim()) return state;
  return run([...state.messages, { role: 'user', text: text.trim() }], provider, world);
}

/** Where the newest question starts, or -1. */
export const lastQuestion = (messages: Message[]) => messages.findLastIndex((m) => m.role === 'user');

const changedSomething = (messages: Message[]) =>
  messages.slice(lastQuestion(messages) + 1).some((m) => m.role === 'tool' && m.results.some((r) => !r.isError && findTool(r.name)?.kind === 'write'));

/** A finished answer that already changed the list is not repeated, or the same change could be made twice. */
export const canRetry = (state: AgentState) =>
  lastQuestion(state.messages) >= 0 && (state.status === 'error' || (state.status === 'idle' && !changedSomething(state.messages)));

/** Answers the newest question again. */
export async function retry(state: AgentState, provider: Provider, world: AgentWorld): Promise<AgentState> {
  if (!canRetry(state)) return state;
  const last = state.messages.at(-1);
  const answered = last?.role === 'assistant' && last.toolCalls.length === 0;
  // After a change was made, carry on from its result instead of starting over.
  if (changedSomething(state.messages)) return answered ? { ...initialState, messages: state.messages } : run(state.messages, provider, world);
  const next = await run(state.messages.slice(0, lastQuestion(state.messages) + 1), provider, world);
  // No connection must not cost the person the answer they already had.
  return next.status === 'error' && answered ? { ...next, messages: state.messages } : next;
}

/** Describes a proposal again and refuses it if the card the user read is no longer true. */
function recheck(p: Proposal, world: AgentWorld) {
  const { tool, input } = check(p.toolName, p.input);
  if (tool.kind === 'write') {
    const now = tool.describe(input, world);
    if (now.title !== p.title || now.detail !== p.detail) throw new Error('This job changed after the card was shown, so nothing was done. Look it up again.');
  }
  return () => tool.run(input, world);
}

/** Applies approved changes. Everything is checked again: the list may have changed since the card appeared. */
export async function decide(state: AgentState, decisions: Record<string, Decision>, provider: Provider, world: AgentWorld): Promise<AgentState> {
  if (state.status !== 'awaiting_approval') return state;
  const results = [...state.readyResults];
  // Check every card before changing anything, or the first change would make a second card for the same job look out of date.
  const apply = new Map<string, () => unknown>();
  for (const p of state.pending) {
    if (decisions[p.callId] !== 'approve') continue;
    try {
      apply.set(p.callId, recheck(p, world));
    } catch (e) {
      apply.set(p.callId, () => { throw e; });
    }
  }
  for (const p of state.pending) {
    const call = { id: p.callId, name: p.toolName };
    if (decisions[p.callId] !== 'approve') {
      results.push(fail(call, 'The user declined this change. Do not try it again unless they ask.'));
      continue;
    }
    try {
      results.push(ok(call, apply.get(p.callId)!()));
    } catch (e) {
      results.push(fail(call, message(e)));
    }
  }
  return run([...state.messages, { role: 'tool', results }], provider, world);
}
