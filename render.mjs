import { readFile, writeFile, mkdir, rm, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as icons from 'simple-icons';
import subsetFont from 'subset-font';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const cfg = JSON.parse(await readFile(here('config.json'), 'utf8'));
const require = createRequire(import.meta.url);
const font = await readFile(require.resolve('@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2'));
const CYCLE = 12;

/* ---------- data ---------- */
let data, sample = false;
try { data = JSON.parse(await readFile(here('data/github.json'), 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') throw e; sample = true; data = sampleData(); }

function rng(seed) {
  let n = createHash('sha1').update(seed).digest().readUInt32LE(0);
  return () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296);
}
function sampleData() {
  const r = rng('sample');
  const days = Array.from({ length: 365 }, (_, i) => {
    const level = r() < 0.45 ? 0 : 1 + Math.floor(r() * 4);
    return { date: new Date(Date.UTC(2025, 11, 23) + i * 864e5).toISOString().slice(0, 10), level, count: level * 2 };
  });
  return { commits: 240, prs: 18, issues: 7, stars: 5, repos: 9, followers: 4, days,
    total: days.reduce((s, d) => s + d.count, 0), projects: {},
    languages: [['Python', '#3572A5', 45], ['JavaScript', '#f1e05a', 25], ['Java', '#b07219', 15], ['CSS', '#663399', 9], ['HTML', '#e34c26', 6]]
      .map(([name, color, size]) => ({ name, color, size })) };
}

/* ---------- svg helpers ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const cut = (s, n) => [...s].length > n ? [...s].slice(0, n - 1).join('') + '…' : s;
const rect = (x, y, s, fill, extra = '') =>
  `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${+(s * 0.22).toFixed(1)}" fill="${fill}" ${extra}/>`;

const FRAMES = {
  pop: ['opacity:0;transform:scale(0)', 'opacity:1;transform:scale(1)'],
  fade: ['opacity:0', 'opacity:1'],
  flip: ['opacity:0;transform:scaleX(0)', 'opacity:1;transform:scaleX(1)'],
  drop: ['opacity:0;transform:translateY(-140px)', 'opacity:1;transform:translateY(0)'],
  draw: ['stroke-dashoffset:1', 'stroke-dashoffset:0']
};

function card(c, w, h, label, isSample = false) {
  const chars = new Set(), used = new Map(), body = [];
  // One keyframe set per (kind, start time), so every element clears together.
  const anim = (kind, delay) => {
    const t = Math.min(Math.round(delay * 10) / 10, 7);
    const name = `${kind}${Math.round(t * 10)}`;
    used.set(name, [kind, t]);
    return `class="a ${name}"`;
  };
  const text = (x, y, s, size = 24, fill = c.text, extra = '') => {
    for (const ch of String(s)) chars.add(ch);
    return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${esc(s)}</text>`;
  };
  const pct = s => +(s / CYCLE * 100).toFixed(2);
  const done = async () => {
    if (isSample) body.push(text(w - 24, h - 16, 'Sample data', 16, c.dim, 'text-anchor="end"'));
    const face = (await subsetFont(font, [...chars].join('') || ' ', { targetFormat: 'woff2' })).toString('base64');
    let css = `@font-face{font-family:J;src:url(data:font/woff2;base64,${face}) format('woff2')}text{font-family:J,monospace;white-space:pre}` +
      `.a{transform-box:fill-box;transform-origin:center;animation-duration:${CYCLE}s;animation-iteration-count:infinite;animation-timing-function:ease-out}.s{opacity:0}`;
    for (const [name, [kind, t]] of used) {
      if (kind === 'flash') {
        css += `.${name}{animation-name:${name}}@keyframes ${name}{0%,${pct(t)}%{opacity:0}${pct(t + .25)}%{opacity:.65}${pct(t + .7)}%,100%{opacity:0}}`;
      } else {
        const [from, to] = FRAMES[kind];
        css += `.${name}{animation-name:${name}}@keyframes ${name}{0%,${pct(t)}%{${from}}${pct(t + .5)}%,92%{${to}}97%,100%{${from}}}`;
      }
    }
    css += '@media (prefers-reduced-motion:reduce){.a{animation:none!important}}';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><style>${css}</style>` +
      `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="18" fill="${c.card}" stroke="${c.border}" stroke-width="2"/>${body.join('')}</svg>`;
  };
  return { add: (...s) => body.push(...s), anim, text, done };
}

function icon(slug, x, y, size, fill) {
  const hit = icons['si' + slug[0].toUpperCase() + slug.slice(1)];
  if (hit) return `<path transform="translate(${x} ${y}) scale(${size / 24})" d="${hit.path}" fill="${fill}"/>`;
  const line = slug === 'linkedin'
    ? '<rect x="2" y="2" width="20" height="20" rx="4"/><path d="M7 10v7M7 7v.1M11 17v-7M11 13c0-4 6-4 6 0v4"/>'
    : '<path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/>';
  return `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${fill}" stroke-width="2" stroke-linecap="round">${line}</g>`;
}
const slugOf = n => ({ java: 'openjdk', 'c++': 'cplusplus', tailwind: 'tailwindcss', postgres: 'postgresql', html: 'html5', 'next.js': 'nextdotjs', 'node.js': 'nodedotjs' })[n.toLowerCase()] ?? n.toLowerCase().replace(/[^a-z0-9]/g, '');

/* ---------- portrait ---------- */
async function portrait() {
  const file = here(cfg.photo);
  try { await access(file); } catch { return null; }
  const upright = await sharp(file).rotate().toBuffer();
  const meta = await sharp(upright).metadata();
  let img = sharp(upright);
  if (cfg.photoCrop) { // fractions of the photo: {x, y, size}; x,y = top-left, size = share of width
    const side = Math.min(Math.round(cfg.photoCrop.size * meta.width), meta.width, meta.height);
    img = img.extract({ left: Math.min(Math.round(cfg.photoCrop.x * meta.width), meta.width - side),
      top: Math.min(Math.round(cfg.photoCrop.y * meta.height), meta.height - side), width: side, height: side });
  }
  const px = await img.resize(40, 40, { fit: 'cover', position: sharp.strategy.attention }).toColourspace('srgb').ensureAlpha().raw().toBuffer();
  const at = i => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < cfg.backgroundTolerance;
  const seeds = [at(0), at(39)];
  const bg = new Set(), queue = [];
  for (let i = 0; i < 40; i++) queue.push(i, i * 40, i * 40 + 39);
  while (queue.length) {
    const i = queue.pop();
    if (bg.has(i) || !(px[i * 4 + 3] < 128 || seeds.some(s => near(s, at(i))))) continue;
    bg.add(i);
    if (i % 40) queue.push(i - 1);
    if (i % 40 < 39) queue.push(i + 1);
    if (i >= 40) queue.push(i - 40);
    if (i < 1560) queue.push(i + 40);
  }
  const lum = Array.from({ length: 1600 }, (_, i) => bg.has(i) || px[i * 4 + 3] < 128 ? null : .299 * px[i * 4] + .587 * px[i * 4 + 1] + .114 * px[i * 4 + 2]);
  const sorted = lum.filter(v => v !== null).sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * .03)] ?? 0, hi = sorted[Math.floor(sorted.length * .97)] ?? 255;
  return lum.map(v => v === null ? null : Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1))));
}
function placeholder() {
  return Array.from({ length: 1600 }, (_, i) => {
    const x = i % 40 - 19.5, y = Math.floor(i / 40);
    const head = (x / 9) ** 2 + ((y - 15) / 11) ** 2 < 1, body = y > 27 && (x / 17) ** 2 + ((y - 42) / 15) ** 2 < 1;
    return head || body ? .35 + .5 * (1 - Math.abs(x) / 20) : null;
  });
}

/* ---------- pixel font 5x7 (each row is 5 bits) ---------- */
const GLYPHS = Object.fromEntries(('A:14,17,17,31,17,17,17 B:30,17,17,30,17,17,30 C:14,17,16,16,16,17,14 D:30,17,17,17,17,17,30 E:31,16,16,30,16,16,31 F:31,16,16,30,16,16,16 ' +
  'G:14,17,16,23,17,17,15 H:17,17,17,31,17,17,17 I:14,4,4,4,4,4,14 J:7,2,2,2,2,18,12 K:17,18,20,24,20,18,17 L:16,16,16,16,16,16,31 M:17,27,21,21,17,17,17 N:17,25,21,19,17,17,17 ' +
  'O:14,17,17,17,17,17,14 P:30,17,17,30,16,16,16 Q:14,17,17,17,21,18,13 R:30,17,17,30,20,18,17 S:15,16,16,14,1,1,30 T:31,4,4,4,4,4,4 U:17,17,17,17,17,17,14 V:17,17,17,17,17,10,4 ' +
  'W:17,17,17,21,21,21,10 X:17,17,10,4,10,17,17 Y:17,17,10,4,4,4,4 Z:31,1,2,4,8,16,31 0:14,17,19,21,25,17,14 1:4,12,4,4,4,4,14 2:14,17,1,2,4,8,31 3:30,1,1,14,1,1,30 ' +
  '4:2,6,10,18,31,2,2 5:31,16,30,1,1,17,14 6:6,8,16,30,17,17,14 7:31,1,2,4,8,8,8 8:14,17,17,14,17,17,14 9:14,17,17,15,1,2,12').split(' ').map(g => { const [k, v] = g.split(':'); return [k, v.split(',').map(Number)]; }));

/* ---------- streaks ---------- */
function streaks(days) {
  let run = 0, best = { n: 0, end: -1 };
  days.forEach((d, i) => { run = d.count ? run + 1 : 0; if (run > best.n) best = { n: run, end: i }; });
  let end = days.length - 1;
  if (end >= 0 && !days[end].count) end--; // today isn't over yet
  let start = end;
  while (start >= 0 && days[start].count) start--;
  const range = (a, b) => a < 0 || b < a ? 'no active days' : `${day(days[a].date)} to ${day(days[b].date)}`;
  return { longest: best.n, from: best.end - best.n + 1, longestDates: range(best.n ? best.end - best.n + 1 : -1, best.end),
    current: end - start, currentDates: range(end > start ? start + 1 : -1, end) };
}
const day = s => new Date(s + 'T00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/* ---------- cards ---------- */
const face = await portrait();
async function build(mode) {
  const c = cfg.colors[mode], L = c.levels, out = {};
  const save = async (name, k) => { out[name] = await k.done(); };

  { // header
    const k = card(c, 1280, 420, `${cfg.name}, ${cfg.role}, ${cfg.location}`);
    (face ?? placeholder()).forEach((v, i) => {
      const x = i % 40, y = Math.floor(i / 40);
      const shade = v === null ? L[0] : c.portrait[Math.round((mode === 'dark' ? v : 1 - v) * 6)];
      k.add(rect(30 + x * 9, 30 + y * 9, 8, shade, k.anim('pop', (x + y) * .025)));
    });
    if (!face) k.add(k.text(210, 408, 'Add profile/photo.jpg', 14, c.dim, 'text-anchor="middle"'));
    const word = [...cfg.name.toUpperCase()].filter(ch => GLYPHS[ch] || ch === ' ');
    const cols = Math.max(word.length * 6 + 3, 40), rows = 11;
    const cell = Math.floor(820 / cols), left = 425 + Math.floor((830 - cell * cols) / 2), top = 40;
    const offset = Math.floor((cols - (word.length * 6 - 1)) / 2), r = rng(cfg.username);
    for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
      const noise = r(), col = x - offset, ch = word[Math.floor(col / 6)];
      const on = col >= 0 && col % 6 < 5 && y >= 2 && y < 9 && GLYPHS[ch] && (GLYPHS[ch][y - 2] >> (4 - col % 6)) & 1;
      const px = left + x * cell, py = top + y * cell, s = cell - 3;
      k.add(rect(px, py, s, noise < .72 ? L[0] : noise < .93 ? L[1] : L[2], k.anim('pop', (x + y) * .02)));
      if (on) k.add(rect(px, py, s, mode === 'dark' ? L[4] : L[3], k.anim('pop', 1.4 + x * .035)),
        rect(px, py, s, '#fff', `${k.anim('flash', 3.6 + x * .03).replace('"a ', '"s a ')}`));
    }
    const mid = left + cell * cols / 2;
    k.add(`<g ${k.anim('fade', 2.6)}>${k.text(mid, 332, cut(cfg.role, 52), 26, c.text, 'text-anchor="middle"')}${k.text(mid, 374, cfg.location, 22, c.dim, 'text-anchor="middle"')}</g>`);
    await save('header', k);
  }
  { // about
    const n = cfg.about.length, h = 110 + n * 64;
    const k = card(c, 1280, h, 'About: ' + cfg.about.map(a => `${a.message} (${a.date})`).join('; '));
    k.add(k.text(36, 52, '$ git log --graph', 24, c.dim));
    if (n > 1) k.add(`<path d="M50 100V${100 + (n - 1) * 64}" stroke="${L[2]}" stroke-width="4" pathLength="1" stroke-dasharray="1" ${k.anim('draw', .4)}/>`);
    cfg.about.forEach((a, i) => {
      const y = 100 + i * 64, t = .4 + i * .45, hash = createHash('sha1').update(a.message).digest('hex').slice(0, 7);
      const head = i === 0 ? '(HEAD -> main) ' : '';
      k.add(rect(41, y - 9, 18, i ? L[3] : L[4], k.anim('pop', t)),
        `<g ${k.anim('fade', t)}>${k.text(84, y + 8, hash, 22, mode === 'dark' ? L[4] : L[3])}` +
        `${k.text(200, y + 8, head, 22, c.dim)}${k.text(200 + head.length * 13.2, y + 8, cut(a.message, i ? 62 : 49), 22)}` +
        `${k.text(1244, y + 8, a.date, 20, c.dim, 'text-anchor="end"')}</g>`);
    });
    await save('about', k);
  }
  { // stack
    const h = 60 + Math.ceil(cfg.stack.length / 8) * 148;
    const k = card(c, 1280, h, 'Stack: ' + cfg.stack.join(', '));
    cfg.stack.forEach((name, i) => {
      const x = 36 + (i % 8) * 152, y = 36 + Math.floor(i / 8) * 148;
      k.add(`<g ${k.anim('flip', .2 + i * .14)}>${rect(x, y, 136, L[0])}${icon(slugOf(name), x + 44, y + 28, 48, c.text)}${k.text(x + 68, y + 112, name, 17, c.text, 'text-anchor="middle"')}</g>`);
    });
    await save('stack', k);
  }
  { // stats
    const items = [['commits', data.commits], ['PRs', data.prs], ['issues', data.issues], ['stars', data.stars], ['repos', data.repos]];
    const max = Math.max(1, ...items.map(i => i[1]));
    const k = card(c, 630, 400, 'GitHub stats: ' + items.map(([a, b]) => `${b} ${a}`).join(', '), sample);
    k.add(k.text(30, 46, 'Activity', 24));
    items.forEach(([label, v], i) => {
      const x = 45 + i * 114, blocks = v ? Math.max(1, Math.round(Math.log(v + 1) / Math.log(max + 1) * 10)) : 0;
      for (let b = 0; b < Math.max(blocks, 1); b++) for (let j = 0; j < 3; j++)
        k.add(rect(x + j * 24, 310 - b * 23, 21, blocks ? L[1 + Math.min(3, Math.floor(b / 3))] : L[0], k.anim('drop', .2 + i * .25 + b * .1)));
      k.add(`<g ${k.anim('fade', 1 + i * .25)}>${k.text(x + 35, 298 - Math.max(blocks - 1, 0) * 23, v.toLocaleString('en-US'), 22, c.text, 'text-anchor="middle"')}</g>`,
        k.text(x + 35, 358, label, 17, c.dim, 'text-anchor="middle"'));
    });
    k.add(k.text(600, 46, 'commits: last year', 15, c.dim, 'text-anchor="end"'));
    await save('stats', k);
  }
  { // languages
    let list = data.languages.slice(0, 5);
    const rest = data.languages.slice(5).reduce((s, l) => s + l.size, 0);
    if (rest) list = [...list, { name: 'Other', color: c.dim, size: rest }];
    const sum = list.reduce((s, l) => s + l.size, 0) || 1;
    const parts = list.map(l => ({ ...l, exact: l.size / sum * 100, n: Math.floor(l.size / sum * 100) }));
    if (parts.length) [...parts].sort((a, b) => (b.exact % 1) - (a.exact % 1)).slice(0, 100 - parts.reduce((s, p) => s + p.n, 0)).forEach(p => p.n++);
    const cells = parts.flatMap(p => Array(p.n).fill(p.color ?? c.dim));
    const k = card(c, 630, 400, 'Languages: ' + (parts.map(p => `${p.name} ${p.n}%`).join(', ') || 'none yet'), sample);
    k.add(k.text(30, 46, 'Languages', 24));
    for (let i = 0; i < 100; i++) k.add(rect(30 + (i % 10) * 30, 72 + Math.floor(i / 10) * 30, 26, cells[i] ?? L[0], k.anim('pop', .2 + i * .03)));
    parts.forEach((p, i) => k.add(`<g ${k.anim('fade', .5 + i * .4)}>${rect(360, 90 + i * 46, 20, p.color ?? c.dim)}${k.text(390, 106 + i * 46, cut(p.name, 12), 19)}${k.text(600, 106 + i * 46, p.n + '%', 19, c.dim, 'text-anchor="end"')}</g>`));
    await save('languages', k);
  }
  { // streak
    const s = streaks(data.days);
    const k = card(c, 1280, 300, `${data.total} contributions. Current streak ${s.current} days, longest ${s.longest} days.`, sample);
    k.add(k.text(30, 46, 'The last year', 24));
    const pad = data.days.length ? new Date(data.days[0].date + 'T00:00Z').getUTCDay() : 0;
    const step = Math.min(.12, 3 / (s.longest || 1));
    data.days.forEach((d, i) => {
      const col = Math.floor((i + pad) / 7), row = (i + pad) % 7, x = 30 + col * 17, y = 90 + row * 17;
      k.add(rect(x, y, 14, L[d.level], k.anim('pop', col * .03 + row * .03)));
      const q = i - s.from;
      if (s.longest && q >= 0 && q < s.longest) k.add(rect(x, y, 14, L[4], `stroke="${c.text}" stroke-width="2" ${k.anim('pop', 2.5 + q * step)}`));
    });
    [['total contributions', data.total, data.days.length ? `since ${day(data.days[0].date)}` : ''], ['current streak (days)', s.current, s.currentDates], ['longest streak (days)', s.longest, s.longestDates]]
      .forEach(([label, v, when], i) => k.add(`<g ${k.anim('fade', 1 + i * .5)}>${k.text(960, 62 + i * 82, v.toLocaleString('en-US'), 32)}${k.text(1070, 50 + i * 82, label, 14)}${k.text(960, 86 + i * 82, when, 14, c.dim)}</g>`));
    await save('streak', k);
  }
  { // projects
    const h = card(c, 1280, 96, 'Projects');
    for (let i = 0; i < 6; i++) h.add(rect(36 + i * 26, 38, 20, L[Math.min(i, 4)], h.anim('pop', i * .15)));
    h.add(h.text(210, 58, 'Projects', 30));
    await save('projects', h);
    for (const [i, p] of cfg.projects.entries()) {
      const live = data.projects[p.repo] ?? {};
      const desc = p.description || live.description || '';
      const lang = live.language?.name ?? p.language ?? '';
      const color = live.language?.color ?? ({ Python: '#3572A5', JavaScript: '#f1e05a', Java: '#b07219' })[lang] ?? c.dim;
      const k = card(c, 630, 270, `${p.repo}: ${desc}`);
      for (let j = 0; j < 3; j++) k.add(rect(540 + j * 22, 28, 18, L[j + 2], k.anim('pop', .2 + j * .2)));
      k.add(`<g ${k.anim('fade', .3)}>${k.text(30, 52, cut(p.title || p.repo, 30), 27)}${k.text(30, 82, cut(p.repo, 50), 16, c.dim)}</g>`);
      const lines = [''];
      for (const word of desc.split(/\s+/)) {
        if ((lines.at(-1) + ' ' + word).length > 46 && lines.at(-1)) lines.push(word);
        else lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
      }
      lines.slice(0, 2).forEach((l, j) => k.add(`<g ${k.anim('fade', .7 + j * .2)}>${k.text(30, 122 + j * 28, lines.length > 2 && j === 1 ? cut(l + ' …', 46) : l, 19)}</g>`));
      let x = 30;
      (p.tags ?? []).forEach((tag, j) => {
        const w = tag.length * 9.6 + 22;
        if (x + w > 600) return;
        k.add(`<g ${k.anim('pop', 1.2 + j * .2)}><rect x="${x}" y="175" width="${w}" height="32" rx="6" fill="${L[0]}"/>${k.text(x + 11, 197, tag, 16)}</g>`);
        x += w + 10;
      });
      if (lang) k.add(rect(30, 232, 16, color, k.anim('pop', 2)), k.text(56, 246, lang, 17, c.dim));
      await save(`project-${i + 1}`, k);
    }
  }
  for (const [i, l] of cfg.links.entries()) {
    const k = card(c, 300, 96, l.label);
    for (let j = 0; j < 4; j++) k.add(rect(262, 18 + j * 16, 12, L[j + 1], k.anim('pop', .2 + j * .15)));
    k.add(`<g ${k.anim('flip', .2 + i * .2)}>${icon(l.icon, 28, 30, 36, c.text)}${k.text(84, 57, l.label, 24)}</g>`);
    await save(`link-${i + 1}`, k);
  }
  { // footer
    const k = card(c, 1280, 160, 'git push origin main. Everything up-to-date');
    k.add(k.text(36, 50, '$ git push origin main', 24));
    for (let i = 0; i < 48; i++) k.add(rect(36 + i * 25.2, 70, 21, L[0]), rect(36 + i * 25.2, 70, 21, L[1 + Math.floor(i / 12)], k.anim('pop', .5 + i * .06)));
    k.add(`<g ${k.anim('fade', 3.8)}>${k.text(36, 130, 'Everything up-to-date', 22, c.dim)}</g>`);
    await save('footer', k);
  }
  return out;
}

await rm(here('cards/'), { recursive: true, force: true });
await mkdir(here('cards/'), { recursive: true });
let alts = {};
for (const mode of ['light', 'dark']) {
  for (const [name, svg] of Object.entries(await build(mode))) {
    await writeFile(here(`cards/${name}-${mode}.svg`), svg);
    alts[name] = svg.match(/aria-label="([^"]*)"/)[1];
  }
}
const pic = (name, width, url) => {
  const img = `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${alts[name]}"></picture>`;
  return url ? `<a href="${esc(url)}">${img}</a>` : img;
};
const row = items => `<p align="center">\n${items.join('\n')}\n</p>`;
const projects = cfg.projects.map((p, i) => pic(`project-${i + 1}`, '49%', `https://github.com/${cfg.username}/${p.repo}`));
await writeFile(here('../README.md'), [
  ...['header', 'about', 'stack'].map(n => row([pic(n, '100%')])),
  row([pic('stats', '49%'), pic('languages', '49%')]),
  row([pic('streak', '100%')]), row([pic('projects', '100%')]),
  ...Array.from({ length: Math.ceil(projects.length / 2) }, (_, i) => row(projects.slice(i * 2, i * 2 + 2))),
  row(cfg.links.map((l, i) => pic(`link-${i + 1}`, '23%', l.url))),
  row([pic('footer', '100%')])
].join('\n\n') + '\n');
console.log(`Rendered cards${sample ? ' with sample data' : ''}${face ? '' : ' (no photo yet)'}.`);
