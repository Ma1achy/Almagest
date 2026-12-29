#!/usr/bin/env node
// Uses the engine for a long time as a restless person would, and says whether it stayed up (docs/graphics-errors.md).
//
//   node tools/measure/soak.mjs [--minutes 20] [--size 1512x945] [--seed 1] [--errors] [--out FILE.jsonl] [--root DIR]
//
// It flies, turns, changes presets and settings, resizes, hides and shows the tab, and stands by a planet, in an order that follows
// from the seed. Every line of the file is one step: what was done, frames, devices, rebuilds, refused and dropped work, passes left
// out, tracked graphics memory, script memory. It fails when a device was made twice, anything was refused, or the engine stands still
// at the end.
//
// --trace FILE: a processor profile of the page's main thread from the first byte on, 90 s, with a list of what held it over 50 ms.
//
// --errors: a refused pass, an exception in a pass, too little memory and a lost device are mixed in. Then it fails when a device was
// made for anything but the losses, or the engine is not running at the end.
//
// It draws with the processor. --chip takes the graphics chip through the guard, paced, at a quarter of 3024 x 1890 and for at most 5
// minutes with the start: every piece of work goes alone, and one of over 400 ms of its own or a lost device ends the run (tools/gpu-safe/guard.mjs).
// Needs GPU_STOP_FILE and GPU_LANE. A paced page replays its commands later, outside the engine's error scopes, so a refused pass is
// not among the errors there. The faults come first, a lost device before all, so that everything else runs after a recovery.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer, transformWithEsbuild } from 'vite';
import { freePort } from '../free-port.mjs';
import { STOPPED, buildId, guardPage, mayStart } from '../gpu-safe/guard.mjs';
import { handMarch } from '../gpu-safe/hook.mjs';
import { outerLimit } from './limit.mjs';
import { chipBrowser, softBrowser } from '../soft-browser.mjs';

/** Long stretches of the main thread, each with the functions that filled it (own files only, outermost first), from a processor profile. */
function explain({ nodes, samples, timeDeltas, startTime }, tasks) {
  const by = new Map(nodes.map(n => [n.id, n])), up = new Map(); for (const n of nodes) for (const c of n.children ?? []) up.set(c, n.id);
  const name = n => `${n.callFrame.functionName || '(anonymous)'} ${n.callFrame.url.split('?')[0].split('/').slice(-2).join('/')}:${n.callFrame.lineNumber + 1}`, idle = n => ['(idle)', '(program)', '(root)'].includes(n.callFrame.functionName);
  let t = 0, run = null; const runs = [], self = new Map(), total = new Map();
  samples.forEach((id, i) => { const d = timeDeltas[i] / 1000, n = by.get(id); t += d; if (idle(n)) { if (run && t - run.last > 5) { runs.push(run); run = null; } return; }
    run ??= { from: t - d, last: t, of: new Map() }; run.last = t; self.set(name(n), (self.get(name(n)) ?? 0) + d); const seen = new Set(); for (let k = id; k; k = up.get(k)) { const m = by.get(k); if (idle(m)) break; const w = name(m); if (seen.has(w)) continue; seen.add(w); run.of.set(w, (run.of.get(w) ?? 0) + d); total.set(w, (total.get(w) ?? 0) + d); } });
  if (run) runs.push(run); const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([w, ms]) => `    ${ms.toFixed(0).padStart(6)} ms  ${w}`).join('\n');
  return ['busy stretches of the main thread over 50 ms, longest first (time from the start of the profile)', ...runs.filter(r => r.last - r.from > 50).sort((a, b) => (b.last - b.from) - (a.last - a.from)).slice(0, 14).map(r => `  at ${(r.from / 1000).toFixed(2)} s, ${(r.last - r.from).toFixed(0)} ms\n${top(r.of, 7)}`),
    'most time in itself', top(self, 25), 'most time with what it calls', top(total, 40), 'single calls to the graphics over 20 ms (page time)', ...tasks.filter(x => x[2]).sort((a, b) => b[1] - a[1]).slice(0, 25).map(x => `    ${x[1].toFixed(0).padStart(6)} ms  at ${(x[0] / 1000).toFixed(2)} s  ${x[2]}`)].join('\n');
}

const args = process.argv.slice(2), flag = n => { const i = args.indexOf(n); return i >= 0 && !!args.splice(i, 1); }, opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args.splice(i, 2)[1]; };
const here = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), root = resolve(opt('--root', here)), chip = flag('--chip'), errors = flag('--errors'), minutes = Math.min(+opt('--minutes', chip ? 3 : 20), chip ? 4 : Infinity), seed = +opt('--seed', 1), out = opt('--out', null), trace = opt('--trace', null);
const [W, H] = opt('--size', chip ? '756x472' : '160x96').split('x').map(Number); if (args.length) throw Error(`not understood: ${args.join(' ')}`);
if (chip && W * H > 756 * 473) throw Error('on the chip a quarter of the size, 756x472, is the most'); if (chip) mayStart();
let x = seed >>> 0 || 1; const random = () => ((x = Math.imul(x ^ x >>> 15, 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 2 ** 32), pick = list => list[Math.floor(random() * list.length)];
const server = await createServer({ root, configFile: join(root, 'vite.config.ts'), envFile: false, plugins: chip ? [handMarch()] : [], logLevel: 'error', cacheDir: join(tmpdir(), `vite-soak-${process.pid}`), server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false } });
await server.listen(); const browser = await (chip ? chipBrowser : softBrowser)(chromium); let bad = [];
const close = async () => { await browser.close().catch(() => {}); await server.close(); }; const began = Date.now(); if (chip) outerLimit(5, { close }); for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => void close().finally(() => process.exit(143)));
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } }), said = []; page.setDefaultTimeout(0);
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|^GPU (PING|STALL|CLOCK) /.test(m.text())) said.push(m.text().slice(0, 1500)); }); page.on('pageerror', e => said.push(`page: ${e.stack ?? e.message}`.slice(0, 1500)));
  const guard = chip ? await guardPage(page, { job: `soak ${W}x${H} seed ${seed}${errors ? ' errors' : ''}`, build: buildId(join(root, 'src')), probing: .25, own: errors, end: () => { void close().finally(() => process.exit(STOPPED)); } }) : null;
  if (!chip) {
    // Without a chip the first frame shown on a canvas loses the device, and starting takes minutes.
    const own = 'src/measure/offscreen.ts', { code } = await transformWithEsbuild(readFileSync(join(here, own), 'utf8'), own, { format: 'iife', globalName: '__offscreen', sourcemap: false });
    await page.addInitScript(`${code}\n__offscreen.drawOffscreen();`);
    await page.addInitScript(() => { const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 || ms === 60000 ? 9e5 : ms, ...a); });
  }
  // A pass is known by the label the pass graph gives it. `__spoil` breaks the ones that begin with it.
  await page.addInitScript(() => {
    globalThis.__spoil = { refuse: null, throw: null };
    const spoilt = (begin, on, d) => { const s = globalThis.__spoil, l = d?.label ?? ''; if (s.throw && l.startsWith(s.throw)) throw TypeError('spoilt on purpose'); const p = begin.call(on, d); if (s.refuse && l.startsWith(s.refuse)) p.dispatchWorkgroups(1); return p; };
    // Paced, the page gets an encoder of the guard's, which later sends its commands through a real one: only the page's is broken.
    if (globalThis.paced?.on) { const D = GPUDevice.prototype, make = D.createCommandEncoder; D.createCommandEncoder = function (d) { const e = make.call(this, d), begin = e.beginComputePass; e.beginComputePass = d => spoilt(begin, e, d); return e; }; }
    else { const E = GPUCommandEncoder.prototype, begin = E.beginComputePass; E.beginComputePass = function (d) { return spoilt(begin, this, d); }; }
  });
  let endTrace = async () => {};
  if (trace) {
    const cdp = await page.context().newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start'); const from = Date.now();
    await page.addInitScript(() => { globalThis.__tasks = []; new PerformanceObserver(l => { for (const e of l.getEntries()) globalThis.__tasks.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true });
      for (const [P, n] of [[GPUDevice, 'createComputePipeline'], [GPUDevice, 'createRenderPipeline'], [GPUDevice, 'createShaderModule'], [GPUQueue, 'submit'], [GPUQueue, 'writeBuffer'], [GPUQueue, 'writeTexture']]) { const f = P.prototype[n]; P.prototype[n] = function (...a) { const t = performance.now(), r = f.apply(this, a), d = performance.now() - t; if (d > 20) globalThis.__tasks.push([t, d, `${n} ${a[0]?.label ?? ''} ${a[0]?.compute?.entryPoint ?? ''}`]); return r; }; } });
    let over = false; endTrace = async () => { if (over) return; over = true; const { profile } = await cdp.send('Profiler.stop'), tasks = await page.evaluate(() => globalThis.__tasks); writeFileSync(trace, JSON.stringify({ profile, tasks, from, seconds: (Date.now() - from) / 1000 })); console.log(explain(profile, tasks)); };
  }
  const t0 = Date.now(), at = () => Math.round((Date.now() - t0) / 100) / 10;
  await page.goto(`${server.resolvedUrls.local[0]}headless.html`); await page.waitForFunction(() => window.__galaxySession);
  const read = () => page.evaluate(() => { const g = window.__galaxySession.renderer.gpu, f = g.faults, m = g.memory?.snapshot(); return { frames: g.frames, state: g.engine?.state ?? g.phase, text: g.engine?.text ?? '', phase: g.phase, tier: g.lease?.tier ?? null, area: g.safeArea, devices: g.devices ?? null, generation: g.generation, rebuilds: g.rebuilds ?? 0, reliefs: g.reliefs ?? 0, refused: f?.refused ?? 0, dropped: f?.dropped ?? 0, out: f?.passesOut ?? [], gpuMB: Math.round((m?.liveBytes ?? 0) / 1e6), peakMB: Math.round((m?.peakBytes ?? 0) / 1e6), heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6) }; });
  const note = async what => { const r = { at: at(), what, ...await read(), said: said.splice(0) }; if (out) appendFileSync(out, JSON.stringify(r) + '\n'); console.log(JSON.stringify(r).slice(0, 700)); return r; };
  if (out) writeFileSync(out, '');
  const frames = async (n, limitMs) => { const from = (await read()).frames, end = Date.now() + limitMs; while (Date.now() < end) { const r = await read(); if (r.frames < from || r.frames >= from + n) return true; await page.evaluate(() => window.__galaxySession.renderer.gpu.onOpticsReady?.()); await page.waitForTimeout(chip ? 50 : 300); } return false; };
  const slow = chip ? 60000 : 900000, most = chip ? .5 : 1; if (!await frames(1, chip ? 120000 : slow)) throw Error('no first frame'); let losses = 0; await note('first frame');
  // Loading single files from vite is part of these times and not of the published page's: count from the last script.
  console.log('start, ms from the opening of the page:', JSON.stringify(await page.evaluate(() => ({ 'last script loaded': Math.round(Math.max(...performance.getEntriesByType('resource').filter(r => /\.(m?js|ts)(\?|$)/.test(r.name) && r.startTime < (performance.getEntriesByName('engine: adapter')[0]?.startTime ?? 1e9)).map(r => r.responseEnd))), ...Object.fromEntries(performance.getEntriesByType('mark').filter(m => m.name.startsWith('engine: ')).map(m => [m.name.slice(8), Math.round(m.startTime)])) }))));
  const set = s => page.evaluate(s => { const g = window.__galaxySession; if (s.scene) g.setScene(s.scene); if (s.camera) g.setCamera(s.camera); if (s.obs) g.setInstrument({ obs: s.obs }); }, s);
  const steps = {
    turn: () => set({ camera: { azDeg: random() * 360, inclDeg: random() * 90 } }), zoom: () => set({ camera: { zoom: .2 * 40 ** random() } }),
    fly: async () => { for (let i = 0; i < (chip ? 120 : 4); i++) { await set({ camera: { azDeg: i * 1.5, zoom: 1 + i / 30 } }); await page.waitForTimeout(16); } },
    preset: () => set({ scene: { preset: pick(['spiral', 'barred', 'edge_on', 'milky_way', 'antennae_merger']) } }),
    presets: async () => { for (const preset of ['barred', 'spiral', 'edge_on', 'spiral']) { await set({ scene: { preset } }); await page.waitForTimeout(30); } },
    setting: () => set({ obs: pick([{ enableDust: false }, { enableDust: true }, { exposureScale: .5 + random() }, { filmDevice: 'portra_lab' }, { filmDevice: 'telescope' }]) }),
    resize: async () => { for (let i = 0; i < 8; i++) { await page.setViewportSize({ width: Math.round(W * (.5 + most * random())), height: Math.round(H * (.5 + most * random())) }); await page.waitForTimeout(chip ? 30 : 100); } await page.setViewportSize({ width: W, height: H }); },
    hide: async () => { await page.evaluate(() => dispatchEvent(new Event('pagehide'))); const a = (await read()).frames; await page.waitForTimeout(1500); const b = (await read()).frames; if (b > a + 2) bad.push(`${b - a} frames while hidden`); await page.evaluate(() => dispatchEvent(new Event('pageshow'))); },
    planet: async () => { await page.evaluate(async () => { const [t, b, u] = await Promise.all(['/tests/body/poses.ts', '/src/photometric/body/scene.ts', '/src/photometric/scene/units.ts'].map(f => import(f))), g = window.__galaxySession, scene = b.twoSuns(); g.setBodies(scene); g.setCamera(t.poses(scene, u.galaxyScale(g.state().params)).near); }); await frames(3, slow); await page.evaluate(() => window.__galaxySession.setBodies(null)); await set({ scene: { preset: 'spiral' } }); },
  };
  const spoilt = {
    refuse: async () => { const pass = pick(['cull-count', 'dust-volume', 'raster-tiles', 'scene', 'auto-exposure']); await page.evaluate(p => { globalThis.__spoil.refuse = p; }, pass); await set({ camera: { azDeg: random() * 360 } }); await frames(6, slow); const r = await note(`refused ${pass}`); if (!r.out.includes(pass)) bad.push(`${pass} was refused and not left out`); await page.evaluate(() => { globalThis.__spoil.refuse = null; }); await set({ obs: { exposureScale: .5 + random() } }); await frames(3, slow); if ((await read()).out.length) bad.push(`${pass} did not come back`); },
    throw: async () => { const pass = pick(['cull-count', 'prefix-tiles', 'scene']); await page.evaluate(p => { globalThis.__spoil.throw = p; }, pass); await set({ camera: { azDeg: random() * 360 } }); await frames(4, slow); await note(`error in ${pass}`); await page.evaluate(() => { globalThis.__spoil.throw = null; }); await set({ obs: { exposureScale: .5 + random() } }); },
    memory: () => page.evaluate(() => window.__galaxySession.renderer.gpu.inject('oom')),
    lose: async () => {
      losses++; await page.evaluate(async () => { await globalThis.paced?.idle?.(); }); const was = await read(), from = Date.now(), took = () => ((Date.now() - from) / 1000).toFixed(1);
      await page.evaluate(() => window.__galaxySession.renderer.gpu.inject('destroy')); await page.waitForFunction(n => { const g = window.__galaxySession.renderer.gpu; return g.phase === 'ready' && g.generation > n; }, was.generation, { timeout: 120000 }); const ready = took();
      const drew = await page.waitForFunction(({ frames, devices }) => { const g = window.__galaxySession.renderer.gpu; return g.phase === 'ready' && (g.frames > frames || g.frames > 0 && g.frames < frames); }, was, { timeout: 120000 }).then(() => took(), () => null);
      console.log(`device lost on purpose: a new one after ${ready} s, ${drew ? `drawn again after ${drew} s` : 'NOT drawn again in two minutes'}`); if (!drew) bad.push('no picture after a lost device');
    },
  };
  const kinds = [...Object.entries(steps), ...(errors ? Object.entries(spoilt).filter(([n]) => !chip || n !== 'refuse') : [])], end = Math.min(Date.now() + minutes * 60000, chip ? began + 4.2 * 60000 : Infinity); let round = [], before = await read();
  while (Date.now() < end) {
    if (trace && Date.now() - t0 > 90000) await endTrace();
    if (!round.length) { round = [...kinds].sort(() => random() - .5); if (errors) round.sort((a, b) => (a[0] in spoilt ? a[0] === 'lose' ? 2 : 1 : 0) - (b[0] in spoilt ? b[0] === 'lose' ? 2 : 1 : 0)); } const [name, go] = round.pop(); await go(); const moved = await frames(3, slow), r = await note(name);
    if (!moved) { bad.push(`no frame came after '${name}'`); break; }
    if (!errors && r.said.length) bad.push(`'${name}': ${r.said[0]}`);
  }
  await endTrace(); const r = await note('end'); await guard?.finish();
  if (r.phase !== 'ready' || r.state !== 'running') bad.push(`the engine is ${r.state}: ${r.text}`);
  if (r.devices !== null && r.devices !== before.devices + losses) bad.push(`${r.devices - before.devices} devices were made for ${losses} losses`);
  if (!errors && (r.refused || r.dropped || r.rebuilds)) bad.push(`refused ${r.refused}, dropped ${r.dropped}, rebuilt ${r.rebuilds}`);
  if (r.tier && !errors) bad.push(`quality tier ${r.tier}`);
} catch (e) { bad.push(e.stack ?? String(e)); } finally { await close(); }
console.log(bad.length ? `FAILED\n${[...new Set(bad)].join('\n')}` : 'ok'); process.exit(bad.length ? 1 : 0);
