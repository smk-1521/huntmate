import { z } from 'zod';
import { findDuplicate, newId } from '../domain/operations';
import { applicationSchema, profileSchema, type Application } from '../domain/types';

export const appDataSchema = z.object({
  version: z.literal(1),
  profile: profileSchema,
  applications: z.array(applicationSchema),
});
export type AppData = z.infer<typeof appDataSchema>;

export function parseBackup(raw: string): AppData {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error('This is not valid JSON');
  }
  const result = appDataSchema.safeParse(json);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(`Backup problem at ${issue.path.join('.') || 'top level'}: ${issue.message}`);
  }
  return result.data;
}

/** Adds what is new and leaves existing entries alone, so importing twice is safe. */
export function mergeApplications(current: Application[], incoming: Application[]) {
  const merged = [...current];
  let added = 0;
  for (const app of incoming) {
    if (findDuplicate(merged, app)) continue;
    merged.push(merged.some((a) => a.id === app.id) ? { ...app, id: newId() } : app);
    added++;
  }
  return { applications: merged, added, skipped: incoming.length - added };
}
