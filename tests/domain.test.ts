import { describe, expect, it } from 'vitest';
import { mergeApplications, parseBackup } from '../src/data/backup';
import { SAMPLE_DATA } from '../src/data/sample';
import { daysBetween, todayLocal } from '../src/domain/dates';
import { dueFollowUps, followUpStatus } from '../src/domain/followups';
import { addApplication, changeStage, editApplication, logFollowUp, patchApplication } from '../src/domain/operations';
import { extractSkills, matchJob } from '../src/domain/skills';
import { isoDateSchema } from '../src/domain/types';
import { TODAY, app } from './helpers';

describe('dates', () => {
  it('counts across month, year and leap day', () => {
    expect(daysBetween('2026-12-20', '2027-01-03')).toBe(14);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
  });
  it('uses the local day, not the UTC day', () => {
    expect(todayLocal(new Date(2026, 11, 27, 0, 16))).toBe('2026-12-27');
  });
  it('rejects dates that do not exist', () => {
    expect(isoDateSchema.safeParse('2026-02-31').success).toBe(false);
    expect(isoDateSchema.safeParse('27-12-2026').success).toBe(false);
    expect(isoDateSchema.safeParse('2028-02-29').success).toBe(true);
  });
});

describe('followUpStatus', () => {
  it('is due exactly on day 7 for applied, not on day 6', () => {
    expect(followUpStatus(app({ appliedOn: '2026-12-20' }), TODAY)).toEqual({ kind: 'due', silentDays: 7, overdueBy: 0 });
    expect(followUpStatus(app({ appliedOn: '2026-12-21' }), TODAY)).toEqual({ kind: 'waiting', silentDays: 6, dueIn: 1 });
  });
  it('waits only 3 days after an interview and 5 after a task', () => {
    expect(followUpStatus(app({ stage: 'interview', lastContactOn: '2026-12-24' }), TODAY).kind).toBe('due');
    expect(followUpStatus(app({ stage: 'task', lastContactOn: '2026-12-23' }), TODAY).kind).toBe('waiting');
  });
  it('counts from the last contact, not the applied date', () => {
    expect(followUpStatus(app({ appliedOn: '2026-11-01', lastContactOn: '2026-12-26' }), TODAY).kind).toBe('waiting');
  });
  it('stops after two follow-ups', () => {
    expect(followUpStatus(app({ followUpsSent: 2 }), TODAY).kind).toBe('exhausted');
  });
  it('says so when there is no date, and ignores closed jobs', () => {
    expect(followUpStatus(app({ appliedOn: null }), TODAY).kind).toBe('no_date');
    expect(followUpStatus(app({ stage: 'rejected' }), TODAY).kind).toBe('inactive');
  });
  it('puts later stages first, then the longest silence', () => {
    const list = [
      app({ id: 'old', company: 'A', appliedOn: '2026-11-01' }),
      app({ id: 'new', company: 'B', appliedOn: '2026-12-18' }),
      app({ id: 'int', company: 'C', stage: 'interview', lastContactOn: '2026-12-23' }),
    ];
    expect(dueFollowUps(list, TODAY).map((d) => d.app.id)).toEqual(['int', 'old', 'new']);
  });
});

describe('operations', () => {
  it('refuses the same company and role twice, whatever the case', () => {
    expect(() => addApplication([app()], { company: ' ACME ', role: 'dev' })).toThrow(/already/);
    expect(addApplication([app()], { company: 'Acme', role: 'Tester' })).toHaveLength(2);
  });
  it('resets the follow-up count on a new stage only', () => {
    const list = [app({ followUpsSent: 2 })];
    expect(changeStage(list, 'a1', 'interview', TODAY)[0]).toMatchObject({ followUpsSent: 0, lastContactOn: TODAY });
    expect(changeStage(list, 'a1', 'applied', TODAY)).toBe(list);
  });
  it('logs a follow-up and clears the used draft', () => {
    const list = [app({ draft: { subject: 's', body: 'b', createdOn: TODAY } })];
    expect(logFollowUp(list, 'a1', TODAY)[0]).toMatchObject({ followUpsSent: 1, lastContactOn: TODAY, draft: null });
  });
  it('keeps typed dates when a saved job becomes applied', () => {
    const saved = [app({ stage: 'saved', appliedOn: null })];
    const values = { company: 'Acme', role: 'Dev', stage: 'applied' as const, lastContactOn: null };
    expect(editApplication(saved, 'a1', { ...values, appliedOn: null }, TODAY)[0]).toMatchObject({ appliedOn: null, lastContactOn: null });
    const dated = editApplication(saved, 'a1', { ...values, appliedOn: '2026-12-01' }, TODAY)[0];
    expect(followUpStatus(dated, TODAY)).toMatchObject({ kind: 'due', silentDays: 26 });
  });
  it('does not change the original list', () => {
    const list = [app()];
    patchApplication(list, 'a1', { notes: 'x' });
    expect(list[0].notes).toBe('');
  });
});

describe('skills', () => {
  it('does not mistake one skill for another', () => {
    expect(extractSkills('JavaScript only')).toEqual(['JavaScript']);
    expect(extractSkills('React Native developer')).toEqual(['React Native']);
    expect(extractSkills('We use React.')).toEqual(['React']);
    expect(extractSkills('Build with Next.js, Node.js and Vue.js.')).toEqual(['Next.js', 'Node.js', 'Vue']);
    expect(extractSkills('PostgreSQL')).toEqual(['PostgreSQL']);
    expect(extractSkills('C# and .NET, not C++')).toEqual(['C#', 'C++', '.NET']);
  });
  it('does not read everyday words as skills', () => {
    expect(extractSkills('Get some rest. We express thanks and go the extra mile.')).toEqual([]);
    expect(extractSkills('We are a leading provider of swift health care')).toEqual([]);
    expect(extractSkills('REST and rest api, Express, php')).toEqual(['Express', 'PHP', 'REST APIs']);
  });
  it('matches by any spelling and includes skills the catalogue does not know', () => {
    const r = matchJob('Need ReactJS, Laravel, Docker and Odoo', ['React', 'laravel', 'Odoo']);
    expect(r.matched).toEqual(['React', 'Laravel', 'Odoo']);
    expect(r.missing).toEqual(['Docker']);
    expect(r.percent).toBe(75);
  });
  it('gives no score when the text names no skills', () => {
    expect(matchJob('Hello there', ['React']).percent).toBeNull();
  });
});

describe('backup', () => {
  it('survives a round trip', () => {
    const data = SAMPLE_DATA(TODAY);
    expect(parseBackup(JSON.stringify(data))).toEqual(data);
  });
  it('explains what is wrong', () => {
    expect(() => parseBackup('{oops')).toThrow(/valid JSON/);
    const bad = { version: 1, profile: { name: '', skills: [] }, applications: [{ ...app(), stage: 'ghosted' }] };
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/applications\.0\.stage/);
  });
  it('adds nothing the second time, and keeps ids unique', () => {
    const first = mergeApplications([app()], [app({ company: 'New' })]);
    expect(first).toMatchObject({ added: 1, skipped: 0 });
    expect(new Set(first.applications.map((a) => a.id)).size).toBe(2);
    expect(mergeApplications(first.applications, [app({ company: 'New' })])).toMatchObject({ added: 0, skipped: 1 });
  });
});
