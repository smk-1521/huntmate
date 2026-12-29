import type { Application } from '../domain/types';
import type { AppData } from './backup';

function daysAgo(today: string, n: number): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Invented companies, dated relative to today so the demo always has something due. */
export const SAMPLE_DATA = (today: string): AppData => {
  const base = { location: 'Chennai', source: 'Naukri', followUpsSent: 0, notes: '', draft: null };
  const rows: (Pick<Application, 'company' | 'role' | 'stage' | 'appliedOn' | 'lastContactOn'> & Partial<Application>)[] = [
    { company: 'Banyan Labs', role: 'Full Stack Developer', stage: 'interview', appliedOn: daysAgo(today, 24), lastContactOn: daysAgo(today, 9), notes: 'Spoke with the CTO. They use Laravel and Flutter.' },
    { company: 'Kumil Software', role: 'Flutter Developer', stage: 'task', appliedOn: daysAgo(today, 20), lastContactOn: daysAgo(today, 12), notes: 'Sent the take-home task.' },
    { company: 'Marudham Health', role: 'Software Engineer', stage: 'applied', appliedOn: daysAgo(today, 11), lastContactOn: null, location: 'Bengaluru', source: 'Company site' },
    { company: 'Alai Logistics', role: 'React Native Developer', stage: 'applied', appliedOn: daysAgo(today, 3), lastContactOn: null, location: 'Coimbatore' },
    { company: 'Vaigai Pay', role: 'Backend Developer', stage: 'applied', appliedOn: daysAgo(today, 30), lastContactOn: daysAgo(today, 10), followUpsSent: 2, location: 'Hyderabad' },
    { company: 'Neithal Studio', role: 'Frontend Developer', stage: 'rejected', appliedOn: daysAgo(today, 28), lastContactOn: daysAgo(today, 15) },
    { company: 'Palai Energy', role: 'Solutions Engineer', stage: 'applied', appliedOn: null, lastContactOn: null, source: 'Referral' },
  ];
  return {
    version: 1,
    profile: { name: 'Sample User', skills: ['React', 'React Native', 'TypeScript', 'Laravel', 'PHP', 'MySQL', 'Flutter', 'REST APIs', 'Git'] },
    applications: rows.map((r, i) => ({ ...base, ...r, id: `sample_${i + 1}` })),
  };
};
