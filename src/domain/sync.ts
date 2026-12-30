import type { AppData } from '../data/backup';
import { findDuplicate } from './operations';
import { applicationSchema, type Application, type Profile } from './types';

/** What the account holds. `unreadable` lists jobs saved by a newer app version, which this one must leave alone. */
export type Remote = { profile: Profile | null; applications: Application[]; unreadable: string[] };
export type SyncPlan = { merged: AppData; upserts: Application[]; deletes: string[]; pushProfile: boolean };

const clean = (a: Application): Application => applicationSchema.parse(a);
/** The schema fixes the key order, so equal jobs give equal text. */
const text = (v: unknown) => JSON.stringify(v);
const isEmpty = (v: unknown) => v === null || v === '' || v === 0;

/** Field by field. This device wins only where both sides changed the same field. */
function mergeJob(local: Application, remote: Application, base?: Application): Application {
  const out: Record<string, unknown> = { ...remote };
  for (const k of Object.keys(local) as (keyof Application)[]) {
    const localChanged = base ? text(local[k]) !== text(base[k]) : !isEmpty(local[k]);
    if (localChanged) out[k] = local[k];
  }
  return clean({ ...out, id: remote.id } as Application);
}

function mergeProfile(local: Profile, remote: Profile | null, base?: Profile): Profile {
  if (!remote) return local;
  const had = new Set(base?.skills);
  const mine = new Set(local.skills);
  const theirs = new Set(remote.skills);
  const skills = [...new Set([...local.skills, ...remote.skills])].filter((k) => !had.has(k) || (mine.has(k) && theirs.has(k)));
  const localChanged = base ? local.name !== base.name : !!local.name;
  return { name: localChanged ? local.name : remote.name, skills };
}

/**
 * Compares this device, the account, and `base`: what both held after the last sync.
 * Without the base, a job missing on one side could mean "deleted here" or "added there".
 * On the first sync there is no base, so nothing is ever deleted.
 */
export function planSync(device: AppData, base: AppData | null, remote: Remote): SyncPlan {
  // Sample jobs are only for looking around. They never enter an account.
  const hadSample = !base && device.applications.some((a) => a.id.startsWith('sample_'));
  const local = device.applications.filter((a) => base || !a.id.startsWith('sample_')).map(clean);
  const localProfile = hadSample && device.profile.name === 'Sample User' ? { name: '', skills: [] } : device.profile;

  const baseById = new Map(base?.applications.map((a) => [a.id, clean(a)]));
  const remoteById = new Map(remote.applications.map((a) => [a.id, clean(a)]));
  const localIds = new Set(local.map((a) => a.id));
  const skip = new Set(remote.unreadable);
  const merged: Application[] = [];
  const deletes: string[] = [];

  for (const mine of local) {
    const theirs = remoteById.get(mine.id);
    const before = baseById.get(mine.id);
    if (skip.has(mine.id)) merged.push(mine);
    else if (theirs) merged.push(mergeJob(mine, theirs, before));
    else if (before) {
      // Deleted on another device. An edit made here since then brings it back.
      if (text(mine) !== text(before)) merged.push(mine);
    } else {
      const twin = findDuplicate(remote.applications.filter((r) => !localIds.has(r.id) && !baseById.has(r.id)), mine);
      merged.push(twin ? mergeJob(mine, clean(twin)) : mine);
    }
  }
  const done = new Set(merged.map((a) => a.id));
  for (const theirs of remoteById.values()) {
    if (done.has(theirs.id) || localIds.has(theirs.id)) continue;
    const before = baseById.get(theirs.id);
    if (before && text(before) === text(theirs)) deletes.push(theirs.id);
    else merged.push(theirs);
  }

  const profile = mergeProfile(localProfile, remote.profile, base?.profile);
  return {
    merged: { version: 1, profile, applications: merged },
    upserts: merged.filter((a) => !skip.has(a.id) && text(a) !== text(remoteById.get(a.id))),
    deletes,
    pushProfile: text(profile) !== text(remote.profile) && (!!remote.profile || !!profile.name || profile.skills.length > 0),
  };
}

export const sameData = (a: AppData, b: AppData) => text([a.profile, a.applications.map(clean)]) === text([b.profile, b.applications.map(clean)]);
