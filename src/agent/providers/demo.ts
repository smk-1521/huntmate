import { STAGES, STAGE_LABEL, type Stage } from '../../domain/types';
import type { ApplicationSummary } from '../tools';
import type { Message, Provider, ProviderRequest, ToolResult } from '../types';

/**
 * Not AI. Fixed rules that speak the same protocol as a real model, so the app can be
 * tried without a key and the agent loop can be tested with the same answer every time.
 */
type Reply = { text: string; toolCalls: { id: string; name: string; input: unknown }[] };
type Target = { company: string; role?: string };
type Intent =
  | { kind: 'silent'; days: number }
  | { kind: 'due' }
  | { kind: 'advice' }
  | { kind: 'stats' }
  | ({ kind: 'draft' | 'sent' } & Target)
  | ({ kind: 'move'; stage: Stage } & Target)
  | { kind: 'add'; company: string; role: string }
  | { kind: 'help' };

const help = (company: string) =>
  'Basic mode understands a few requests:\n• What should I do today?\n• Who needs a follow-up?\n• Who hasn\'t replied in 7 days?\n• Draft a follow-up to COMPANY\n• I sent the follow-up to COMPANY\n• Move COMPANY to offer\n• Add Acme as Flutter Developer\n• How is my search going?'.replace(/COMPANY/g, () => company);
const WHAT_TO_DO = /\bwhat\b.*\b(?:do|next)\b|\bnext step|\badvi[cs]e|\bsuggest|\bhelp me\b/i;

/** "Banyan Labs – Flutter Developer" names one job when a company has several. */
function target(s: string): Target {
  const [company, ...role] = clean(s).split(/\s+[–-]\s+/);
  return role.length ? { company, role: role.join(' - ') } : { company };
}
const clean = (s: string) => s.trim().replace(/^the\s+/i, '').replace(/[.?!]+$/, '').trim();

function toStage(word: string): Stage | undefined {
  const w = clean(word).toLowerCase();
  return STAGES.find((s) => s === w || STAGE_LABEL[s].toLowerCase() === w);
}

export function parseIntent(text: string): Intent {
  const t = text.trim();
  let m = t.match(/^add\s+(.+?)\s+(?:as|for)\s+(?:an?\s+)?(.+)$/i);
  if (m) return { kind: 'add', company: clean(m[1]), role: clean(m[2]) };
  m = t.match(/^(?:move|mark|set|change)\s+(.+?)\s+(?:to|as)\s+(.+)$/i);
  const stage = m && toStage(m[2]);
  if (m && stage) return { kind: 'move', ...target(m[1]), stage };
  m = t.match(/\bi(?:'ve| have)?\s+(?:already\s+)?(?:sent|followed up).*?\b(?:to|with)\s+(.+)$/i);
  if (m) return { kind: 'sent', ...target(m[1].replace(/\s+(today|now)[.!]?$/i, '')) };
  m = t.match(/\b(?:draft|write)\b.*?\b(?:to|for|with)\s+(.+)$/i);
  if (m) return { kind: 'draft', ...target(m[1]) };
  m = t.match(/(\d+)\s*(day|week)s?/i);
  if (m) return { kind: 'silent', days: Number(m[1]) * (m[2].toLowerCase() === 'week' ? 7 : 1) };
  if (WHAT_TO_DO.test(t) && !/\byou\b/i.test(t)) return { kind: 'advice' };
  if (/follow|\bdue\b|today|chase/i.test(t)) return { kind: 'due' };
  if (/repl(y|ied)|heard|silent|quiet|respon/i.test(t)) return { kind: 'silent', days: 7 };
  if (/how many|stat|summary|going|progress/i.test(t)) return { kind: 'stats' };
  return { kind: 'help' };
}

const days = (n: number | null) => (n === null ? 'date not known' : `${n} ${n === 1 ? 'day' : 'days'} quiet`);
function step(a: ApplicationSummary): string {
  if (a.stage === 'interview') return 'You had an interview. Ask about the next step.';
  if (a.stage === 'task') return 'Ask if they have looked at your task.';
  return a.follow_ups_sent ? 'Send one last follow-up, then move on.' : 'Send a short follow-up.';
}
const MAX_STEPS = 5;
function advice(apps: ApplicationSummary[]): string {
  if (!apps.length) return 'No follow-up is due today. It is a good day to apply for new jobs.';
  const steps = apps.slice(0, MAX_STEPS).map((a, i) => `${i + 1}. ${a.company}, ${days(a.silent_days)}. ${step(a)}`);
  const more = apps.length > MAX_STEPS ? `\n${apps.length - MAX_STEPS} more in the Today tab.` : '';
  return `Do these today, most important first:\n${steps.join('\n')}${more}\nTo start, type: Draft a follow-up to ${apps[0].company}`;
}
const lines = (apps: ApplicationSummary[]) => apps.map((a) => `• ${a.company}, ${a.role}: ${days(a.silent_days)}`).join('\n');

export function draftFor(app: ApplicationSummary, userName: string) {
  const when = app.applied_on ? ` on ${app.applied_on}` : '';
  const opening: Partial<Record<Stage, string>> = {
    interview: `Thank you again for the conversation about the ${app.role} role.`,
    task: `I am writing about the task I sent for the ${app.role} role.`,
  };
  return {
    subject: `Following up: ${app.role}`,
    body: [
      'Hello,',
      `${opening[app.stage] ?? `I applied for the ${app.role} role at ${app.company}${when}.`} I am still interested and wanted to ask if there is any update.`,
      'Could you let me know the next step, or when I might hear back?',
      `Thank you,\n${userName || '[Your name]'}`,
    ].join('\n\n'),
  };
}

let n = 0;
const call = (name: string, input: unknown): Reply => ({ text: '', toolCalls: [{ id: `demo_${++n}`, name, input }] });
const say = (text: string): Reply => ({ text, toolCalls: [] });

function afterTools(intent: Intent, last: ToolResult[], req: ProviderRequest): Reply {
  const r = last[last.length - 1];
  if (r.isError) return say(r.output.startsWith('The user declined') ? 'Okay, I left everything as it was.' : `I could not do that. ${r.output}`);
  const out = JSON.parse(r.output);

  if (r.name === 'get_stats') {
    if (!out.total) return say('Your list is empty. Add your first job in the Jobs tab.');
    const parts = STAGES.filter((s) => out.by_stage[s]).map((s) => `${STAGE_LABEL[s]}: ${out.by_stage[s]}`);
    return say(`You have ${out.total} ${out.total === 1 ? 'application' : 'applications'}.\n${parts.join('\n')}\nFollow-ups due: ${out.due}`);
  }
  if (r.name === 'get_due_followups') {
    const apps: ApplicationSummary[] = out.applications;
    if (intent.kind === 'advice') return say(advice(apps));
    return say(apps.length ? `These need a follow-up, most important first:\n${lines(apps)}` : 'Nothing is due today.');
  }
  if (r.name === 'list_applications') {
    const apps: ApplicationSummary[] = out.applications;
    if (intent.kind === 'silent') return say(apps.length ? `Quiet for ${intent.days} days or more:\n${lines(apps)}` : `No open application has been quiet for ${intent.days} days.`);
    if (!('company' in intent)) return say(help(apps[0]?.company ?? 'Acme'));
    if (apps.length === 0) return say(`I could not find "${intent.company}" in your list.`);
    const exact = apps.filter((a) => a.company.toLowerCase() === intent.company.toLowerCase());
    let hits = exact.length ? exact : apps;
    if (intent.role) hits = hits.filter((a) => a.role.toLowerCase() === intent.role!.toLowerCase());
    if (hits.length === 0) return say(`I could not find "${intent.company} – ${intent.role}" in your list.`);
    if (hits.length > 1) return say(`More than one application fits "${intent.company}":\n${lines(hits)}\nSay which, like this: Draft a follow-up to ${hits[0].company} – ${hits[0].role}`);
    const app = hits[0];
    if (intent.kind === 'draft') return call('save_followup_draft', { id: app.id, ...draftFor(app, req.profile.name) });
    if (intent.kind === 'move') return call('change_stage', { id: app.id, stage: intent.stage });
    if (intent.kind === 'sent') return call('log_followup', { id: app.id });
  }
  if (r.name === 'save_followup_draft') return say(`Draft saved for ${out.saved_for}. Open the job to copy or share it.`);
  if (r.name === 'change_stage') return say(`Moved ${out.moved} to ${STAGE_LABEL[out.stage as Stage]}.`);
  if (r.name === 'log_followup') return say(`Recorded. The count for ${out.recorded_for} starts again today.`);
  if (r.name === 'add_application') return say(`Added ${out.added}.`);
  return say(help('Acme'));
}

export const demoProvider: Provider = {
  name: 'Demo',
  async next(req) {
    const last = req.messages[req.messages.length - 1];
    const question = [...req.messages].reverse().find((m): m is Extract<Message, { role: 'user' }> => m.role === 'user');
    const intent = parseIntent(question?.text ?? '');
    if (last?.role === 'tool' && last.results.length) return afterTools(intent, last.results, req);
    switch (intent.kind) {
      case 'silent': return call('list_applications', { min_silent_days: intent.days });
      case 'due': case 'advice': return call('get_due_followups', {});
      case 'stats': return call('get_stats', {});
      case 'add': return call('add_application', { company: intent.company, role: intent.role });
      case 'draft': case 'sent': case 'move': return call('list_applications', { company: intent.company });
      default: return call('list_applications', {});
    }
  },
};
