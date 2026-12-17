// validate.mjs — checks the generated cards and README before publishing.
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const dir = path.join(root, 'profile/cards');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.svg'));
const problems = [];

for (const file of files) {
  const svg = fs.readFileSync(path.join(dir, file), 'utf8');
  if (/<script\b|onclick=|onload=/i.test(svg)) problems.push(`${file}: script/handler`);
  if (/https?:\/\/(?!www\.w3\.org)/.test(svg)) problems.push(`${file}: external reference`);
  if (!svg.includes('@font-face')) problems.push(`${file}: missing font`);
  if (!svg.includes('prefers-reduced-motion')) problems.push(`${file}: missing reduced motion`);
  if (!svg.includes('@keyframes')) problems.push(`${file}: missing animation`);
}

const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const refs = [...readme.matchAll(/(?:src|srcset)="([^"]+)"/g)]
  .map((m) => m[1])
  .filter((ref) => !/^https?:\/\/|^data:/.test(ref));
const missing = [...new Set(refs)].filter((ref) => !fs.existsSync(path.resolve(root, ref)));
const brokenLinks = [...readme.matchAll(/<a href="([^"]+)">/g)]
  .map((m) => m[1])
  .filter((href) => !/^https?:\/\/|^mailto:/.test(href));

console.log(JSON.stringify({
  cards: files.length,
  readmeImages: new Set(refs).size,
  problems,
  missing,
  brokenLinks,
}, null, 2));

if (problems.length || missing.length || brokenLinks.length) process.exit(1);
