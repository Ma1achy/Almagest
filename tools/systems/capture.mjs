// Star systems from seeds in the real engine, without a page: SOFT=1 node tools/systems/capture.mjs OUTPUT_DIR jobs.json
// A job: {id, seed, spec? (mass, age, metals, stars), edits? (as in the link), most?, days? (of the clock), at? (id of a body), radii? (from its middle), side? (degrees from its sun's direction),
//   star? ([l, b]: a star of the galaxy that way from the Sun, picked by the first such job with gap or world; needs STARS=1), gap? (pc before it), world? (beside a planet of it),
//   wait? (ms more, for a scene whose exposure or telescope pattern still settles), scene? (instead of a seed: a ready scene of the interface by its id; bent?: changes to what bends its light), suns? (instead of a seed: the built-in system from this pose of tests/body/poses.ts), hash? (also the SHA-256 of the linear light),
//   disc? (id of a disc in src/ui/places.ts, from its own place), cells?, packets?,
//   up? (degrees over its orbit), fov?, look? (id of another body to look at), from? (m on the system's axes, with look), obs?, read? (an expression for the line printed)}.
// The galaxy's march takes many minutes to compile in software: unless WHOLE=1 its long shaders get an empty body, and the galaxy next to no stars: the sky is black. STARS=1: its stars, without glow and dust.
// READY=ms: how long to wait for a picture to settle, 400000 where it is not said; a galaxy seen by direction takes software half an hour.
// All jobs share one page, so the shaders are made once. Prints a JSON line a job.
import { chromium } from '@playwright/test';
import { createServer, transformWithEsbuild } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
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
  // And the galaxy itself is thinned to nearly nothing, for its hundred thousand splats take software 40 s a frame.
  if (process.env.WHOLE !== '1' && process.env.STARS !== '1') await page.addInitScript(() => { globalThis.__beforeFrames = s => s.setScene({ params: { scaffoldOnly: true, enableCameraStars: false, enablePopulationStars: false, nStellar: 500, nDustEmit: 0, dust: 0, bulge: 0 } }); });
  // SAY=1: what it is busy with, every 10 s.
  await page.addInitScript(() => { const D = GPUDevice.prototype, busy = globalThis.__busy = new Map(); for (const n of ['createComputePipelineAsync', 'createRenderPipelineAsync']) { const f = D[n]; D[n] = function (d) { const k = `${d.label} ${d.compute?.entryPoint ?? ''}`, p = f.call(this, d); busy.set(k, performance.now()); p.catch(() => {}).finally(() => { (globalThis.__took ??= []).push([k, Math.round(performance.now() - busy.get(k))]); busy.delete(k); }); return p; }; } });
  // SAY=2: also how long each submission holds the card, by the passes in it.
  if (process.env.SAY === '2') await page.addInitScript(() => { const E = GPUCommandEncoder.prototype, Q = GPUQueue.prototype, names = new WeakMap(), of = new WeakMap(), slow = globalThis.__slow = []; for (const n of ['beginComputePass', 'beginRenderPass']) { const f = E[n]; E[n] = function (d) { (names.get(this) ?? names.set(this, []).get(this)).push(d?.label ?? '?'); return f.call(this, d); }; }
    const fin = E.finish; E.finish = function (d) { const b = fin.call(this, d); of.set(b, names.get(this) ?? []); return b; }; const sub = Q.submit; let last = Promise.resolve(); Q.submit = function (l) { const r = sub.call(this, l), what = [...l].flatMap(b => of.get(b) ?? []), before = last; last = this.onSubmittedWorkDone().then(async () => { const now = performance.now(), from = await before; const ms = now - Math.max(from ?? 0, t0); if (ms > 700) slow.push([[...new Set(what)].slice(0, 6).join(','), Math.round(ms)]); return now; }).catch(() => 0); const t0 = performance.now(); return r; }; });
  const say = process.env.SAY && setInterval(() => page.evaluate(() => { const s = window.__galaxySession, t = s?.telemetry(); return { busy: [...globalThis.__busy.keys()], took: (globalThis.__took ?? []).splice(0).filter(x => x[1] > 3000), frames: s?.renderer.gpu.frames, vt: globalThis.__vtReady, field: globalThis.__dustFieldReady, land: globalThis.__landReady, adding: t?.dustAccumulating, optics: t?.opticsPending, empty: globalThis.__empty?.length, slow: globalThis.__slow?.splice(0) }; }).then(x => console.log(Math.round((Date.now() - began) / 1000), JSON.stringify(x)), () => {}), 10000);
  await page.goto(server.resolvedUrls.local[0] + 'headless.html?submitBudgetMs=50&scenario=milky_way', { timeout: 120000 });
  await page.waitForFunction(() => window.__galaxySession, null, { timeout: 180000 });
  const ready = () => page.waitForFunction(whole => { const s = window.__galaxySession, t = s.telemetry(), now = performance.now(), f = s.renderer.gpu.frames;
    const ok = !s.renderer.resources?.body?.partsWaited && (!globalThis.__scene || s.renderer.resources?.body?.scene === globalThis.__scene) && globalThis.__landReady !== false && f >= globalThis.__from + 1 && (!whole || globalThis.__vtReady !== false && globalThis.__dustFieldReady !== false && t?.dustAccumulating === false && !t.opticsPending);
    if (!ok) globalThis.__since = 0; else globalThis.__since ||= now; return ok && now - globalThis.__since > (whole ? 1500 : 200); }, process.env.WHOLE === '1', { timeout: Number(process.env.READY ?? 400000), polling: 250 });
  for (const job of JSON.parse(readFileSync(jobFile, 'utf8'))) {
    const t0 = Date.now(); let note = '';
    try {
      const info = await page.evaluate(async j => {
        const s = window.__galaxySession, get = p => import(p), [m, b, f, u, c, o, e, r] = await Promise.all(['/src/universe/systems/make.ts', '/src/photometric/body/system.ts', '/src/photometric/scene/frames.ts', '/src/photometric/scene/units.ts', '/src/universe/clock.ts', '/tests/body/poses.ts', '/src/universe/systems/edit.ts', '/src/photometric/milky-way.ts'].map(x => get(x).catch(() => null)));
        s.setInstrument({ obs: { freezeDetectorNoise: true, ...j.obs } });
        // On the road to a star of the galaxy: from the Sun's place first, then `gap` pc before it, then beside a world of its system.
        if (j.star) {
          const { sunPose, MILKY_WAY_KPC_PER_UNIT: k } = r, H = s.starSystem; globalThis.__scene = null; globalThis.__from = s.renderer.gpu.frames;
          if (j.gap === undefined && !j.world) { H.close(); s.setCamera({ ...s.state().camera, ...sunPose(...j.star, 40), width: innerWidth, height: innerHeight }); return { from: 'the Sun' }; }
          if (!globalThis.__star) { globalThis.__star = H.starAt(innerWidth / 2, innerHeight / 2, innerHeight / 3); if (!globalThis.__star) throw Error('no star ahead'); H.open(H.ofStar(globalThis.__star)); }
          const t = globalThis.__star, sys = H.system, way = r.galacticDirection(...j.star), add = (a, x, q = 1) => a.map((v, i) => v + q * x[i]); let eye, look, up = [0, 0, 1], fov = j.fov ?? 40;
          if (j.world) { const ps = sys.bodies.filter(q => q.kind === 'planet'), id = (ps.find(q => q.make === 'sea') ?? ps.find(q => q.make === 'rock') ?? ps[0]).id, w = H.ball(id), sun = H.balls()[0], to = o.unit(add(sun.position, w.position, -1)), side = o.unit(o.cross([0, 0, 1], to)); eye = add(w.position, o.unit(add(to, side, .9)), (j.radii ?? 5) * w.radiusM); look = add(w.position, eye, -1); }
          else { eye = way.map(v => -v * j.gap * 3.0856775814913673e16); look = way; }
          // As the interface's flight sets it: the camera first, and the system answers.
          const p = o.place({ frame: H.frame, spheres: [], time: 0n }, k, eye, look, up, fov);
          s.setCamera({ ...s.state().camera, ...p, focalLength_mm: undefined, freeZeroGFly: true, width: innerWidth, height: innerHeight }); H.update();
          return { star: { light: t.light, age: t.age, pc: t.distance * k * 1000 }, seed: sys.spec.seed, bodies: sys.bodies.length, shown: H.inPicture };
        }
        // One of the interface's ready scenes, from where it is first seen (src/ui/places.ts); needs WHOLE=1 for a galaxy behind it.
        if (j.scene) {
          const { PLACES } = await get('/src/ui/places.ts'), H = s.starSystem, place = PLACES.find(q => q.id === j.scene); if (!place) throw Error(`no scene ${j.scene}`);
          H.open({ ...place.system, ...(j.bent ? { bent: { ...place.system.bent, ...j.bent } } : {}) }); const at = H.scene.look; if (!at) throw Error('that scene says nothing of where one stands');
          const p = o.place({ frame: H.frame, spheres: [], time: 0n }, r.MILKY_WAY_KPC_PER_UNIT, at.eye, at.fwd, at.up, j.fov ?? at.fov); globalThis.__from = s.renderer.gpu.frames;
          s.setCamera({ ...s.state().camera, ...p, focalLength_mm: undefined, freeZeroGFly: true, width: innerWidth, height: innerHeight }); H.update(); globalThis.__scene = H.scene; return { scene: place.name, sphere: H.scene.spheres.length };
        }
        if (j.suns) {
          const [y, U] = await Promise.all(['/src/photometric/body/scene.ts', '/src/photometric/scene/units.ts'].map(get)), scene = y.twoSuns(); s.setBodies(scene); globalThis.__scene = scene; globalThis.__from = s.renderer.gpu.frames;
          s.setCamera({ ...s.state().camera, ...o.poses(scene, U.galaxyScale(s.state().params))[j.suns], width: innerWidth, height: innerHeight }); return { suns: j.suns };
        }
        // A disc in which planets form from its own place in the list of scenes; `cells`, `packets`: a smaller grid and less light than the kept pictures have.
        if (j.disc) {
          const [P, R, M, V] = await Promise.all(['/src/ui/places.ts', '/src/photometric/body/birth/record.ts', '/src/photometric/body/birth/made.ts', '/src/photometric/scene/units.ts'].map(get)), p = P.DISC_PLACES.find(x => x.id === j.disc), k = V.galaxyScale(s.state().params);
          if (j.cells) { Object.assign(R.CELLS, { whole: j.cells, first: j.cells }); for (const x in R.OWN_SHAPE) delete R.OWN_SHAPE[x]; Object.assign(M.PACKETS, { whole: j.packets ?? 2e5, first: j.packets ?? 2e5 }); }
          const sys = m.makeSystem(p.system), frame = b.systemFrame(sys, f.sceneFrame(k), p.system.at), scene = b.placed(sys, frame, 0n, null), a = scene.spheres[0].birth.axes, on = v => [0, 1, 2].map(i => v[0] * a[i] + v[1] * a[3 + i] + v[2] * a[6 + i]), { eye, look, up, fov } = p.view;
          s.setBodies(scene); globalThis.__scene = scene; globalThis.__from = s.renderer.gpu.frames;
          s.setCamera({ ...s.state().camera, ...o.place(scene, k, on(eye.map(x => x * 149597870700)), on(look.map((x, i) => x - eye[i])), on(up), 2 * Math.atan(Math.tan(fov * Math.PI / 360) / 1.6) * 180 / Math.PI), focalLength_mm: undefined, width: innerWidth, height: innerHeight }); return { disc: j.disc };
        }
        if (j.seed === undefined) { globalThis.__scene = null; globalThis.__from = s.renderer.gpu.frames; s.setBodies(null); return null; }
        let sys = m.makeSystem({ seed: j.seed, mass: 1, age: 4.6, metals: 0, ...j.spec }); if (j.edits) sys = e.edited(sys, j.edits);
        const k = u.galaxyScale(s.state().params), frame = b.systemFrame(sys, f.sceneFrame(k), j.place ?? [r.SUN_POSITION[0] + 2e-4, r.SUN_POSITION[1] + 1e-4, r.SUN_POSITION[2] + 1e-4]), time = c.steps(86400 * (j.days ?? 0));
        const all = b.placed(sys, frame, time, null, 32), full = id => { const x = all.spheres.find(q => q.id === id) ?? b.placed({ ...sys, bodies: sys.bodies.filter(q => q.kind === 'star' || q.id === id || sys.bodies.some(z => z.id === id && z.about === q.id)) }, frame, time, null, 32).spheres.find(q => q.id === id); if (!x) throw Error('no ' + id); return x; };
        const add = (a, x, t = 1) => a.map((v, i) => v + t * x[i]), unit = o.unit, sun = all.spheres[0]; let eye, look, up = [0, 0, 1];
        if (j.at) {
          const w = full(j.at), to = j.at === sun.id ? [1, 0, 0] : unit(add(sun.position, w.position, -1)), pole = j.flat ? [0, 0, 1] : j.at === sun.id ? b.outward(sys)([0, 0, 1]) : w.spin.pole, side = unit(o.cross(pole, to)), a = (j.side ?? 40) * Math.PI / 180, h = (j.up ?? 12) * Math.PI / 180, north = unit(o.cross(to, side));
          const dir = add(add(to.map(x => x * Math.cos(a) * Math.cos(h)), side, Math.sin(a) * Math.cos(h)), north, Math.sin(h));
          eye = add(w.position, dir, (j.radii ?? 5) * w.radiusM); look = add(w.position, eye, -1); up = pole;
        } else eye = j.from;
        if (j.look) look = add(full(j.look).position, eye, -1);
        const scene = b.placed(sys, frame, time, eye, j.most ?? 16);
        s.setBodies(scene); globalThis.__scene = scene; globalThis.__sys = sys; globalThis.__from = s.renderer.gpu.frames;
        s.setCamera({ ...s.state().camera, ...o.place(scene, k, eye, look, up, j.fov ?? 30), focalLength_mm: undefined, width: innerWidth, height: innerHeight });
        return { bodies: scene.spheres.length, land: scene.spheres.filter(x => x.land).map(x => x.id), of: sys.bodies.length };
      }, job);
      await ready().catch(() => { note = 'not ready'; }); if (job.wait) await page.waitForTimeout(job.wait);
      writeFileSync(join(out, `${job.id}.png`), Buffer.from(await page.evaluate(async () => { await window.__galaxySession.picture(); const p = await globalThis.__offscreen.readOffscreen(document.getElementById('galaxy-canvas')), to = new OffscreenCanvas(p.width, p.height); to.getContext('2d').putImageData(new ImageData(p.data, p.width, p.height), 0, 0); const b = new Uint8Array(await (await to.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(t); }), 'base64'));
      console.log(JSON.stringify({ id: job.id, ...info, note, s: Math.round((Date.now() - t0) / 1000), ...job.hash && { linear: createHash('sha256').update(Buffer.from(await page.evaluate(async () => (await window.__galaxySession.readback({ stage: 'scene' })).b64), 'base64')).digest('hex').slice(0, 24) }, ...job.read && { read: await page.evaluate(job.read) } }));
    } catch (e) { bad++; console.log(job.id, 'FAILED', e.message.slice(0, 1500)); }
  }
  clearInterval(say);
} finally { await browser.close(); await server.close(); }
console.log(`done in ${Math.round((Date.now() - began) / 1000)} s, ${bad} faults`);
process.exit(bad ? 1 : 0);
