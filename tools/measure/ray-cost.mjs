#!/usr/bin/env node
// What the dearest rays of the dust march do, against the mean ray. On the processor only: it counts work and says nothing about time.
//
//   node tools/measure/ray-cost.mjs [--scenes face,inside,nebula,edge,dust] [--move slow] [--frame 30] [--size 756x473] [--set '{"dust":0}'] --out DIR
//   node tools/measure/ray-cost.mjs report DIR ...
//
// DIR gets a file of counts for each scene (WORDS of ray-cost-hook.mjs a ray, 32 bits) and report.txt.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACROSS, DOWN, PLACES, TO_KPC, WORDS, pageHook, rayHook } from './ray-cost-hook.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), PKG = resolve(HERE, '../..'), args = process.argv.slice(2), N = WORDS.length, KERNELS = ['none', 'light', 'dense1', 'denseN', 'prim'];
const opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args.splice(i, 2)[1]; }, say = (...a) => console.error(new Date().toISOString().slice(11, 19), ...a);

/** A march is as slow as its groups of 16 x 2 rays, and a group is as slow as its dearest ray. */
export function report(name, { width, height, data }) {
  const I = Object.fromEntries(WORDS.map((w, i) => [w, i])), raw = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4), v = new Uint32Array(width * height * N);
  for (let i = 0; i < width * height; i++) for (let w = 0; w < N; w++) for (let b = 0; b < PLACES; b++) { const x = raw[(i * N + w) * PLACES + b]; v[i * N + w] = w === I['longest list'] ? Math.max(v[i * N + w], x) : v[i * N + w] + x; }
  const n = width * height, out = [], steps = i => v[i * N + I.steps];
  const line = (title, ids) => { const all = Float64Array.from(ids, steps).sort(), at = q => all[Math.floor(q * (all.length - 1))]; let groups = 0, held = 0, sum = 0; const seen = new Map();
    for (const i of ids) { const g = Math.floor(i / width / 2) * 4096 + (i % width >> 4); seen.set(g, Math.max(seen.get(g) ?? 0, steps(i))); sum += steps(i); } for (const m of seen.values()) { groups++; held += 32 * m; }
    out.push(`${title}: ${ids.length} rays, steps mean ${(sum / ids.length).toFixed(1)}, median ${at(.5)}, 99 % ${at(.99)}, 99.9 % ${at(.999)}, most ${at(1)}; in ${groups} groups ${(100 * sum / held).toFixed(0)} % of the steps are work`); };
  const ids = Array.from({ length: n }, (_, i) => i).filter(i => v[i * N]); if (!ids.length) return `${name}: no ray was marched\n`;
  out.push(`== ${name}, ${width} x ${height} rays`); line('all', ids);
  for (let k = 1; k < 5; k++) { const own = ids.filter(i => v[i * N] === k); if (own.length) line(`  ${KERNELS[k]}`, own); }
  const mean = own => WORDS.map((_, w) => own.reduce((a, i) => a + v[i * N + w], 0) / own.length), top = [...ids].sort((a, b) => steps(b) - steps(a)), show = m => WORDS.slice(1).map((w, k) => `${w} ${m[k + 1] >= 100 ? m[k + 1].toFixed(0) : m[k + 1].toFixed(1)}`).filter(s => !/ 0\.0$/.test(s)).join(', ');
  out.push(`mean ray: ${show(mean(ids))}`); const prim = ids.filter(i => v[i * N] === 4); if (prim.length) out.push(`mean prim ray: ${show(mean(prim))}`);
  const names = [`to ${1000 * TO_KPC[0]} pc`, ...TO_KPC.slice(1).map(k => `to ${k} kpc`), 'beyond']; out.push(`where the mean ray's work lies (${names.join(' / ')} / all):`);
  for (let w = 1; w < N; w++) { if (w === I['longest list']) continue; const at = names.map((_, b) => ids.reduce((a, i) => a + raw[(i * N + w) * PLACES + b], 0) / ids.length), all = at.reduce((a, b) => a + b); if (all) out.push(`  ${WORDS[w].padEnd(24)} ${[...at, all].map(x => x.toFixed(1).padStart(8)).join('')}`); }
  for (const w of ['dust reads', 'steps in regions', 'list entries', 'crafted capsules', 'glow terms', 'starlight steps']) { const m = [...ids].sort((a, b) => v[b * N + I[w]] - v[a * N + I[w]])[0]; out.push(`most ${w}: ${v[m * N + I[w]]} at ${m % width},${Math.floor(m / width)} (mean ${(ids.reduce((a, i) => a + v[i * N + I[w]], 0) / ids.length).toFixed(1)})`); }
  out.push('ten dearest rays by steps:'); for (const i of top.slice(0, 10)) out.push(`  ${i % width},${Math.floor(i / width)} ${KERNELS[v[i * N]]}: ${show([...v.subarray(i * N, i * N + N)])}`);
  const rows = Array.from({ length: height >> 1 }, (_, r) => { const own = ids.filter(i => Math.floor(i / width / 2) === r); return [2 * r, own.length ? Math.max(...own.map(steps)) : 0, own.reduce((a, i) => a + steps(i), 0)]; }).sort((a, b) => b[1] - a[1]);
  out.push(`rows with the longest ray (first row, its most steps, all steps of the pair): ${rows.slice(0, 8).map(r => r.join('/')).join('  ')}`); return out.join('\n') + '\n';
}
const read = dir => readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => { const about = JSON.parse(readFileSync(join(dir, f), 'utf8')); return report(basename(f, '.json'), { ...about, data: new Uint8Array(readFileSync(join(dir, f.replace('.json', '.u32')))) }); }).join('\n');

if (args[0] === 'report') { for (const d of args.slice(1)) console.log(read(d)); process.exit(0); }
const scenes = opt('--scenes', 'face,inside,nebula,edge,dust').split(','), move = opt('--move', 'slow'), frame = +opt('--frame', 30), [W, H] = opt('--size', '756x473').split('x').map(Number), settings = JSON.parse(opt('--set', '{}')), settleMs = +opt('--settle', 240) * 1000, out = resolve(opt('--out', join(tmpdir(), 'ray-cost'))); if (args.length) throw Error(`not understood: ${args.join(' ')}`);
if (W > 2 * ACROSS || H > 2 * DOWN) throw Error(`the counts have room for ${2 * ACROSS} x ${2 * DOWN} pixels`);
const { build } = await import('vite'), { chromium } = await import('@playwright/test'), { softBrowser } = await import('../soft-browser.mjs');
const tmp = mkdtempSync(join(tmpdir(), 'ray-cost-')), dist = join(tmp, 'dist'); mkdirSync(out, { recursive: true }); let browser, server, failed = 0;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png' };
try {
  say('build');
  await build({ root: HERE, configFile: false, envFile: false, logLevel: 'error', cacheDir: join(tmp, 'vite'), publicDir: join(PKG, 'public'), plugins: [rayHook()], worker: { format: 'es' }, define: { __ALMAGEST_VERSION__: '"measure"', __ALMAGEST_BUILD_SOURCE__: '{"mode":"build","commit":null,"dirty":null}' },
    resolve: { alias: [{ find: /^\/@measure\//, replacement: `${join(PKG, 'src/measure')}/` }, { find: /^@engine\//, replacement: `${realpathSync(join(PKG, 'src'))}/` }] }, build: { target: 'es2022', outDir: dist, minify: false, rollupOptions: { input: join(HERE, 'ray-cost.html') } } });
  server = createServer((q, a) => { const f = join(dist, decodeURIComponent((q.url ?? '/').split('?')[0])); if (!f.startsWith(dist) || !extname(f) || !existsSync(f)) { a.writeHead(404).end(); return; } a.writeHead(200, { 'Content-Type': TYPES[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f)); });
  await new Promise((yes, no) => server.once('error', no).listen(0, '127.0.0.1', yes));
  browser = await softBrowser(chromium); const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }); page.setDefaultTimeout(0);
  page.on('pageerror', e => say('page:', e.message.slice(0, 500))); page.on('console', m => { if (m.type() === 'error') say('page:', m.text().slice(0, 500)); });
  await page.addInitScript(pageHook); await page.addInitScript(() => { const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 ? 36e5 : ms, ...a); });
  await page.goto(`http://127.0.0.1:${server.address().port}/ray-cost.html`); await page.waitForFunction(() => window.rayCost); say('open'); await page.evaluate(([w, h, s]) => window.rayCost.open(w, h, s), [W, H, settings]);
  for (const id of scenes) { say(id); const r = await page.evaluate(a => window.rayCost.view(...a), [id, move, frame, N * PLACES, ACROSS, settleMs]); if (r.why) { failed++; say(`${id}: ${r.why}`); continue; }
    const { data, ...about } = r; writeFileSync(join(out, `${id}.u32`), Buffer.from(data, 'base64')); writeFileSync(join(out, `${id}.json`), JSON.stringify({ ...about, move, frame, settings, words: WORDS })); if (r.settled === null) say(`${id}: did not settle in time`); }
} finally { await browser?.close().catch(() => {}); server?.close(); rmSync(tmp, { recursive: true, force: true }); }
const all = read(out); writeFileSync(join(out, 'report.txt'), all); console.log(all); process.exit(failed ? 1 : 0);
