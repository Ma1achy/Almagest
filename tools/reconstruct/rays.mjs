// The average by layers from all, a quarter and an eighth of the rays, in a browser that draws in software, against an exact picture:
// node tools/reconstruct/rays.mjs [folder for strips]. The scene and the march are made up (rays-page.ts), the passes are the engine's.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { softBrowser } from '../soft-browser.mjs';

const root = resolve(import.meta.dirname, '../..'), folder = process.argv[2], shader = f => readFileSync(`${root}/src/shaders/photometric/${f}.wgsl`, 'utf8');
const code = { layers: ['picture-motion', 'dust-knots', 'dust-layers'].map(shader).join('\n'), rays: shader('dust-layers-rays') };
const page = (await build({ entryPoints: [`${root}/tools/reconstruct/rays-page.ts`], bundle: true, write: false, format: 'iife',
  // No spheres in this scene: what lays them out would bring the whole engine.
  plugins: [{ name: 'alone', setup(b) { b.onLoad({ filter: /body\/frame\.ts$/ }, () => ({ contents: 'export const viewAxes = () => [];', loader: 'ts' })); } }] })).outputFiles[0].text;
const none = { sideways: 0, forward: 0, turn: 0 }, moves = { held: none, turn: { ...none, turn: .004 }, look: { ...none, turn: .028, moving: 24 }, slow: { ...none, sideways: .0006 }, ahead: { ...none, forward: .0015 }, fast: { ...none, sideways: .004, turn: .006 }, stop: { ...none, sideways: .0012 } };
const browser = await softBrowser(chromium); let bad = 0;
try {
  const tab = await browser.newPage(); await tab.route('http://localhost/check', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await tab.goto('http://localhost/check'); await tab.addScriptTag({ content: page });
  const w = 192, h = 128, level = x => 255 * Math.min(1, Math.max(0, x)) ** (1 / 2.2), sum = a => a.reduce((x, y) => x + y, 0), at = (a, q) => [...a].sort((x, y) => x - y)[Math.floor(q * (a.length - 1))], rms = a => Math.sqrt(sum(a.map(x => x * x)) / a.length);
  console.log('move   one  rays  whole | light off, % | error in levels: rms, 95 of 100 | in lanes | change between two frames | knots kept      (in brackets: one ray a texel under the tent)');
  for (const [name, move] of Object.entries(moves)) for (const one of [1, 4, 8]) {
    const { moving = 40 } = move, still = name === 'stop' ? 40 : 0, last = moving + still - 1, keep = name === 'stop' ? [38, 39, 40, 42, 46, last - 1, last] : [1, 8, 14, 18, last - 1, last];
    const r = await tab.evaluate(o => globalThis.run(o), { w, h, one, spare: 1 / 16, still, grain: .4, ...move, moving, code, keep });
    if (r.errors.length) { bad++; console.log(name, one, r.errors.slice(0, 2)); continue; }
    const f = r.out.at(-1), g = r.out.at(-2), off = a => 100 * (sum(a) / sum(f.truth) - 1), err = a => f.truth.map((t, i) => level(a[i]) - level(t)), pick = (a, m) => a.filter((_, i) => m(i));
    // What changes between two frames beyond what the exact picture does.
    const flick = (a, b) => rms(a.map((x, i) => level(x) - level(b[i]) - level(f.truth[i]) + level(g.truth[i]))), knot = i => f.truth[i] > .9, kept = a => sum(f.truth.map((x, i) => knot(i) ? Math.min(a[i], x) : 0)) / sum(f.truth.map((x, i) => knot(i) ? x : 0));
    const say = a => { const e = err(a); return [rms(e).toFixed(1), at(e.map(Math.abs), .95).toFixed(1)].join(', '); }, lane = i => f.lanes[i] > .8, most = Math.max(...f.light);
    console.log(`${name.padEnd(6)} ${one}   ${f.rays.toFixed(3)} ${f.whole.toFixed(0).padStart(4)}  | ${off(f.light).toFixed(1).padStart(5)} (${off(f.tent).toFixed(1)}) | ${say(f.light)} (${say(f.tent)}) | ${rms(pick(err(f.light), lane)).toFixed(1)} (${rms(pick(err(f.tent), lane)).toFixed(1)}) | ${flick(f.light, g.light).toFixed(1)} (${flick(f.tent, g.tent).toFixed(1)}) | ${kept(f.light).toFixed(2)} (${kept(f.tent).toFixed(2)})${most > 100 ? '  A TEXEL WITHOUT A RAY IS SHOWN' : ''}`);
    if (name === 'stop') console.log(`       light against the exact, % in frames ${r.out.map(q => `${q.n}: ${(100 * (sum(q.light) / sum(q.truth) - 1)).toFixed(1)} (${q.rays.toFixed(2)})`).join(', ')}`);
    if (most > 100 || !(Math.abs(off(f.light)) < 2)) bad++;
    if (!folder) continue;
    // Rows: exact, the tent, this. Columns: frames.
    mkdirSync(folder, { recursive: true });
    const cols = r.out.length, img = Buffer.alloc(cols * w * h * 9);
    r.out.forEach((g, c) => [g.truth, g.tent, g.light].forEach((a, k) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 3 * ((k * h + y) * cols * w + c * w + x); img.fill(Math.round(level(a[y * w + x])), i, i + 3); } }));
    writeFileSync(`${folder}/${name}-${one}.ppm`, Buffer.concat([Buffer.from(`P6\n${cols * w} ${3 * h}\n255\n`), img]));
  }
} finally { await browser.close(); }
process.exit(bad ? 1 : 0);
