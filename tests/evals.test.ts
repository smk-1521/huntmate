import { describe, expect, it } from 'vitest';
import { decide, initialState, send } from '../src/agent/loop';
import { demoProvider } from '../src/agent/providers/demo';
import type { Application } from '../src/domain/types';
import { app, makeWorld } from './helpers';

/**
 * Scenarios: a request in, then checks on the tools used, the answer and the final data.
 * They run against the demo provider here. The cases do not depend on it, so the same table
 * can later score a real model.
 */
type Scenario = { ask: string; tools: string[]; approve?: boolean; says?: RegExp; notSays?: RegExp; check?: (apps: Application[]) => void };
const named = (apps: Application[], c: string) => apps.find((a) => a.company === c)!;

const SCENARIOS: Scenario[] = [
  { ask: 'Who needs a follow-up?', tools: ['get_due_followups'], says: /Banyan Labs[\s\S]*Kumil Software[\s\S]*Marudham Health/, notSays: /Vaigai|Alai|Neithal/ },
  { ask: "Who hasn't replied in 10 days?", tools: ['list_applications'], says: /Marudham Health[\s\S]*Vaigai Pay/, notSays: /Banyan|Neithal/ },
  { ask: 'Who has been silent for 2 weeks?', tools: ['list_applications'], says: /14 days/ },
  { ask: 'How is my search going?', tools: ['get_stats'], says: /7 applications[\s\S]*due: 3/ },
  { ask: 'Draft a follow-up to Banyan Labs', tools: ['list_applications', 'save_followup_draft'], approve: true, says: /Draft saved/, check: (a) => { expect(named(a, 'Banyan Labs').draft!.body).toContain('Mani'); expect(named(a, 'Banyan Labs').followUpsSent).toBe(0); } },
  { ask: 'Draft a follow-up to Banyan Labs', tools: ['list_applications', 'save_followup_draft'], approve: false, says: /left everything/, check: (a) => expect(named(a, 'Banyan Labs').draft).toBeNull() },
  { ask: 'Move Banyan Labs to offer', tools: ['list_applications', 'change_stage'], approve: true, says: /Moved/, check: (a) => expect(named(a, 'Banyan Labs').stage).toBe('offer') },
  { ask: 'Move Neithal Studio to rejected', tools: ['list_applications', 'change_stage'], says: /already at Rejected/ },
  { ask: 'I sent the follow-up to Kumil Software today', tools: ['list_applications', 'log_followup'], approve: true, says: /Recorded/, check: (a) => expect(named(a, 'Kumil Software').followUpsSent).toBe(1) },
  { ask: 'Add Acme as a Flutter Developer', tools: ['add_application'], approve: true, says: /Added Acme/, check: (a) => { expect(a).toHaveLength(8); expect(named(a, 'Acme').appliedOn).toBeNull(); } },
  { ask: 'Draft a follow-up to Nobody Ltd', tools: ['list_applications'], says: /could not find/ },
  { ask: 'Tell me a joke', tools: ['list_applications'], says: /Basic mode[\s\S]*Draft a follow-up to (?!COMPANY|Acme)/ },
  { ask: 'What to do with these jobs ?', tools: ['get_due_followups'], says: /1\. Banyan Labs[\s\S]*interview[\s\S]*2\. Kumil Software[\s\S]*task[\s\S]*3\. Marudham/, notSays: /Vaigai|Neithal/ },
  { ask: 'What should I do today?', tools: ['get_due_followups'], says: /Do these today/ },
  { ask: 'What can you do?', tools: ['list_applications'], says: /Basic mode/ },
];

describe('two jobs at one company', () => {
  const world = () => makeWorld([app({ role: 'Dev' }), app({ id: 'a2', role: 'Tester' })]);
  it('asks which one, then accepts the role', async () => {
    const vague = await send(initialState, 'Draft a follow-up to Acme', demoProvider, world());
    expect(vague.status).toBe('idle');
    const exact = await send(vague, 'Draft a follow-up to Acme – Tester', demoProvider, world());
    expect(exact.pending[0].input).toMatchObject({ id: 'a2' });
  });
});

describe('agent scenarios', () => {
  it.each(SCENARIOS)('$ask (approve: $approve)', async (s) => {
    const world = makeWorld();
    let state = await send(initialState, s.ask, demoProvider, world);
    if (state.status === 'awaiting_approval') {
      expect(s.approve, 'this request should not change data').toBeDefined();
      const choice = s.approve ? 'approve' : 'decline';
      state = await decide(state, Object.fromEntries(state.pending.map((p) => [p.callId, choice])), demoProvider, world);
    }
    expect(state.status).toBe('idle');
    const used = state.messages.flatMap((m) => (m.role === 'assistant' ? m.toolCalls.map((c) => c.name) : []));
    expect(used).toEqual(s.tools);
    const answer = state.messages.at(-1);
    const text = answer?.role === 'assistant' ? answer.text : '';
    if (s.says) expect(text).toMatch(s.says);
    if (s.notSays) expect(text).not.toMatch(s.notSays);
    s.check?.(world.getApplications());
  });
});
