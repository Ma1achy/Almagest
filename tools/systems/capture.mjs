// Star systems from seeds in the real engine, without a page: SOFT=1 node tools/systems/capture.mjs OUTPUT_DIR jobs.json
// A job: {id, seed, spec? (mass, age, metals, stars), edits? (as in the link), most?, days? (of the clock), at? (id of a body), radii? (from its middle), side? (degrees from its sun's direction),
//   up? (degrees over its orbit), fov?, look? (id of another body to look at), from? (m on the system's axes, with look), obs?, wait? (s for land), read? (an expression for the line printed)}.
// The galaxy's march takes many minutes to compile in software: unless WHOLE=1 its long shaders get an empty body, so the sky shows stars but no glow or dust.
// All jobs share one page, so the shaders are made once. Prints a JSON line a job.
import { chromium } from '@playwright/test';
import { createServer, transformWithEsbuild } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freePort } from '../free-port.mjs';
import { handMarch } from '../gpu-safe/hook.mjs';
import { wgslSkeleton } from '../wgsl-skeleton.mjs';
import { openBrowser } from '../soft-browser.mjs';

const [out, jobFile, size = '640x400'] = process.argv.slice(2), [width, height] = size.split('x').map(Number);
if (!jobFile) throw Error('usage: capture.mjs OUTPUT_DIR jobs.json [WIDTHxHEIGHT]');
mkdirSync(out, { recursive: true });
const server = await createServer({ root: process.env.ROOT ?? fileURLToPath(new URL('../..', import.meta.url)), configFile: false, envFile: false, plugins: [handMarch()], cacheDir: join(out, `vite-${process.pid}`),
  define: { __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) }, server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await openBrowser(chromium), began = Date.now();
let bad = 0;
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('pageerror', e => { bad++; console.error('page', e.message); });
  page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('404')) { if (m.type() === 'error') bad++; console.error(m.text().slice(0, 1500)); } });
  // Without a chip the first frame on a canvas loses the device: it goes into a texture (src/measure/offscreen.ts).
  const own = fileURLToPath(new URL('../../src/measure/offscreen.ts', import.meta.url)), { code } = await transformWithEsbuild(readFileSync(own, 'utf8'), own, { format: 'iife', globalName: '__offscreen', sourcemap: false });
  await page.addInitScript(`${code}\nglobalThis.__offscreen = __offscreen; __offscreen.drawOffscreen();`);
  if (process.env.WHOLE !== '1') await page.addInitScript(`(() => { const skeleton = ${wgslSkeleton.toString()}, D = GPUDevice.prototype, make = D.createShaderModule, sources = new WeakMap();
    D.createShaderModule = function (d) { const m = make.call(this, d); sources.set(m, d.code); return m; };
    for (const name of ['createComputePipeline', 'createComputePipelineAsync']) { const real = D[name]; D[name] = function (d) {
      const source = sources.get(d.compute.module), entry = d.compute.entryPoint ?? /@compute[\\s\\S]*?fn\\s+(\\w+)/.exec(source)?.[1], s = d.layout !== 'auto' || /^starlight|^layer front/.test(d.label ?? '') ? skeleton(source, entry) : null;
      if (s && s.calls > 6000 && !/^body trace/.test(d.label ?? '')) { (globalThis.__empty ??= []).push(d.label + ' ' + entry); d = { label: d.label, layout: d.layout, compute: { ...d.compute, module: make.call(this, { code: s.code }), entryPoint: entry } }; }
      return real.call(this, d); }; } })()`);
  await page.addInitScript(() => { const wait = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 ? 1e6 : ms, ...a); });
  await page.goto(server.resolvedUrls.local[0] + 'headless.html?submitBudgetMs=50&scenario=milky_way', { timeout: 120000 });
  await page.waitForFunction(() => window.__galaxySession, null, { timeout: 180000 });
  const ready = () => page.waitForFunction(() => { const s = window.__galaxySession, t = s.telemetry(), now = performance.now();
    const ok = !s.renderer.resources?.body?.ringsWaited && globalThis.__vtReady !== false && globalThis.__dustFieldReady !== false && globalThis.__landReady !== false && t?.dustAccumulating === false && !t.opticsPending;
    if (!ok) globalThis.__since = 0; else globalThis.__since ||= now; return ok && now - globalThis.__since > 1500; }, null, { timeout: 400000, polling: 250 });
  for (const job of JSON.parse(readFileSync(jobFile, 'utf8'))) {
    const t0 = Date.now(); let note = '';
    try {
      const info = await page.evaluate(async j => {
        const s = window.__galaxySession, get = p => import(p), [m, b, f, u, c, o, e, r] = await Promise.all(['/src/universe/systems/make.ts', '/src/photometric/body/system.ts', '/src/photometric/scene/frames.ts', '/src/photometric/scene/units.ts', '/src/universe/clock.ts', '/tests/body/poses.ts', '/src/universe/systems/edit.ts', '/src/photometric/milky-way.ts'].map(x => get(x).catch(() => null)));
        s.setInstrument({ obs: { freezeDetectorNoise: true, ...j.obs } });
        if (j.seed === undefined) { globalThis.__scene = null; s.setBodies(null); return null; }
        let sys = m.makeSystem({ seed: j.seed, mass: 1, age: 4.6, metals: 0, ...j.spec }); if (j.edits) sys = e.edited(sys, j.edits);
        const k = u.galaxyScale(s.state().params), frame = b.systemFrame(sys, f.sceneFrame(k), j.place ?? [r.SUN_POSITION[0] + 2e-4, r.SUN_POSITION[1] + 1e-4, r.SUN_POSITION[2] + 1e-4]), time = c.steps(86400 * (j.days ?? 0));
        const all = b.placed(sys, frame, time, null, 32), full = id => { const x = all.spheres.find(q => q.id === id) ?? b.placed({ ...sys, bodies: sys.bodies.filter(q => q.kind === 'star' || q.id === id || sys.bodies.some(z => z.id === id && z.about === q.id)) }, frame, time, null, 32).spheres.find(q => q.id === id); if (!x) throw Error('no ' + id); return x; };
        const add = (a, x, t = 1) => a.map((v, i) => v + t * x[i]), unit = o.unit, sun = all.spheres[0]; let eye, look, up = [0, 0, 1];
        if (j.at) {
          const w = full(j.at), to = j.at === sun.id ? [1, 0, 0] : unit(add(sun.position, w.position, -1)), pole = j.pole ? w.spin.pole : [0, 0, 1], side = unit(o.cross(pole, to)), a = (j.side ?? 40) * Math.PI / 180, h = (j.up ?? 12) * Math.PI / 180, north = unit(o.cross(to, side));
          const dir = add(add(to.map(x => x * Math.cos(a) * Math.cos(h)), side, Math.sin(a) * Math.cos(h)), north, Math.sin(h));
          eye = add(w.position, dir, (j.radii ?? 5) * w.radiusM); look = add(w.position, eye, -1); up = pole;
        } else eye = j.from;
        if (j.look) look = add(full(j.look).position, eye, -1);
        const scene = b.placed(sys, frame, time, eye, j.most ?? 16);
        s.setBodies(scene); globalThis.__scene = scene; globalThis.__sys = sys;
        s.setCamera({ ...s.state().camera, ...o.place(scene, k, eye, look, up, j.fov ?? 30), focalLength_mm: undefined, width: innerWidth, height: innerHeight });
        return { bodies: scene.spheres.length, land: scene.spheres.filter(x => x.land).map(x => x.id), of: sys.bodies.length };
      }, job);
      await ready().catch(() => { note = 'not ready'; });
      writeFileSync(join(out, `${job.id}.png`), Buffer.from(await page.evaluate(async () => { await window.__galaxySession.picture(); const p = await globalThis.__offscreen.readOffscreen(document.getElementById('galaxy-canvas')), to = new OffscreenCanvas(p.width, p.height); to.getContext('2d').putImageData(new ImageData(p.data, p.width, p.height), 0, 0); const b = new Uint8Array(await (await to.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(t); }), 'base64'));
      console.log(JSON.stringify({ id: job.id, ...info, note, s: Math.round((Date.now() - t0) / 1000), ...job.read && { read: await page.evaluate(job.read) } }));
    } catch (e) { bad++; console.log(job.id, 'FAILED', e.message.slice(0, 1500)); }
  }
} finally { await browser.close(); await server.close(); }
console.log(`done in ${Math.round((Date.now() - began) / 1000)} s, ${bad} faults`);
process.exit(bad ? 1 : 0);
