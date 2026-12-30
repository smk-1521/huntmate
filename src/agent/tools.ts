import { z } from 'zod';
import { isDocument } from '../domain/document';
import { checkFiles, toDownload } from '../domain/files';
import { dueFollowUps, followUpStatus, isOpen, silentDays } from '../domain/followups';
import { addApplication, changeStage, findDuplicate, logFollowUp, saveDraft } from '../domain/operations';
import { STAGE_LABEL, isoDateSchema, stageSchema, type Application } from '../domain/types';
import type { AgentWorld, ToolSpec, WebSearch } from './types';

type Base<S extends z.ZodType> = { name: string; description: string; schema: S };
/** Read tools only look things up, so they run at once. */
type ReadTool<S extends z.ZodType> = Base<S> & { kind: 'read'; run: (input: z.infer<S>, world: AgentWorld, searchWeb?: WebSearch) => unknown };
/** Write tools change data, so they must first describe the change in words a person can judge. */
type WriteTool<S extends z.ZodType> = Base<S> & {
  kind: 'write';
  /** Throws if the change makes no sense, before the user is ever asked about it. */
  describe: (input: z.infer<S>, world: AgentWorld) => { title: string; detail: string };
  run: (input: z.infer<S>, world: AgentWorld) => unknown;
};
export type AnyTool = ReadTool<any> | WriteTool<any>;

const read = <S extends z.ZodType>(t: Omit<ReadTool<S>, 'kind'>): AnyTool => ({ ...t, kind: 'read' });
const write = <S extends z.ZodType>(t: Omit<WriteTool<S>, 'kind'>): AnyTool => ({ ...t, kind: 'write' });

function mustFind(world: AgentWorld, id: string): Application {
  const app = world.getApplications().find((a) => a.id === id);
  if (!app) throw new Error(`No application has id "${id}". Use list_applications to get real ids.`);
  return app;
}

const label = (a: Pick<Application, 'company' | 'role'>) => `${a.company} – ${a.role}`;

function summary(a: Application, today: string) {
  return {
    id: a.id, company: a.company, role: a.role, stage: a.stage, location: a.location,
    applied_on: a.appliedOn, last_contact_on: a.lastContactOn, silent_days: silentDays(a, today),
    follow_up: followUpStatus(a, today).kind, follow_ups_sent: a.followUpsSent, has_draft: a.draft !== null, notes: a.notes,
  };
}
export type ApplicationSummary = ReturnType<typeof summary>;

const id = z.string().min(1).describe('The id from list_applications or get_due_followups');

export const WEB_TOOL = 'search_web';

export const FILE_TOOL = 'create_files';

export const TOOLS: AnyTool[] = [
  read({
    name: WEB_TOOL,
    description: 'Search the live web. Use it for anything that changes or that you are not sure of: companies, openings, salaries, news, prices, versions, events. Never put private notes or phone numbers in the query.',
    schema: z.strictObject({ query: z.string().trim().min(2).max(300).describe('A short, specific search in plain words') }),
    run: (input, world, searchWeb) => {
      if (!searchWeb) throw new Error('Web search is not available with this AI service');
      return searchWeb(input.query, world.today());
    },
  }),
  read({
    name: 'list_applications',
    description: 'Search the job list. All filters are optional and combine with AND. Results come longest-silent first.',
    schema: z.strictObject({
      company: z.string().optional().describe('Part of the company name'),
      stage: stageSchema.optional(),
      min_silent_days: z.number().int().min(0).optional().describe('Only open applications with at least this many days of silence'),
    }),
    run: (input, world) => {
      const today = world.today();
      const q = input.company?.trim().toLowerCase();
      const items = world.getApplications()
        .filter((a) => !q || a.company.toLowerCase().includes(q))
        .filter((a) => !input.stage || a.stage === input.stage)
        .map((a) => ({ open: isOpen(a), s: summary(a, today) }))
        .filter(({ open, s }) => input.min_silent_days === undefined || (open && s.silent_days !== null && s.silent_days >= input.min_silent_days))
        .map(({ s }) => s)
        .sort((a, b) => (b.silent_days ?? -1) - (a.silent_days ?? -1));
      return { total: items.length, applications: items.slice(0, 50) };
    },
  }),
  read({
    name: 'get_due_followups',
    description: 'Applications whose follow-up is due today, most important first.',
    schema: z.strictObject({}),
    run: (_input, world) => {
      const today = world.today();
      return { applications: dueFollowUps(world.getApplications(), today).map(({ app }) => summary(app, today)) };
    },
  }),
  read({
    name: 'get_stats',
    description: 'Counts by stage, and how many follow-ups are due.',
    schema: z.strictObject({}),
    run: (_input, world) => {
      const apps = world.getApplications();
      const byStage: Record<string, number> = {};
      for (const a of apps) byStage[a.stage] = (byStage[a.stage] ?? 0) + 1;
      return { total: apps.length, by_stage: byStage, due: dueFollowUps(apps, world.today()).length };
    },
  }),
  read({
    name: FILE_TOOL,
    description: 'Make a real file the user can download with one tap. The only way to give them a file. Several files become one ZIP. Text files only: html, md, csv, txt, json, svg or code. One html file can also be saved as PDF or Word from its card.',
    schema: z.strictObject({
      title: z.string().trim().min(1).max(80).describe('Short name for the whole thing'),
      files: z.array(z.strictObject({ path: z.string().trim().min(3).max(120).describe('Such as react-guide.html or src/App.jsx'), content: z.string().max(40_000).describe('The complete content, never a placeholder') })).min(1).max(12),
    }),
    run: (input) => {
      const files = checkFiles(input.files);
      return { created: toDownload(input.title, files).name, contains: files.map((f) => f.path), note: 'A Download button is now on their screen. Say in one or two sentences what is inside. Do not repeat the content.', ...(isDocument(files) ? { also: 'The card has PDF and Word buttons for this file' } : {}) };
    },
  }),
  write({
    name: 'add_application',
    description: 'Add a job to the list. Leave applied_on out if the user did not give a date.',
    schema: z.strictObject({
      company: z.string().trim().min(1).max(120),
      role: z.string().trim().min(1).max(160),
      stage: stageSchema.default('applied'),
      applied_on: isoDateSchema.optional(),
    }),
    describe: (input, world) => {
      if (findDuplicate(world.getApplications(), input)) throw new Error(`${label(input)} is already in the list`);
      return { title: `Add ${label(input)}`, detail: `Stage: ${STAGE_LABEL[input.stage as Application['stage']]}\nApplied on: ${input.applied_on ?? 'not given'}` };
    },
    run: (input, world) => {
      world.setApplications(addApplication(world.getApplications(), {
        company: input.company, role: input.role, stage: input.stage, appliedOn: input.applied_on ?? null,
      }));
      return { added: label(input) };
    },
  }),
  write({
    name: 'save_followup_draft',
    description: 'Save a follow-up message on an application. This does not send it; the user copies or shares it.',
    schema: z.strictObject({ id, subject: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(3000) }),
    describe: (input, world) => {
      const a = mustFind(world, input.id);
      return { title: `Save draft for ${label(a)}`, detail: `${a.draft ? 'This replaces the draft you have now.\n\n' : ''}Subject: ${input.subject}\n\n${input.body}` };
    },
    run: (input, world) => {
      world.setApplications(saveDraft(world.getApplications(), input.id, { subject: input.subject, body: input.body, createdOn: world.today() }));
      return { saved_for: label(mustFind(world, input.id)) };
    },
  }),
  write({
    name: 'change_stage',
    description: 'Move an application to another stage.',
    schema: z.strictObject({ id, stage: stageSchema }),
    describe: (input, world) => {
      const a = mustFind(world, input.id);
      if (a.stage === input.stage) throw new Error(`${label(a)} is already at ${STAGE_LABEL[a.stage]}`);
      return { title: `Move ${label(a)}`, detail: `${STAGE_LABEL[a.stage]} → ${STAGE_LABEL[input.stage as Application['stage']]}` };
    },
    run: (input, world) => {
      world.setApplications(changeStage(world.getApplications(), input.id, input.stage, world.today()));
      return { moved: label(mustFind(world, input.id)), stage: input.stage };
    },
  }),
  write({
    name: 'log_followup',
    description: 'Record that the user already sent a follow-up today. Only use it when the user says they sent it.',
    schema: z.strictObject({ id }),
    describe: (input, world) => {
      const a = mustFind(world, input.id);
      return { title: `Record a follow-up to ${label(a)}`, detail: `Follow-ups sent: ${a.followUpsSent} → ${a.followUpsSent + 1}\nThe silence count starts again today.` };
    },
    run: (input, world) => {
      world.setApplications(logFollowUp(world.getApplications(), input.id, world.today()));
      return { recorded_for: label(mustFind(world, input.id)) };
    },
  }),
];

export const findTool = (name: string) => TOOLS.find((t) => t.name === name);

/** The same zod schema checks the input and tells the model what to send, so the two cannot drift apart. */
const ALL_SPECS: ToolSpec[] = TOOLS.map((t) => {
  const { $schema: _drop, ...inputSchema } = z.toJSONSchema(t.schema, { io: 'input' }) as Record<string, unknown>;
  return { name: t.name, description: t.description, inputSchema };
});

/** The model is told about web search only when the chosen service can do it. */
export const toolSpecs = (web: boolean): ToolSpec[] => ALL_SPECS.filter((t) => web || t.name !== WEB_TOOL);
export const TOOL_SPECS = toolSpecs(false);
