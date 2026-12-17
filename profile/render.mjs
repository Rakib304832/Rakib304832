// render.mjs
// Draws every card twice (light + dark) as self-contained animated SVG files,
// then writes README.md and a local preview page.
import fs from 'node:fs';
import path from 'node:path';
import * as icons from 'simple-icons';
import subsetFont from 'subset-font';

const root = process.cwd();
const config = JSON.parse(fs.readFileSync(path.join(root, 'profile/config.json'), 'utf8'));
const data = JSON.parse(fs.readFileSync(path.join(root, 'profile/data/github.json'), 'utf8'));
const shades = JSON.parse(fs.readFileSync(path.join(root, 'profile/avatar-shades.json'), 'utf8'));
const cardsDir = path.join(root, 'profile/cards');
fs.mkdirSync(cardsDir, { recursive: true });

const fontBuffer = fs.readFileSync(path.join(root, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2'));
const faceCache = new Map();
async function fontFace(content) {
  const chars = [...new Set(content.replace(/[&<>]/g, ' ') + ' abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:/-#()%→')].join('');
  if (faceCache.has(chars)) return faceCache.get(chars);
  const subset = await subsetFont(fontBuffer, chars, { targetFormat: 'woff2' });
  const css = `@font-face{font-family:JetBrainsMono;src:url(data:font/woff2;base64,${subset.toString('base64')}) format('woff2');}`;
  faceCache.set(chars, css);
  return css;
}

const P = {
  light: { card: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', sec: '#7A5E5A', sq: ['#F1E2DD', '#F9D8D2', '#F7C6BF', '#F08A80', '#E1141A', '#C21015', '#9A0B10'] },
  dark: { card: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', sec: '#A98F8B', sq: ['#24100F', '#3A0B0E', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E', '#FFD1D0'] },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hexHash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(16).padStart(8, '0').slice(0, 7); };

const CSS = `
@keyframes cell{0%,1%{opacity:0;transform:scale(.55)}3%,84%{opacity:1;transform:scale(1)}92%,100%{opacity:0}}
@keyframes fade{0%,2%{opacity:0}5%,84%{opacity:1}92%,100%{opacity:0}}
@keyframes sweep{0%,8%{transform:translateX(-420px);opacity:0}12%,80%{opacity:.5}88%,100%{transform:translateX(1200px);opacity:0}}
@keyframes draw{0%,3%{stroke-dashoffset:600}10%,84%{stroke-dashoffset:0}92%,100%{stroke-dashoffset:600}}
@keyframes drop{0%,1%{opacity:0;transform:translateY(-24px)}4%,84%{opacity:1;transform:translateY(0)}92%,100%{opacity:0}}
@keyframes flip{0%,1%{opacity:0;transform:scaleX(.05)}4%,84%{opacity:1;transform:scaleX(1)}92%,100%{opacity:0}}
@keyframes fillbar{0%,2%{opacity:0}4%,84%{opacity:1}92%,100%{opacity:0}}
.cell,.fade,.drop,.flip,.fillbar{transform-box:fill-box;transform-origin:center}
.cell{animation:cell 12s linear infinite both}
.fade{animation:fade 12s linear infinite both}
.drop{animation:drop 12s linear infinite both}
.flip{animation:flip 12s linear infinite both}
.fillbar{animation:fillbar 12s linear infinite both}
.sweep{animation:sweep 12s linear infinite both}
.draw{animation:draw 12s linear infinite both}
@media (prefers-reduced-motion: reduce){*{animation:none!important;opacity:1!important;transform:none!important;stroke-dashoffset:0!important}}
`;

async function svg(name, w, h, theme, inner, label) {
  const p = P[theme];
  const text = await fontFace(inner);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<style>${text}${CSS}</style>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="14" fill="${p.card}" stroke="${p.border}" stroke-width="2"/>
${inner}
</svg>`;
}

function t(x, y, s, o = {}) {
  const p = P[o.theme];
  return `<text x="${x}" y="${y}" font-family="JetBrainsMono, monospace" font-size="${o.size || 18}" fill="${o.fill || p.text}" text-anchor="${o.anchor || 'start'}" class="${o.cls || 'fade'}" style="animation-delay:${o.delay ?? 250}ms" ${o.weight ? `font-weight="${o.weight}"` : ''}>${esc(s)}</text>`;
}
function sampleTag(theme, w) {
  return data.source === 'sample' ? t(w - 18, 34, 'Sample data', { theme, anchor: 'end', size: 15, fill: P[theme].sec, delay: 400 }) : '';
}
function wrap(s, max) {
  const out = []; let line = '';
  for (const word of String(s).split(/\s+/)) {
    if ((line + ' ' + word).trim().length > max) { out.push(line.trim()); line = word; }
    else line = (line + ' ' + word).trim();
  }
  if (line) out.push(line);
  return out.slice(0, 3);
}

const GLYPHS = {
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
};

function iconSvg(key, keyName, x, y, size, theme) {
  const icon = keyName ? icons[keyName] : null;
  if (icon && icon.path) {
    const scale = size / 24;
    return `<path d="${icon.path}" transform="translate(${x} ${y}) scale(${scale})" fill="${P[theme].text}" class="fade" style="animation-delay:400ms"/>`;
  }
  return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="6" fill="none" stroke="${P[theme].sec}" stroke-width="2" class="fade" style="animation-delay:400ms"/>`;
}
const STACK_ICONS = {
  React: 'siReact', 'Next.js': 'siNextdotjs', TypeScript: 'siTypescript', JavaScript: 'siJavascript',
  'Node.js': 'siNodedotjs', Express: 'siExpress', MongoDB: 'siMongodb', Tailwind: 'siTailwindcss',
  HTML5: 'siHtml5', CSS3: 'siCss3', Git: 'siGit', GitHub: 'siGithub',
  Vercel: 'siVercel', Netlify: 'siNetlify', Figma: 'siFigma', Docker: 'siDocker',
};

// ---- card builders -------------------------------------------------------
function header(theme) {
  const p = P[theme];
  let out = t(48, 34, 'profile.md --init', { theme, size: 16, fill: p.sec });
  // 40x40 face
  out += `<g transform="translate(48 62)">`;
  shades.forEach((row, y) => row.forEach((v, x) => {
    const d = 120 + (x + y * 0.35) * 14;
    out += `<rect x="${x * 9}" y="${y * 9}" width="8" height="8" rx="2" fill="${p.sq[v]}" class="cell" style="animation-delay:${d.toFixed(0)}ms"/>`;
  }));
  out += `</g>`;
  // Random contribution graph behind the name
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  out += `<g transform="translate(430 66)">`;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 26; x++) {
    const v = Math.floor(rnd() * 3);
    out += `<rect x="${x * 14}" y="${y * 14}" width="11" height="11" rx="2" fill="${p.sq[v]}" class="cell" style="animation-delay:${(100 + x * 12).toFixed(0)}ms"/>`;
  }
  // Pixel name
  let col = 1;
  for (const ch of config.name) {
    const g = GLYPHS[ch] || GLYPHS.A;
    g.forEach((row, y) => [...row].forEach((bit, x) => {
      if (bit !== '1') return;
      const d = 500 + (col * 5 + x) * 26 + y * 4;
      out += `<rect x="${(col * 6 + x) * 14}" y="${(y + 0.5) * 14}" width="11" height="11" rx="2" fill="${p.sq[6]}" class="cell" style="animation-delay:${d.toFixed(0)}ms"/>`;
    }));
    col += 6;
  }
  out += `<rect x="0" y="0" width="24" height="112" fill="url(#sweep)" class="sweep"/>`;
  out += `<defs><linearGradient id="sweep" x1="0" x2="1"><stop offset="0" stop-color="${p.text}" stop-opacity="0"/><stop offset="0.5" stop-color="${p.text}" stop-opacity="0.55"/><stop offset="1" stop-color="${p.text}" stop-opacity="0"/></linearGradient></defs>`;
  out += `</g>`;
  out += t(430, 250, config.role, { theme, size: 20, fill: p.text, delay: 1400 });
  out += t(430, 286, config.location, { theme, size: 17, fill: p.sec, delay: 1550 });
  out += t(430, 330, `@${config.username}  ·  open to work`, { theme, size: 16, fill: p.sec, delay: 1650 });
  return out;
}

function about(theme) {
  const p = P[theme];
  let out = t(48, 54, 'git log --graph --oneline --decorate', { theme, size: 20, fill: p.text });
  out += `<line x1="74" y1="96" x2="74" y2="330" stroke="${p.sq[4]}" stroke-width="3" class="draw" style="animation-delay:300ms"/>`;
  config.about.forEach((c, i) => {
    const y = 112 + i * 58;
    const d = 350 + i * 260;
    out += `<circle cx="74" cy="${y - 6}" r="6" fill="${p.sq[i === 0 ? 4 : 2]}" class="cell" style="animation-delay:${d}ms"/>`;
    out += t(100, y, hexHash(c.message), { theme, size: 17, fill: p.sq[4], delay: d + 100 });
    out += t(180, y, c.message, { theme, size: 19, fill: p.text, delay: d + 180 });
    out += t(1120, y, c.when, { theme, size: 16, fill: p.sec, anchor: 'end', delay: d + 260 });
    if (i === 0) out += t(1270, y, '(HEAD -> main)', { theme, size: 16, fill: p.sq[5], anchor: 'end', delay: d + 340 });
  });
  return out;
}

function stack(theme) {
  const p = P[theme];
  let out = t(48, 50, `stack  ·  ${config.stack.length} modules`, { theme, size: 20, fill: p.text });
  config.stack.forEach((name, i) => {
    const col = i % 8, row = Math.floor(i / 8);
    const x = 58 + col * 147, y = 78 + row * 147;
    const d = 300 + i * 110;
    out += `<g class="flip" style="animation-delay:${d.toFixed(0)}ms"><rect x="${x}" y="${y}" width="135" height="135" rx="10" fill="${p.sq[0]}" stroke="${p.border}"/>`;
    out += iconSvg('icon', STACK_ICONS[name], x + 45, y + 22, 45, theme);
    out += t(x + 67, y + 108, name, { theme, size: 16, fill: p.text, anchor: 'middle', cls: 'fade', delay: d + 200 });
    out += `</g>`;
  });
  return out;
}

function stats(theme) {
  const p = P[theme];
  const items = [
    ['commits', data.stats.commits, 'siGit'], ['PRs', data.stats.prs, 'siGithub'],
    ['issues', data.stats.issues, 'siGithub'], ['stars', data.stats.stars, 'siGithub'],
    ['repos', data.stats.repos, 'siGithub'],
  ];
  let out = t(32, 48, 'stats', { theme, size: 22, fill: p.text }) + sampleTag(theme, 630);
  items.forEach(([label, value], i) => {
    const x = 36 + i * 118;
    const blocks = Math.max(2, Math.min(15, Math.round(Math.log10(value + 1) / 3 * 14) + 2));
    const d = 300 + i * 180;
    for (let b = 0; b < blocks; b++) {
      const y = 330 - b * 18;
      out += `<rect x="${x}" y="${y}" width="78" height="14" rx="3" fill="${p.sq[b % 2 === 0 ? 4 : 5]}" class="drop" style="animation-delay:${(d + b * 45).toFixed(0)}ms"/>`;
    }
    out += t(x + 39, 330 - blocks * 18 - 12, String(value), { theme, size: 19, fill: p.text, anchor: 'middle', delay: d + 500 });
    out += t(x + 39, 365, label, { theme, size: 16, fill: p.sec, anchor: 'middle', delay: d + 600 });
  });
  return out;
}

function languages(theme) {
  const p = P[theme];
  const total = data.languages.reduce((s, l) => s + l.bytes, 0) || 1;
  const cells = [];
  data.languages.forEach((l, idx) => {
    const n = Math.max(1, Math.round((l.bytes / total) * 100));
    for (let i = 0; i < n && cells.length < 100; i++) cells.push(idx);
  });
  while (cells.length < 100) cells.push(-1);
  let out = t(32, 48, 'languages  ·  100 squares', { theme, size: 20, fill: p.text }) + sampleTag(theme, 630);
  out += `<g transform="translate(36 76)">`;
  cells.forEach((idx, i) => {
    const x = (i % 10) * 24, y = Math.floor(i / 10) * 24;
    out += `<rect x="${x}" y="${y}" width="20" height="20" rx="3" fill="${idx < 0 ? p.sq[0] : p.sq[Math.min(6, 2 + idx)]}" class="cell" style="animation-delay:${(250 + i * 12).toFixed(0)}ms"/>`;
  });
  out += `</g>`;
  data.languages.slice(0, 6).forEach((l, i) => {
    const y = 110 + i * 42;
    const pct = Math.round((l.bytes / total) * 100);
    out += `<rect x="310" y="${y - 14}" width="16" height="16" rx="3" fill="${p.sq[Math.min(6, 2 + i)]}" class="cell" style="animation-delay:${(500 + i * 90).toFixed(0)}ms"/>`;
    out += t(338, y, l.name, { theme, size: 16, fill: p.text, delay: 550 + i * 90 });
    out += t(600, y, `${pct}%`, { theme, size: 16, fill: p.sec, anchor: 'end', delay: 600 + i * 90 });
  });
  return out;
}

function streak(theme) {
  const p = P[theme];
  let out = t(48, 50, 'a year of showing up', { theme, size: 21, fill: p.text }) + sampleTag(theme, 1280);
  const days = data.calendar;
  const longest = new Set();
  if (data.streak.longestStart && data.streak.longestEnd) {
    const s = new Date(data.streak.longestStart + 'T00:00:00Z'), e = new Date(data.streak.longestEnd + 'T00:00:00Z');
    while (s <= e) { longest.add(s.toISOString().slice(0, 10)); s.setUTCDate(s.getUTCDate() + 1); }
  }
  const first = days.length ? new Date(days[0].date + 'T00:00:00Z') : new Date();
  const cols = days.length ? Math.ceil((new Date(days[days.length - 1].date + 'T00:00:00Z') - first) / 604800000) + 1 : 53;
  out += `<g transform="translate(48 86)">`;
  days.forEach((day, i) => {
    const d = new Date(day.date + 'T00:00:00Z');
    const col = Math.floor((d - first) / 604800000);
    const row = d.getUTCDay();
    const hot = longest.has(day.date);
    const fill = hot ? p.sq[5] : p.sq[Math.min(4, day.level)];
    out += `<rect x="${col * 14}" y="${row * 14}" width="11" height="11" rx="2" fill="${fill}" class="cell" style="animation-delay:${(200 + (hot ? col * 22 : col * 6 + row * 4)).toFixed(0)}ms"/>`;
  });
  out += `</g>`;
  const x = 48 + cols * 14 + 50;
  const vals = [
    ['total contributions', data.stats.contributions],
    ['current streak', `${data.streak.current} days`],
    ['longest streak', `${data.streak.longest} days`],
  ];
  vals.forEach(([label, value], i) => {
    const y = 120 + i * 92;
    out += t(x, y, label, { theme, size: 16, fill: p.sec, delay: 500 + i * 150 });
    out += t(x, y + 42, String(value), { theme, size: 34, fill: p.sq[5], delay: 600 + i * 150 });
  });
  if (data.streak.longestStart) out += t(x, 400, `${data.streak.longestStart} → ${data.streak.longestEnd}`, { theme, size: 15, fill: p.sec, delay: 1100 });
  return out;
}

function projectsHeading(theme) {
  const p = P[theme];
  return t(48, 70, 'projects  ·  04 repositories', { theme, size: 24, fill: p.text }) +
    t(1230, 70, 'git clone → build → ship', { theme, size: 16, fill: p.sec, anchor: 'end', delay: 500 });
}

function projectCard(theme, project, i) {
  const p = P[theme];
  let out = t(32, 54, `0${i + 1} / ${project.repo}`, { theme, size: 17, fill: p.sec, delay: 250 + i * 100 });
  out += t(32, 104, project.name, { theme, size: 30, fill: p.text, delay: 350 + i * 100 });
  wrap(project.description, 44).forEach((line, j) => {
    out += t(32, 145 + j * 26, line, { theme, size: 17, fill: p.sec, delay: 450 + i * 100 + j * 60 });
  });
  out += `<circle cx="42" cy="222" r="7" fill="${p.sq[5]}" class="cell" style="animation-delay:${600 + i * 100}ms"/>`;
  out += t(60, 228, project.language, { theme, size: 16, fill: p.text, delay: 650 + i * 100 });
  let tx = 220;
  project.tags.forEach((tag, j) => {
    const width = tag.length * 11 + 22;
    out += `<rect x="${tx}" y="208" width="${width}" height="30" rx="6" fill="${p.sq[0]}" stroke="${p.border}" class="fade" style="animation-delay:${(700 + i * 100 + j * 80).toFixed(0)}ms"/>`;
    out += t(tx + width / 2, 228, tag, { theme, size: 14, fill: p.sec, anchor: 'middle', delay: 750 + i * 100 + j * 80 });
    tx += width + 10;
  });
  return out;
}

function linkButton(theme, key, label, iconKey, url) {
  const p = P[theme];
  const isMail = key === 'email';
  return iconSvg('icon', iconKey, 24, 34, 32, theme) +
    t(70, 57, label, { theme, size: 19, fill: p.text, delay: 400 }) +
    t(268, 57, isMail ? '@' : '↗', { theme, size: 18, fill: p.sec, anchor: 'end', delay: 500 });
}

function footer(theme) {
  const p = P[theme];
  let out = t(48, 58, '$ git push origin main', { theme, size: 22, fill: p.text });
  for (let i = 0; i < 40; i++) {
    out += `<rect x="${48 + i * 29}" y="84" width="25" height="24" rx="4" fill="${p.sq[4]}" class="fillbar" style="animation-delay:${(250 + i * 30).toFixed(0)}ms"/>`;
  }
  out += t(48, 144, 'Everything up-to-date.', { theme, size: 20, fill: p.sq[5], delay: 1550 });
  out += t(1230, 144, 'main → origin/main', { theme, size: 15, fill: p.sec, anchor: 'end', delay: 1600 });
  return out;
}

const cards = [
  ['header', 1280, 420, header],
  ['about', 1280, 380, about],
  ['stack', 1280, 430, stack],
  ['stats', 630, 420, stats],
  ['languages', 630, 420, languages],
  ['streak', 1280, 440, streak],
  ['projects-heading', 1280, 110, projectsHeading],
  ...config.projects.map((pr, i) => [`project-${i + 1}`, 630, 260, (th) => projectCard(th, pr, i)]),
  ['link-github', 292, 100, (th) => linkButton(th, 'github', 'GitHub', 'siGithub', config.links.github)],
  ['link-linkedin', 292, 100, (th) => linkButton(th, 'linkedin', 'LinkedIn', 'siLinkedin', config.links.linkedin)],
  ['link-x', 292, 100, (th) => linkButton(th, 'x', 'X / Twitter', 'siX', config.links.x)],
  ['link-email', 292, 100, (th) => linkButton(th, 'email', 'Email', undefined, config.links.email)],
  ['footer', 1280, 170, footer],
];

for (const [name, w, h, build] of cards) {
  for (const theme of ['light', 'dark']) {
    const content = await svg(name, w, h, theme, build(theme), `${name} card, ${theme} theme`);
    fs.writeFileSync(path.join(cardsDir, `${name}-${theme}.svg`), content);
  }
}

// ---- README --------------------------------------------------------------
function picture(name, alt, width, theme = 'both', href) {
  const base = `profile/cards/${name}`;
  const inner = `<picture><source media="(prefers-color-scheme: dark)" srcset="${base}-dark.svg"><img src="${base}-light.svg" alt="${esc(alt)}" width="${width}"></picture>`;
  return href ? `<a href="${esc(href)}">${inner}</a>` : inner;
}
const p = (s) => `<p align="center">\n${s}\n</p>`;

function legacyMarkdown(l) {
  if (!l || !l.enabled) return '';
  const file = path.join(root, l.file);
  if (!fs.existsSync(file)) return '';
  let text = fs.readFileSync(file, 'utf8').trim();
  // Avoid a second H1; keep the old banner and everything below it.
  text = text.replace(/^#\s+[^\n]+\n+/, '');
  return `---

## ${l.heading}

${text}
`;
}

function detailsMarkdown(d) {
  if (!d) return '';
  const links = [
    ...d.liveDemos.map((x) => `[${x.name}](${x.url})`),
    ...d.moreLinks.map((x) => `[${x.label}](${x.url})`),
  ].join(' · ');
  return `---

## The useful bits, in plain text

**Now:** ${d.focus}

**Education**
${d.education.map((e) => `- ${e}`).join('\n')}

**Live demos & more:** ${links}

**Availability:** ${d.availability}
`;
}

const readme = `# Hi, I'm Rakib 👋

${p(picture('header', 'Square-grid portrait of Rakib next to his name', '100%'))}

${p(picture('about', 'Git log card listing four commit-style about-me lines', '100%'))}

${p(picture('stack', 'Sixteen technology cards with logos', '100%'))}

${p([picture('stats', 'Statistics shown as block towers', '49%'), picture('languages', 'Language breakdown as a hundred squares', '49%')].join('\n'))}

${p(picture('streak', 'A year of contributions with the longest streak highlighted', '100%'))}

${p(picture('projects-heading', 'Projects section heading', '100%'))}

${p([picture('project-1', 'User Manager repository card', '49%', 'both', `https://github.com/${config.username}/${config.projects[0].repo}`), picture('project-2', 'SalonBook client repository card', '49%', 'both', `https://github.com/${config.username}/${config.projects[1].repo}`)].join('\n'))}

${p([picture('project-3', 'Jarvis AI agent repository card', '49%', 'both', `https://github.com/${config.username}/${config.projects[2].repo}`), picture('project-4', 'Portfolio website repository card', '49%', 'both', `https://github.com/${config.username}/${config.projects[3].repo}`)].join('\n'))}

${p([picture('link-github', 'GitHub link button', '23%', 'both', config.links.github), picture('link-linkedin', 'LinkedIn link button', '23%', 'both', config.links.linkedin), picture('link-x', 'X link button', '23%', 'both', config.links.x), picture('link-email', 'Email link button', '23%', 'both', config.links.email)].join('\n'))}

${p(picture('footer', 'Git push footer with progress squares', '100%'))}

${detailsMarkdown(config.details)}
${legacyMarkdown(config.legacyMarkdown)}
<!-- Cards, text sections and archive are generated by profile/render.mjs. Edit profile/config.json or README.old.md. -->
`;
fs.writeFileSync(path.join(root, 'README.md'), readme);

// ---- local preview -------------------------------------------------------
const previewCard = (name, alt, width, theme) => `<img src="profile/cards/${name}-${theme}.svg" alt="${esc(alt)}" width="${width}" style="display:block;margin:0 auto ${width === '100%' ? '18px' : '0'}">`;
const section = (theme) => {
  const bg = theme === 'light' ? '#FFFFFF' : '#0D1117';
  const fg = theme === 'light' ? '#1E0B0C' : '#FBF3EC';
  return `<section style="background:${bg};color:${fg};padding:28px 0 60px">
<h2 style="text-align:center;font:600 20px monospace">${theme.toUpperCase()} · GitHub README width (1280px)</h2>
<div style="max-width:1280px;margin:0 auto;padding:0 16px">
${previewCard('header', 'Header', '100%', theme)}
${previewCard('about', 'About', '100%', theme)}
${previewCard('stack', 'Stack', '100%', theme)}
<p style="text-align:center"><img src="profile/cards/stats-${theme}.svg" alt="Stats" width="49%"> <img src="profile/cards/languages-${theme}.svg" alt="Languages" width="49%"></p>
${previewCard('streak', 'Streak', '100%', theme)}
${previewCard('projects-heading', 'Projects heading', '100%', theme)}
<p style="text-align:center"><img src="profile/cards/project-1-${theme}.svg" alt="Project 1" width="49%"> <img src="profile/cards/project-2-${theme}.svg" alt="Project 2" width="49%"></p>
<p style="text-align:center"><img src="profile/cards/project-3-${theme}.svg" alt="Project 3" width="49%"> <img src="profile/cards/project-4-${theme}.svg" alt="Project 4" width="49%"></p>
<p style="text-align:center"><img src="profile/cards/link-github-${theme}.svg" alt="GitHub" width="23%"> <img src="profile/cards/link-linkedin-${theme}.svg" alt="LinkedIn" width="23%"> <img src="profile/cards/link-x-${theme}.svg" alt="X" width="23%"> <img src="profile/cards/link-email-${theme}.svg" alt="Email" width="23%"></p>
${previewCard('footer', 'Footer', '100%', theme)}
</div></section>`;
};
fs.writeFileSync(path.join(root, 'profile/preview.html'), `<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"><title>Profile cards preview</title></head><body style="margin:0">${section('light')}${section('dark')}</body></html>`);

console.log(`Rendered ${cards.length * 2} SVGs, README.md and profile/preview.html.`);
