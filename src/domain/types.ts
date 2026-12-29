import { z } from 'zod';

export const STAGES = ['saved', 'applied', 'task', 'interview', 'offer', 'rejected', 'withdrawn'] as const;
export const stageSchema = z.enum(STAGES);
export type Stage = z.infer<typeof stageSchema>;

export const STAGE_LABEL: Record<Stage, string> = {
  saved: 'Saved',
  applied: 'Applied',
  task: 'Task sent',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

/** A real calendar date written as YYYY-MM-DD. "2026-02-31" is rejected, not rolled over. */
export const isoDateSchema = z.string().refine((s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}, 'Use a real date in the form YYYY-MM-DD');

export const draftSchema = z.object({
  subject: z.string(),
  body: z.string(),
  createdOn: isoDateSchema,
});
export type Draft = z.infer<typeof draftSchema>;

export const applicationSchema = z.object({
  id: z.string().min(1),
  company: z.string().trim().min(1, 'Company is required').max(120),
  role: z.string().trim().min(1, 'Role is required').max(160),
  location: z.string().max(120).default(''),
  source: z.string().max(120).default(''),
  stage: stageSchema,
  /** null means the user does not remember the date. We never guess one. */
  appliedOn: isoDateSchema.nullable(),
  /** Last time either side made contact: an interview, a reply or a follow-up. */
  lastContactOn: isoDateSchema.nullable(),
  followUpsSent: z.number().int().min(0).default(0),
  notes: z.string().max(4000).default(''),
  draft: draftSchema.nullable().default(null),
});
export type Application = z.infer<typeof applicationSchema>;

export const profileSchema = z.object({
  name: z.string().max(120).default(''),
  skills: z.array(z.string().trim().min(1)).default([]),
});
export type Profile = z.infer<typeof profileSchema>;
