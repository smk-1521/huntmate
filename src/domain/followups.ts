import { daysBetween } from './dates';
import type { Application, Stage } from './types';

/** Days of silence before a follow-up is due. Stages missing here never need one. */
export const WAIT_DAYS: Partial<Record<Stage, number>> = { applied: 7, task: 5, interview: 3 };
export const MAX_FOLLOW_UPS = 2;

export type FollowUpStatus =
  | { kind: 'due'; silentDays: number; overdueBy: number }
  | { kind: 'waiting'; silentDays: number; dueIn: number }
  | { kind: 'exhausted'; silentDays: number }
  | { kind: 'no_date' }
  | { kind: 'inactive' };

export function silentDays(app: Application, today: string): number | null {
  const last = app.lastContactOn ?? app.appliedOn;
  return last ? Math.max(0, daysBetween(last, today)) : null;
}

export function isOpen(app: Application): boolean {
  return WAIT_DAYS[app.stage] !== undefined;
}

export function followUpStatus(app: Application, today: string): FollowUpStatus {
  const wait = WAIT_DAYS[app.stage];
  if (wait === undefined) return { kind: 'inactive' };
  const silent = silentDays(app, today);
  if (silent === null) return { kind: 'no_date' };
  if (silent < wait) return { kind: 'waiting', silentDays: silent, dueIn: wait - silent };
  if (app.followUpsSent >= MAX_FOLLOW_UPS) return { kind: 'exhausted', silentDays: silent };
  return { kind: 'due', silentDays: silent, overdueBy: silent - wait };
}

const STAGE_WEIGHT: Partial<Record<Stage, number>> = { interview: 3, task: 2, applied: 1 };

/** Later stages first: a quiet interviewer is worth more than a quiet job form. Then longest silence. */
export function dueFollowUps(apps: Application[], today: string) {
  return apps
    .flatMap((app) => {
      const status = followUpStatus(app, today);
      return status.kind === 'due' ? [{ app, status }] : [];
    })
    .sort(
      (a, b) =>
        (STAGE_WEIGHT[b.app.stage] ?? 0) - (STAGE_WEIGHT[a.app.stage] ?? 0) ||
        b.status.silentDays - a.status.silentDays,
    );
}
