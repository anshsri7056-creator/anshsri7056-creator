// Checks every SVG and builds a self-contained light/dark preview of README.md.
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import sharp from 'sharp';
const root = new URL('../', import.meta.url);
const cards = new URL('profile/cards/', root);
const uri = {};
for (const f of await readdir(cards)) {
  const svg = await readFile(new URL(f, cards));
  await sharp(svg).png().toBuffer(); // throws on invalid SVG
  uri[f] = 'data:image/svg+xml;base64,' + svg.toString('base64');
}
const readme = await readFile(new URL('README.md', root), 'utf8');
const pane = mode => `<section class="${mode}"><h2>${mode === 'light' ? 'Light' : 'Dark'}</h2>` + readme
  .replace(/<source[^>]*>/g, '')
  .replace(/profile\/cards\/([\w-]+)-light\.svg/g, (_, n) => uri[`${n}-${mode}.svg`]) + '</section>';
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Profile README preview</title>
<style>body{margin:0;background:#fff;font:16px system-ui,sans-serif}section{padding:24px 12px}section>*{max-width:846px;margin-left:auto;margin-right:auto}img{vertical-align:top;height:auto;max-width:100%}.light{background:#fff;color:#1f2328}.dark{background:#0d1117;color:#f0f6fc}</style>
${pane('light')}${pane('dark')}`;
await mkdir(new URL('profile/data/', root), { recursive: true });
await writeFile(new URL('profile/data/preview.html', root), html);
console.log(`Checked ${Object.keys(uri).length} SVGs. Wrote profile/data/preview.html`);
if (process.argv.includes('--serve'))
  createServer((q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end(html))
    .listen(3000, () => console.log('Preview: http://localhost:3000'));
