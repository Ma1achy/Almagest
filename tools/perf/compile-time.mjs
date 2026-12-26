// How long the graphics driver takes to make a trace of the spheres: node tools/perf/compile-time.mjs [--limit seconds] [--out file] living living+thingsun ...
// A name is a set of parts (src/photometric/body/parts.ts), 'bare' the trace without any, or @file a text of one's own. Only createComputePipelineAsync is timed: nothing is
// bound and nothing submitted. Each set has a browser and a profile of its own, and its text differs from every other one's by a number that changes nothing, because the
// system keeps compiled shaders too. Beside each a small known shader is timed: what that takes tells how loaded the machine is. `metal`: characters of the text the driver gets.
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { chipBrowser } from '../soft-browser.mjs';

const args = process.argv.slice(2), take = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args.splice(i, 2)[1]; };
const limit = 1e3 * Number(take('--limit', 300)), out = take('--out', ''), root = resolve(import.meta.dirname, '../..');
const dir = mkdtempSync(join(tmpdir(), 'compile-time-'));
const server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', cacheDir: join(dir, 'vite'), server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const small = salt => `@group(0) @binding(0) var<storage, read_write> v: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { var a = v[g.x]; for (var i = 0u; i < 24u; i++) { a = sin(a * ${salt} + cos(a.yzwx)) + sqrt(abs(a.zwxy)) * exp(-a); } v[g.x] = a; }`;
try {
  const { bodyTraceCode } = await server.ssrLoadModule('/src/photometric/body/pass.ts'), { parts } = await server.ssrLoadModule('/tests/unit/engine/trace-parts.ts'), { fumePart } = await server.ssrLoadModule('/src/photometric/body/fume.ts');
  const text = name => {
    if (name.startsWith('@')) return readFileSync(name.slice(1), 'utf8');
    return bodyTraceCode(name === 'bare' ? [] : name.split('+').map(id => { const p = [...parts, fumePart].find(p => p.id === id); if (!p) throw Error(`No part "${id}"`); return p; }));
  };
  const texts = args.map(name => [name, text(name)]);
  for (const [name, plain] of texts) {
    const salt = (1 + Math.random() * 1e-3).toFixed(7), code = plain.replace(/const EDGE_PX = 2\.5;/, `const EDGE_PX = ${(2.5 * Number(salt)).toFixed(7)};`);
    if (code === plain && !name.startsWith('@')) throw Error('The trace has no EDGE_PX to tell texts apart by');
    const browser = await chipBrowser(chromium, { args: ['--enable-dawn-features=dump_shaders'] });
    try {
      const page = await browser.newPage(), url = 'http://localhost/compile'; let metal = 0;
      page.on('console', m => { const t = m.text(), i = t.indexOf('Dumped generated MSL'); if (i >= 0) metal = Math.max(metal, t.length); });
      await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await page.goto(url);
      const run = page.evaluate(async ({ code, small, entry }) => {
        const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), want = ['maxStorageTexturesPerShaderStage', 'maxStorageBuffersPerShaderStage', 'maxStorageBufferBindingSize', 'maxBufferSize'];
        const device = await a.requestDevice({ requiredFeatures: [...a.features].filter(f => !/^(chromium|dawn)/.test(f)), requiredLimits: Object.fromEntries(want.map(k => [k, a.limits[k]])) });
        const time = async (code, entryPoint) => { const module = device.createShaderModule({ code }), t = performance.now(); await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint } }); return (performance.now() - t) / 1e3; };
        try { const before = await time(small[0], 'main'), s = await time(code, entry); return { small: [before, await time(small[1], 'main')], s }; } catch (e) { return { error: String(e?.message ?? e) }; }
      }, { code, small: [small(salt), small(`${salt}1`)], entry: /@compute[^{]*fn (\w+)/.exec(code)[1] });
      run.catch(() => {});
      let clock; const got = await Promise.race([run, new Promise(r => { clock = setTimeout(() => r({ over: limit / 1e3 }), limit); })]); clearTimeout(clock);
      const line = JSON.stringify({ name, ...got, wgsl: plain.length, metal, at: new Date().toISOString().slice(11, 19) });
      console.log(line); if (out) appendFileSync(out, `${line}\n`);
    } finally { await browser.close(); }
  }
} finally { await server.close(); rmSync(dir, { recursive: true, force: true }); }
