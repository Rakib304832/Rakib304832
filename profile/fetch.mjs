// fetch.mjs
// Public-only GitHub numbers. No token required: a token, if present, is used
// only to raise the REST rate limit. Nothing is ever invented without a label.
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const config = JSON.parse(fs.readFileSync(path.join(root, 'profile/config.json'), 'utf8'));
const username = config.username;
const token = process.env.GITHUB_TOKEN || '';

if (!token) console.log('No GITHUB_TOKEN: using public GitHub endpoints only.');

const headers = {
  Accept: 'application/vnd.github+json',
  'User-Agent': `profile-cards/${username}`,
  'X-GitHub-Api-Version': '2022-11-28',
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
};

async function get(url, asJson = true) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return asJson ? res.json() : res.text();
}

function streaks(days) {
  const active = new Set(days.filter((d) => d.level > 0).map((d) => d.date));
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  let current = 0;
  let cursor = active.has(today) ? today : active.has(yesterday) ? yesterday : null;
  while (cursor && active.has(cursor)) {
    current++;
    const d = new Date(cursor + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - 1);
    cursor = d.toISOString().slice(0, 10);
  }
  let longest = 0, run = 0, start = '', end = '', bestStart = '', bestEnd = '';
  for (const day of days) {
    if (active.has(day.date)) {
      if (run === 0) start = day.date;
      run++;
      end = day.date;
      if (run > longest) { longest = run; bestStart = start; bestEnd = end; }
    } else {
      run = 0;
    }
  }
  return { current, longest, longestStart: bestStart, longestEnd: bestEnd };
}

const sample = {
  source: 'sample',
  generatedAt: new Date().toISOString(),
  user: { login: username, name: 'Rakib Hassan', public_repos: 26, followers: 1 },
  stats: { contributions: 339, commits: 311, prs: 12, issues: 8, stars: 0, repos: 26, followers: 1 },
  languages: [
    { name: 'TypeScript', bytes: 480000 },
    { name: 'JavaScript', bytes: 260000 },
    { name: 'HTML', bytes: 120000 },
    { name: 'CSS', bytes: 90000 },
    { name: 'Python', bytes: 60000 },
  ],
  calendar: [],
  streak: { current: 1, longest: 14, longestStart: '', longestEnd: '' },
};

let out;
try {
  const user = await get(`https://api.github.com/users/${username}`);
  const repos = await get(`https://api.github.com/users/${username}/repos?per_page=100&sort=updated&type=owner`);
  const publicRepos = repos.filter((r) => !r.fork && !r.private);

  const [commits, prs, issues] = await Promise.all([
    get(`https://api.github.com/search/commits?q=author%3A${username}&per_page=1`),
    get(`https://api.github.com/search/issues?q=author%3A${username}%20type%3Apr&per_page=1`),
    get(`https://api.github.com/search/issues?q=author%3A${username}%20type%3Aissue&per_page=1`),
  ]);

  const html = await get(`https://github.com/users/${username}/contributions`, false);
  const dayMatches = [...html.matchAll(/<td[^>]*data-date="(\d{4}-\d{2}-\d{2})"[^>]*data-level="(\d+)"[^>]*ContributionCalendar-day/g)];
  // GitHub emits the HTML in row-major order (all Sundays, then Mondays...).
  // Sorting here makes streaks and the rendered graph chronological.
  const calendar = dayMatches
    .map((m) => ({ date: m[1], level: Number(m[2]) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const totalMatch = html.match(/([\d,]+)\s*contributions/);
  const contributions = totalMatch ? Number(totalMatch[1].replace(/,/g, '')) : null;

  const languageTotals = {};
  const biggest = [...publicRepos].sort((a, b) => b.size - a.size).slice(0, 8);
  const languageResults = await Promise.allSettled(
    biggest.map((r) => get(`https://api.github.com/repos/${r.full_name}/languages`))
  );
  for (const result of languageResults) {
    if (result.status !== 'fulfilled') continue;
    for (const [name, bytes] of Object.entries(result.value)) {
      languageTotals[name] = (languageTotals[name] || 0) + bytes;
    }
  }
  const languages = Object.entries(languageTotals)
    .map(([name, bytes]) => ({ name, bytes }))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 6);

  out = {
    source: 'public',
    generatedAt: new Date().toISOString(),
    user,
    stats: {
      contributions: contributions ?? calendar.filter((d) => d.level > 0).length,
      commits: commits.total_count,
      prs: prs.total_count,
      issues: issues.total_count,
      stars: publicRepos.reduce((sum, r) => sum + r.stargazers_count, 0),
      repos: user.public_repos,
      followers: user.followers,
    },
    languages,
    calendar,
    streak: streaks(calendar),
  };
  if (calendar.length === 0) out.source = 'sample';
} catch (error) {
  console.warn(`Public fetch failed (${error.message}). Falling back to labelled sample data.`);
  out = sample;
}

if (out.source === 'sample' && out.calendar.length === 0) {
  console.warn('Sample data in use: cards will be labelled "Sample data".');
}

fs.mkdirSync(path.join(root, 'profile/data'), { recursive: true });
fs.writeFileSync(path.join(root, 'profile/data/github.json'), JSON.stringify(out, null, 2));
console.log(`Wrote profile/data/github.json (${out.source}).`);
