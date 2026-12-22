import { readFile, writeFile, mkdir } from 'node:fs/promises';
const dir = new URL('./', import.meta.url);
const cfg = JSON.parse(await readFile(new URL('config.json', dir)));
const token = process.env.GITHUB_TOKEN;
if (!token) { console.log('No GITHUB_TOKEN set: skipping fetch. Cards will use existing or sample data.'); process.exit(0); }

const query = `query($login:String!,$after:String){ user(login:$login){
  followers{totalCount} pullRequests{totalCount} issues{totalCount}
  contributionsCollection{ totalCommitContributions contributionCalendar{ totalContributions
    weeks{ contributionDays{ date contributionCount contributionLevel } } } }
  repositories(first:100,after:$after,ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC){
    totalCount pageInfo{hasNextPage endCursor}
    nodes{ name description stargazerCount primaryLanguage{name color}
      languages(first:20,orderBy:{field:SIZE,direction:DESC}){ edges{ size node{name color} } } } } } }`;

let after = null, user, repos = [];
do {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'user-agent': 'profile-cards' },
    body: JSON.stringify({ query, variables: { login: cfg.username, after } })
  });
  const json = await res.json();
  if (!res.ok || json.errors || !json.data?.user) throw new Error(`GitHub API: ${JSON.stringify(json.errors ?? json)}`);
  user = json.data.user;
  repos.push(...user.repositories.nodes);
  after = user.repositories.pageInfo.hasNextPage ? user.repositories.pageInfo.endCursor : null;
} while (after);

const langs = {};
for (const r of repos) for (const { size, node } of r.languages.edges)
  (langs[node.name] ??= { name: node.name, color: node.color, size: 0 }).size += size;
const c = user.contributionsCollection;
const data = {
  commits: c.totalCommitContributions,
  prs: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  stars: repos.reduce((s, r) => s + r.stargazerCount, 0),
  repos: user.repositories.totalCount,
  followers: user.followers.totalCount,
  total: c.contributionCalendar.totalContributions,
  days: c.contributionCalendar.weeks.flatMap(w => w.contributionDays).map(d => ({
    date: d.date, count: d.contributionCount,
    level: ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'].indexOf(d.contributionLevel)
  })),
  languages: Object.values(langs).sort((a, b) => b.size - a.size),
  projects: Object.fromEntries(repos.map(r => [r.name, { description: r.description, language: r.primaryLanguage }]))
};
await mkdir(new URL('data/', dir), { recursive: true });
await writeFile(new URL('data/github.json', dir), JSON.stringify(data, null, 2));
console.log(`Saved data for ${cfg.username}.`);
