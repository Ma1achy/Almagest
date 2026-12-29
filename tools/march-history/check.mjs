// The sparse march's passes (src/photometric/volume/march-history.ts) in a browser that draws in software, over a scene known in closed form:
// node tools/march-history/check.mjs [folder for strips]. Errors against the true mean of each texel, beside today's one ray a texel under a tent.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { softBrowser } from '../soft-browser.mjs';

const root = resolve(import.meta.dirname, '../..'), folder = process.argv[2], shader = f => readFileSync(`${root}/src/shaders/photometric/${f}.wgsl`, 'utf8');
const code = { allot: shader('march-allot'), history: shader('march-history') };
const page = (await build({ entryPoints: [`${root}/tools/march-history/page.ts`], bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
const moves = {
  held: { sideways: 0, forward: 0, turn: 0 }, turn: { sideways: 0, forward: 0, turn: .012 }, sideways: { sideways: .004, forward: 0, turn: 0 },
  forward: { sideways: 0, forward: .008, turn: 0 }, fast: { sideways: .03, forward: 0, turn: .02 },
};
const browser = await softBrowser(chromium); let bad = 0;
try {
  const tab = await browser.newPage(); await tab.route('http://localhost/check', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await tab.goto('http://localhost/check'); await tab.addScriptTag({ content: page });
  const w = 256, h = 128, level = x => 255 * Math.min(1, Math.max(0, x * .8)) ** (1 / 2.2);
  console.log('move      one  rays   whole | light off, % | error in levels: middle, 95 of 100 (tent) | dark lanes (tent) | knots kept (tent)');
  for (const [name, move] of Object.entries(moves)) for (const one of [4, 8]) {
    const r = await tab.evaluate(o => globalThis.run(o), { w, h, one, spare: 1 / 16, most: 8, pictures: 40, ...move, code, keep: [2, 24, 32, 39] });
    if (r.errors.length) { bad++; console.log(name, one, r.errors.slice(0, 3)); continue; }
    const f = r.out.at(-1), sum = a => a.reduce((x, y) => x + y, 0), off = 100 * (sum(f.light) / sum(f.truth) - 1), worst = Math.max(...f.light);
    const at = (a, q) => [...a].sort((x, y) => x - y)[Math.floor(q * (a.length - 1))], err = (a, pick = () => true) => f.truth.flatMap((t, i) => pick(i) ? [Math.abs(level(a[i]) - level(t))] : []);
    const e = err(f.light), t = err(f.tent), lane = i => f.truthTau[i] > 1, knot = i => f.truth[i] > 1, kept = a => sum(f.truth.map((x, i) => knot(i) ? Math.min(a[i], x) : 0)) / sum(f.truth.map((x, i) => knot(i) ? x : 0));
    console.log(`${name.padEnd(9)} ${one}   ${f.rays.toFixed(3)}  ${String(f.whole).padStart(4)}  | ${off.toFixed(1).padStart(6)}       | ${at(e, .5).toFixed(1)}, ${at(e, .95).toFixed(1)} (${at(t, .5).toFixed(1)}, ${at(t, .95).toFixed(1)}) | ${at(err(f.light, lane), .5).toFixed(1)} (${at(err(f.tent, lane), .5).toFixed(1)}) | ${kept(f.light).toFixed(2)} (${kept(f.tent).toFixed(2)})${worst > 1e3 ? '  A TEXEL WITHOUT A RAY IS SHOWN' : ''}`);
    if (worst > 1e3 || !(Math.abs(off) < 2)) bad++;
    if (!folder) continue;
    // Rows: true, today's tent, this. Columns: pictures.
    mkdirSync(folder, { recursive: true });
    const cols = r.out.length, img = Buffer.alloc(cols * w * h * 9);
    r.out.forEach((g, c) => [g.truth, g.tent, g.light].forEach((a, k) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 3 * ((k * h + y) * cols * w + c * w + x); img.fill(Math.round(level(a[y * w + x])), i, i + 3); } }));
    writeFileSync(`${folder}/${name}-${one}.ppm`, Buffer.concat([Buffer.from(`P6\n${cols * w} ${3 * h}\n255\n`), img]));
  }
} finally { await browser.close(); }
process.exit(bad ? 1 : 0);
