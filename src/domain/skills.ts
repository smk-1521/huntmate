/** Skill name -> the ways job posts write it. The first spelling is the one we display. */
const CATALOGUE: string[][] = [
  ['React Native', 'react-native', 'reactnative'], ['React', 'react.js', 'reactjs'], ['Next.js', 'nextjs'],
  ['Node.js', 'nodejs', 'node'], ['Express', 'express.js', 'expressjs'], ['TypeScript'], ['JavaScript', 'es6'],
  ['Angular', 'angularjs', 'angular.js'], ['Vue', 'vue.js', 'vuejs'], ['PHP'], ['Laravel'], ['Filament'], ['Flutter'], ['Dart'],
  ['Kotlin'], ['Swift'], ['Java'], ['Spring Boot', 'springboot'], ['Python'], ['Django'], ['FastAPI'],
  ['C#'], ['C++'], ['.NET', 'dotnet', 'asp.net'], ['Golang'],
  ['MySQL'], ['PostgreSQL', 'postgres'], ['MongoDB', 'mongo'], ['SQL Server', 'mssql'], ['SQL'], ['Redis'], ['Firebase'],
  ['AWS', 'amazon web services'], ['Azure'], ['GCP', 'google cloud'], ['Docker'], ['Kubernetes', 'k8s'],
  ['CI/CD', 'ci cd', 'cicd'], ['Git', 'github', 'gitlab'], ['REST APIs', 'rest api', 'restful', 'REST'], ['GraphQL'], ['WebSockets', 'websocket'],
  ['Redux', 'redux toolkit'], ['GetX'], ['Riverpod'], ['Provider'], ['Tailwind CSS', 'tailwind'], ['HTML', 'html5'], ['CSS', 'css3'],
  ['Unit testing', 'unit tests', 'jest', 'phpunit'], ['Agile', 'scrum'], ['Jira'], ['System design'],
  ['Data structures', 'dsa', 'algorithms'], ['LLMs', 'llm', 'large language models', 'generative ai', 'genai'],
  ['AI agents', 'ai agent', 'tool calling', 'function calling'], ['RAG', 'retrieval augmented generation'], ['MCP', 'model context protocol'],
  ['WordPress'], ['Selenium'], ['Linux'], ['Kafka'], ['Microservices', 'microservice'],
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "php" -> "[pP][hH][pP]": ignores case for one name while its neighbours stay strict. */
const anyCase = (s: string) => escape(s).replace(/[a-z]/gi, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`);
const norm = (s: string) => s.trim().toLowerCase();

/** Also everyday English words ("get some rest"), so these only count when written exactly like this. */
const EXACT_CASE = new Set(['Express', 'Provider', 'Swift', 'REST']);

const PATTERNS = CATALOGUE.map((names) => ({
  skill: names[0],
  names,
  // \b fails on "C#" and ".NET", so check the neighbours ourselves. A trailing "." may just end a sentence.
  pattern: new RegExp(
    `(?<![A-Za-z0-9+#])(?:${[...names].sort((a, b) => b.length - a.length).map((n) => (EXACT_CASE.has(n) ? escape(n) : anyCase(n))).join('|')})(?![A-Za-z0-9+#]|\\.(?:js|net)\\b)`,
    'g',
  ),
}));

export function canonicalSkill(name: string): string {
  const n = norm(name);
  return CATALOGUE.find((names) => names.some((x) => norm(x) === n))?.[0] ?? name.trim();
}

/** Longest names are removed first, so "React Native" does not also count as "React". */
export function extractSkills(text: string): string[] {
  let rest = text;
  const found = new Set<string>();
  const ordered = [...PATTERNS].sort((a, b) => b.names[0].length - a.names[0].length);
  for (const { skill, pattern } of ordered) {
    const next = rest.replace(pattern, ' | ');
    if (next !== rest) found.add(skill);
    rest = next;
  }
  return PATTERNS.map((p) => p.skill).filter((s) => found.has(s));
}

export type SkillMatch = { required: string[]; matched: string[]; missing: string[]; percent: number | null };

export function matchJob(jobText: string, mySkills: string[]): SkillMatch {
  const mine = new Set(mySkills.map((s) => norm(canonicalSkill(s))));
  // Also look for the user's own skills, in case the catalogue does not know them.
  const extra = mySkills.filter((s) => {
    const c = canonicalSkill(s);
    if (PATTERNS.some((p) => p.skill === c)) return false;
    return new RegExp(`(?<![a-z0-9])${escape(s.trim())}(?![a-z0-9])`, 'i').test(jobText);
  });
  const required = [...extractSkills(jobText), ...extra];
  const matched = required.filter((s) => mine.has(norm(s)));
  const missing = required.filter((s) => !mine.has(norm(s)));
  return { required, matched, missing, percent: required.length ? Math.round((matched.length / required.length) * 100) : null };
}
