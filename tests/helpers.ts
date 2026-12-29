import type { AgentWorld, Provider, ToolCall } from '../src/agent/types';
import { SAMPLE_DATA } from '../src/data/sample';
import { applicationSchema, type Application } from '../src/domain/types';

export const TODAY = '2026-12-27';

export const app = (patch: Partial<Application> = {}): Application =>
  applicationSchema.parse({ id: 'a1', company: 'Acme', role: 'Dev', stage: 'applied', appliedOn: '2026-12-20', lastContactOn: null, ...patch });

export function makeWorld(apps: Application[] = SAMPLE_DATA(TODAY).applications) {
  let current = apps;
  const world: AgentWorld = {
    today: () => TODAY,
    profile: () => ({ name: 'Mani', skills: ['React'] }),
    getApplications: () => current,
    setApplications: (next) => { current = next; },
  };
  return world;
}

/** A fake model that replies from a script, to force situations a real model only sometimes causes. */
export function scripted(...turns: { text?: string; toolCalls?: ToolCall[] }[]): Provider & { calls: number } {
  return {
    name: 'scripted',
    calls: 0,
    async next() {
      const t = turns[Math.min(this.calls++, turns.length - 1)];
      return { text: t.text ?? '', toolCalls: t.toolCalls ?? [] };
    },
  };
}
