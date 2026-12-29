import { applicationSchema, type Application, type Draft, type Stage } from './types';

/** Every change to the list goes through these pure functions, whether a person or the agent asked. */
export type NewApplication = Pick<Application, 'company' | 'role'> & Partial<Omit<Application, 'id' | 'company' | 'role'>>;

let counter = 0;
export const newId = () => `app_${Date.now().toString(36)}_${(counter++).toString(36)}`;

const same = (a: Pick<Application, 'company' | 'role'>, b: Pick<Application, 'company' | 'role'>) =>
  a.company.trim().toLowerCase() === b.company.trim().toLowerCase() && a.role.trim().toLowerCase() === b.role.trim().toLowerCase();

export const findDuplicate = (apps: Application[], input: Pick<Application, 'company' | 'role'>) => apps.find((a) => same(a, input));

export function addApplication(apps: Application[], input: NewApplication, id = newId()): Application[] {
  if (findDuplicate(apps, input)) throw new Error(`${input.company} – ${input.role} is already in your list`);
  const app = applicationSchema.parse({ stage: 'applied', appliedOn: null, lastContactOn: null, ...input, id });
  return [app, ...apps];
}

export function patchApplication(apps: Application[], id: string, patch: Partial<Omit<Application, 'id'>>): Application[] {
  if (!apps.some((a) => a.id === id)) throw new Error('That application no longer exists');
  return apps.map((a) => (a.id === id ? applicationSchema.parse({ ...a, ...patch, id }) : a));
}

export function changeStage(apps: Application[], id: string, stage: Stage, today: string): Application[] {
  const app = apps.find((a) => a.id === id);
  if (!app) throw new Error('That application no longer exists');
  if (app.stage === stage) return apps;
  // A new stage is a fresh conversation, so the follow-up count starts again.
  return patchApplication(apps, id, {
    stage,
    lastContactOn: today,
    followUpsSent: 0,
    appliedOn: app.stage === 'saved' && stage === 'applied' ? (app.appliedOn ?? today) : app.appliedOn,
  });
}

/** Saves the edit form. A new stage sets its own dates, but a date the person typed always wins. */
export function editApplication(apps: Application[], id: string, values: NewApplication & Pick<Application, 'stage' | 'appliedOn' | 'lastContactOn'>, today: string): Application[] {
  const original = apps.find((a) => a.id === id);
  if (!original) throw new Error('That application no longer exists');
  if (findDuplicate(apps.filter((a) => a.id !== id), values)) throw new Error(`${values.company} – ${values.role} is already in your list`);
  const { stage, appliedOn, lastContactOn, ...rest } = values;
  // Leaving "saved" is filling in history, so take the dates as given, including "not known".
  const exact = original.stage === 'saved';
  return patchApplication(changeStage(apps, id, stage, today), id, {
    ...rest,
    ...((exact || appliedOn !== original.appliedOn) && { appliedOn }),
    ...((exact || lastContactOn !== original.lastContactOn) && { lastContactOn }),
  });
}

export function logFollowUp(apps: Application[], id: string, today: string): Application[] {
  const app = apps.find((a) => a.id === id);
  if (!app) throw new Error('That application no longer exists');
  return patchApplication(apps, id, { followUpsSent: app.followUpsSent + 1, lastContactOn: today, draft: null });
}

export const saveDraft = (apps: Application[], id: string, draft: Draft) => patchApplication(apps, id, { draft });
export const removeApplication = (apps: Application[], id: string) => apps.filter((a) => a.id !== id);
