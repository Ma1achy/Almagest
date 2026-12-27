// Living planets in the real engine, without a page: SOFT=1 node tools/living/capture.mjs OUTPUT_DIR jobs.json [WIDTHxHEIGHT]
// A job: {id, world: 'wet' | 'dry' | 'thick' | 'giant' | null (no system) | 'two-suns' (the built-in one), change? (fields of the record), hours? (of the clock),
//   sun? (degrees of the sun over the horizon at the place below the eye) with north? (degrees towards the pole), or place? [longitude, latitude] on the ground, height (km over the ground there, or over the sea),
//   or old? (a picture of tests/giants/old-camera.ts: its own scene and camera, nothing else asked),
//   or scene (the id of a scene with its own camera: kinds/planet/living/scenes.ts systemOf) instead of world,
//   or small (a scene of the small world: kinds/small/scene-list.ts) with field? (m across), off? (the middle moved aside, in widths) and bare? (its world a plain ball: the sheet alone, much sooner),
//   turn? (degrees from the sun's side), pitch? (degrees up from level; absent: at the ball's middle), fov?, pose? (tests/body/poses.ts, for two-suns), obs?, wait?, read? (an expression for the line printed)}.
// WATCH=1: stays, and does jobs.json again each time it is written, on a page loaded anew; a file `stop` beside it ends that.
// The way of tools/systems/capture.mjs (cloud/port-systems): one page for all jobs; the galaxy's long shaders get empty bodies unless WHOLE=1, so the sky has stars but no glow.
import { chromium } from '@playwright/test';
import { createServer, transformWithEsbuild } from 'vite';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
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
const stamp = () => statSync(jobFile, { throwIfNoEntry: false })?.mtimeMs ?? 0;
try { for (let turn = 0, done = 0; !turn || process.env.WATCH === '1' && !existsSync(join(out, 'stop')); turn++) {
  while (turn && stamp() === done && !existsSync(join(out, 'stop'))) await new Promise(r => setTimeout(r, 400));
  done = stamp(); server.moduleGraph.invalidateAll();
  const loaded = Date.now();
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('pageerror', e => { bad++; console.error('page', e.message, e.stack?.slice(0, 600)); });
  page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('404')) { if (m.type() === 'error') bad++; console.error(m.text().slice(0, 2500)); } });
  // Without a chip the first frame on a canvas loses the device: it goes into a texture (src/app/measure/offscreen.ts).
  const own = fileURLToPath(new URL('../../src/app/measure/offscreen.ts', import.meta.url)), { code } = await transformWithEsbuild(readFileSync(own, 'utf8'), own, { format: 'iife', globalName: '__offscreen', sourcemap: false });
  await page.addInitScript(`${code}\nglobalThis.__offscreen = __offscreen; __offscreen.drawOffscreen();`);
  if (process.env.WHOLE !== '1') await page.addInitScript(`(() => { const skeleton = ${wgslSkeleton.toString()}, D = GPUDevice.prototype, make = D.createShaderModule, sources = new WeakMap();
    D.createShaderModule = function (d) { const m = make.call(this, d); sources.set(m, d.code); return m; };
    for (const name of ['createComputePipeline', 'createComputePipelineAsync']) { const real = D[name]; D[name] = function (d) {
      const source = sources.get(d.compute.module), entry = d.compute.entryPoint ?? /@compute[\\s\\S]*?fn\\s+(\\w+)/.exec(source)?.[1], s = d.layout !== 'auto' || /^starlight|^layer front/.test(d.label ?? '') ? skeleton(source, entry) : null;
      if (s && s.calls > 6000 && !/^body trace|^cloud|^sea/.test(d.label ?? '')) { d = { label: d.label, layout: d.layout, compute: { ...d.compute, module: make.call(this, { code: s.code }), entryPoint: entry } }; }
      return real.call(this, d); }; } })()`);
  await page.addInitScript(() => { const wait = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 ? 1e6 : ms, ...a); });
  await page.goto(server.resolvedUrls.local[0] + 'headless.html?submitBudgetMs=50&scenario=milky_way', { timeout: 120000 });
  await page.waitForFunction(() => window.__galaxySession, null, { timeout: 180000 });
  console.log(`engine up after ${Math.round((Date.now() - loaded) / 1000)} s`);
  const ready = (wait) => page.waitForFunction(() => { const s = window.__galaxySession, t = s.telemetry(), now = performance.now();
    const ok = globalThis.__vtReady !== false && globalThis.__dustFieldReady !== false && globalThis.__landReady !== false && globalThis.__livingReady !== false && globalThis.__smallReady !== false && t?.dustAccumulating === false && !t.opticsPending;
    if (!ok) globalThis.__since = 0; else globalThis.__since ||= now; return ok && now - globalThis.__since > 1500; }, null, { timeout: wait ?? 300000, polling: 250 });
  for (const job of JSON.parse(readFileSync(jobFile, 'utf8'))) {
    const t0 = Date.now(); let note = '';
    try {
      const info = await page.evaluate(async j => {
        const s = window.__galaxySession, [o, b, l, g, u, f, c, cube, relief, frames, noise] = await Promise.all(['/tests/body/poses.ts', '/src/engine/body/scene.ts', '/src/kinds/planet/living/scenes.ts', '/src/kinds/planet/living/relief.ts', '/src/makers/galaxy/scene/units.ts', '/src/universe/scene-frames.ts', '/src/universe/clock.ts', '/src/core/cube.ts', '/src/kinds/planet/land/relief.ts', '/src/core/frames.ts', '/src/makers/land/noise.ts'].map(x => import(x).catch(() => null)));
        const seen = (await import('/src/engine/camera/graph/observe.ts')), seenAs = structuredClone(s.state().obs); (j.look ?? 'eye') && seen.installLook(seenAs, j.look ?? 'eye');
        // um: three wavelengths, red to blue on the screen, in place of the eye's.
        if (j.um) Object.assign(seenAs, { look: undefined, surveyPreset: 'custom_lambda', bandWavelengthsUm: j.um }); else if (seenAs.surveyPreset === 'custom_lambda') seenAs.surveyPreset = 'custom_bands';
        s.setInstrument({ obs: { ...seenAs, freezeDetectorNoise: true, redshiftZ: 0, ...j.obs } });
        if (j.old) { const v = (await import('/tests/giants/old-camera.ts')).oldScene(j.old, innerWidth, innerHeight); s.setBodies(v.scene); s.setCamera({ ...s.state().camera, ...v.camera, width: innerWidth, height: innerHeight, focalLength_mm: undefined }); return { old: j.old }; }
        if (j.scene) {
          const own = l.systemOf(j.scene), k = u.galaxyScale(s.state().params), v = own.look; globalThis.__scene = own; globalThis.__framesAt = s.renderer.gpu.frames;
          s.setBodies(own); s.setCamera({ ...s.state().camera, ...o.place(own, k, v.eye, v.fwd, v.up, j.fov ?? v.fov), width: innerWidth, height: innerHeight, focalLength_mm: undefined }); return { scene: j.scene };
        }
        if (j.small) {
          const { cameraAt, halfOf } = await import('/src/kinds/small/scene-view.ts'), { frameOf } = await import('/src/kinds/small/scene-frame.ts'), { sceneOf } = await import('/src/kinds/small/scene-list.ts'), { smallScene } = await import('/src/session/small-world.ts'), { LADDERS } = await import('/src/kinds/small/ladder.ts'), { poseAt } = await import('/src/kinds/small/way.ts'), { flightFrames } = await import('/src/universe/scene-frames.ts');
          const S = sceneOf(j.small), own = smallScene(S), k = u.galaxyScale(s.state().params), fov = j.fov ?? S.fov; if (j.bare) for (const x of own.spheres) { delete x.planet; delete x.land; delete x.air; } const frames = flightFrames(k, b.systemFrames(own)); globalThis.__scene = own; globalThis.__framesAt = s.renderer.gpu.frames;
          if (!j.look) s.setInstrument({ obs: { look: 'bench' } }); s.setBodies(own); s.setCamera({ ...s.state().camera, ...cameraAt(poseAt(LADDERS[S.thing], j.field ?? S.field, halfOf(innerWidth, innerHeight, fov), j.off), frameOf(own, frames, own.small[0]), frames), fovYDeg: fov, width: innerWidth, height: innerHeight, focalLength_mm: undefined }); return { small: j.small, field: j.field ?? S.field };
        }
        if (!j.world) { s.setBodies(null); return null; }
        const scene = j.world === 'two-suns' ? b.twoSuns() : (await import('/src/kinds/planet/living/example.ts')).livingScene(j.world, j.change), k = u.galaxyScale(s.state().params), sized = { width: innerWidth, height: innerHeight, focalLength_mm: undefined };
        scene.time = c.steps(3600 * (j.hours ?? 0)); globalThis.__scene = scene;
        if (j.pose) { s.setBodies(scene); s.setCamera({ ...s.state().camera, ...o.poses(scene, k)[j.pose], ...sized }); return { pose: j.pose }; }
        // Pages and the slow map made at once, before the first frame: each frame in software costs seconds.
        const pageOf = (await import('/src/kinds/planet/land/page.ts')).makePage, lands = new Map(); s.renderer.resources.body.makePage = q => { const name = JSON.stringify([q.land, q.radiusM]); if (!lands.has(name)) lands.set(name, relief.world(q.land, q.radiusM)); return pageOf(lands.get(name), q.face, q.level, q.i, q.j); };
        globalThis.__framesAt = s.renderer.gpu.frames;
        const w = scene.spheres.find(x => x.id === 'world'), R = w.radiusM, add = (a, x, t = 1) => a.map((v, i) => v + t * x[i]), dot = (a, x) => a.reduce((q, v, i) => q + v * x[i], 0), sun = o.unit(add(scene.spheres[0].position, w.position, -1)), pole = w.spin.pole;
        const solid = b.systemFrames(scene).solid.find(x => x.frame.id.endsWith('/world')), north0 = o.unit(add(pole, sun, -dot(pole, sun))), side = o.unit(o.cross(north0, sun)), rad = Math.PI / 180;
        let up;
        if (j.place) { const [lo, la] = j.place.map(x => x * rad); up = o.unit([...frames.convertVector([Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)], solid.ground, scene.frame)]); }
        else { const h = (90 - (j.sun ?? 40)) * rad, e = (j.north ?? 20) * rad; up = o.unit(add(add(sun.map(x => x * Math.cos(h)), side, Math.sin(h) * Math.cos(e) * (j.west ? -1 : 1)), north0, Math.sin(h) * Math.sin(e))); }
        const down = o.unit([...frames.convertVector(up, scene.frame, solid.ground)]);
        let high = 0; if (w.land && j.height < 60) high = Math.max(0, relief.groundHeight(relief.world(w.land, R), cube.finestLevel(R) - 8)(down));
        // sand: m across the picture. From that place straight down into the sand its own ground makes (kinds/small/ground.ts).
        if (j.sand) {
          const { cameraAt, halfOf } = await import('/src/kinds/small/scene-view.ts'), { frameOf } = await import('/src/kinds/small/scene-frame.ts'), { sandUnder, withSand } = await import('/src/kinds/small/ground.ts'), { ladderOf } = await import('/src/kinds/small/ladder.ts'), { poseAt } = await import('/src/kinds/small/way.ts'), { flightFrames } = await import('/src/universe/scene-frames.ts');
          const h = relief.groundHeight(relief.world(w.land, R), cube.finestLevel(R))(down), t = sandUnder(w, down, h); if (!t) throw new Error(`no sand there, ${h} m`);
          scene.small = withSand(scene.small, t); const fov = j.fov ?? 19.3, fr = flightFrames(k, b.systemFrames(scene)); if (!j.look) s.setInstrument({ obs: { look: 'bench' } }); s.setBodies(scene);
          s.setCamera({ ...s.state().camera, ...cameraAt(poseAt(ladderOf(t), j.sand, halfOf(innerWidth, innerHeight, fov)), frameOf(scene, fr, t), fr), fovYDeg: fov, ...sized }); return { sand: t.name, over: h };
        }
        const eye = add(w.position, up, R + high + j.height * 1e3);
        let look = up.map(x => -x), top = Math.abs(dot(up, pole)) > 0.95 ? side : pole;
        if (j.pitch !== undefined) { const to = o.unit(add(sun, up, -dot(sun, up))), left = o.unit(o.cross(up, to)), a = (j.turn ?? 0) * rad, q = j.pitch * rad, way = add(to.map(x => x * Math.cos(a)), left, Math.sin(a)); look = add(way.map(x => x * Math.cos(q)), up, Math.sin(q)); top = up; }
        s.setBodies(scene);
        s.setCamera({ ...s.state().camera, ...o.place(scene, k, eye, look, top, j.fov ?? 50), ...sized });
        return { ground: Math.round(high), lon: Math.round(Math.atan2(down[1], down[0]) / rad * 10) / 10, lat: Math.round(Math.asin(down[2]) / rad * 10) / 10 };
      }, job);
      await ready(job.wait).catch(() => { note = 'not ready'; });
      writeFileSync(join(out, `${job.id}.png`), Buffer.from(await page.evaluate(async () => { await window.__galaxySession.picture(); const p = await globalThis.__offscreen.readOffscreen(document.getElementById('galaxy-canvas')), to = new OffscreenCanvas(p.width, p.height); to.getContext('2d').putImageData(new ImageData(p.data, p.width, p.height), 0, 0); const b = new Uint8Array(await (await to.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(t); }), 'base64'));
      console.log(JSON.stringify({ id: job.id, ...info, note, s: Math.round((Date.now() - t0) / 1000), frames: await page.evaluate(() => window.__galaxySession.renderer.gpu.frames - (globalThis.__framesAt ?? 0)), land: await page.evaluate(() => globalThis.__landMade), ...job.read && { read: await page.evaluate(job.read) } }));
    } catch (e) { bad++; console.log(job.id, 'FAILED', e.message.slice(0, 1500)); }
  }
  console.log('TURN DONE'); await page.close();
} } finally { await browser.close(); await server.close(); }
console.log(`done in ${Math.round((Date.now() - began) / 1000)} s, ${bad} faults`);
process.exit(bad ? 1 : 0);
