import { describe, expect, it } from 'vitest';
import type { AppData } from '../src/data/backup';
import { SAMPLE_DATA } from '../src/data/sample';
import { planSync, sameData, type Remote } from '../src/domain/sync';
import { applicationSchema, type Application } from '../src/domain/types';

const job = (id: string, over: Partial<Application> = {}) => applicationSchema.parse({ id, company: `Co ${id}`, role: 'Dev', stage: 'applied', appliedOn: null, lastContactOn: null, ...over });
const list = (applications: Application[], name = 'Asha', skills = ['React']): AppData => ({ version: 1, profile: { name, skills }, applications });
const account = (applications: Application[], extra: Partial<Remote> = {}): Remote => ({ profile: { name: 'Asha', skills: ['React'] }, applications, unreadable: [], ...extra });
const ids = (a: Application[]) => a.map((x) => x.id).sort();

describe('first sync', () => {
  it('joins both lists and deletes nothing', () => {
    const p = planSync(list([job('a')]), null, account([job('b')]));
    expect(ids(p.merged.applications)).toEqual(['a', 'b']);
    expect(ids(p.upserts)).toEqual(['a']);
    expect(p.deletes).toEqual([]);
  });
  it('keeps one copy of the same job added on two devices, with the details of both', () => {
    const p = planSync(list([job('a', { company: 'Zeta', notes: 'mine' })]), null, account([job('b', { company: 'zeta', location: 'Chennai' })]));
    expect(p.merged.applications).toHaveLength(1);
    expect(p.merged.applications[0]).toMatchObject({ id: 'b', notes: 'mine', location: 'Chennai' });
  });
  it('never puts sample jobs or the sample name into an account', () => {
    const p = planSync({ ...SAMPLE_DATA('2026-12-30'), applications: [...SAMPLE_DATA('2026-12-30').applications, job('real')] }, null, account([], { profile: null }));
    expect(ids(p.merged.applications)).toEqual(['real']);
    expect(p.merged.profile).toEqual({ name: '', skills: [] });
    expect(p.pushProfile).toBe(false);
  });
  it('an empty device just loads the account', () => {
    const p = planSync(list([], '', []), null, account([job('a')]));
    expect(ids(p.merged.applications)).toEqual(['a']);
    expect([p.upserts.length, p.deletes.length, p.pushProfile]).toEqual([0, 0, false]);
    expect(p.merged.profile.name).toBe('Asha');
  });
});

describe('later syncs', () => {
  const base = list([job('a'), job('b')]);
  it('does nothing when nothing changed, whatever the order', () => {
    const p = planSync(base, base, account([job('b'), job('a')]));
    expect([p.upserts.length, p.deletes.length, p.pushProfile]).toEqual([0, 0, false]);
    expect(sameData(p.merged, base)).toBe(true);
  });
  it('a job deleted here is deleted in the account', () => {
    expect(planSync(list([job('a')]), base, account([job('a'), job('b')]))).toMatchObject({ deletes: ['b'], upserts: [] });
  });
  it('a job deleted on another device goes away here', () => {
    const p = planSync(base, base, account([job('a')]));
    expect(ids(p.merged.applications)).toEqual(['a']);
    expect(p.upserts).toEqual([]);
  });
  it('an edit beats a delete, on either side', () => {
    const edited = job('b', { notes: 'new' });
    expect(ids(planSync(list([job('a'), edited]), base, account([job('a')])).upserts)).toEqual(['b']);
    const p = planSync(list([job('a')]), base, account([job('a'), edited]));
    expect(p.deletes).toEqual([]);
    expect(p.merged.applications.find((x) => x.id === 'b')?.notes).toBe('new');
  });
  it('joins edits to different fields, and this device wins on the same field', () => {
    const p = planSync(list([job('a', { notes: 'here', stage: 'offer' }), job('b')]), base, account([job('a', { location: 'Pune', stage: 'interview' }), job('b')]));
    expect(p.merged.applications[0]).toMatchObject({ notes: 'here', location: 'Pune', stage: 'offer' });
    expect(ids(p.upserts)).toEqual(['a']);
  });
  it('can clear a field', () => {
    const b = list([job('a', { notes: 'old' })]);
    expect(planSync(list([job('a')]), b, account([job('a', { notes: 'old' })])).merged.applications[0].notes).toBe('');
  });
  it('leaves jobs from a newer app version alone', () => {
    const p = planSync(base, base, account([job('a')], { unreadable: ['b'] }));
    expect(ids(p.merged.applications)).toEqual(['a', 'b']);
    expect([p.upserts.length, p.deletes.length]).toEqual([0, 0]);
  });
  it('joins skills added on two devices and respects removals', () => {
    const b = list([], 'Asha', ['React', 'PHP']);
    const p = planSync(list([], 'Asha', ['React', 'AWS']), b, account([], { profile: { name: 'Asha K', skills: ['React', 'PHP', 'Java'] } }));
    expect(p.merged.profile).toEqual({ name: 'Asha K', skills: ['React', 'AWS', 'Java'] });
  });
  it('is safe to repeat after a push that never arrived', () => {
    const remote = account([job('a', { location: 'Pune' }), job('b')]);
    const first = planSync(list([job('a', { notes: 'x' })]), base, remote);
    const again = planSync(first.merged, base, remote);
    expect(again).toEqual(first);
  });
});

it('two devices making random changes always end with the same list', () => {
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  for (let round = 0; round < 200; round++) {
    let cloud: Remote = { profile: null, applications: [], unreadable: [] };
    const dev = [0, 1].map(() => ({ data: list([], '', []), base: null as AppData | null }));
    const sync = (d: (typeof dev)[number]) => {
      const p = planSync(d.data, d.base, cloud);
      const kept = cloud.applications.filter((a) => !p.deletes.includes(a.id) && !p.upserts.some((u) => u.id === a.id));
      cloud = { unreadable: [], applications: [...kept, ...p.upserts], profile: p.pushProfile ? p.merged.profile : cloud.profile };
      d.data = d.base = p.merged;
    };
    let n = 0;
    for (let step = 0; step < 12; step++) {
      const d = dev[rnd(2)];
      const apps = d.data.applications;
      const pick = apps[rnd(Math.max(1, apps.length))];
      const act = rnd(4);
      if (act === 0 || !pick) d.data = { ...d.data, applications: [...apps, job(`j${n++}`)] };
      else if (act === 1) d.data = { ...d.data, applications: apps.filter((a) => a !== pick) };
      else if (act === 2) d.data = { ...d.data, applications: apps.map((a) => (a === pick ? { ...a, notes: `n${step}` } : a)) };
      else sync(d);
    }
    [0, 1, 0, 1].forEach((i) => sync(dev[i]));
    expect(ids(dev[0].data.applications)).toEqual(ids(cloud.applications));
    const sort = (a: Application[]) => [...a].sort((x, y) => x.id.localeCompare(y.id));
    expect(sort(dev[0].data.applications)).toEqual(sort(dev[1].data.applications));
  }
});
