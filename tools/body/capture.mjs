// The star system in the live renderer, through the headless session:
//   node tools/body/capture.mjs OUTPUT_DIR jobs.json
// A job: {id, pose? (tests/body/poses.ts), far? [direction, pc, radii], sun? [l, b], view? (a camera), bodies? (false: none), spheres? {id: patch}, hour? (of the scene), coarse? (only the pages of the whole globe), query? (of the page's address),
//   thing? {kind, scene, over? (parts of the scene, other ones), with? [{kind, scene, at?}] (on the same site), chosen? {kind: settings} (kinds that fill the ground), lift? (m above the ground), round? {heightM, incRad?, craft: 'station' or 'ship'} (on an orbit, the scene's eye beside it), gone? (put and taken away again)}: a scene of src/kinds on that world,
//   alien? {id, cam?, words?, around?, chosen?} (an old alien world at the camera of its old picture: src/makers/alien/places.ts),
//   age? the name of an old cast in its place ('hell-creek'), or 'orbit ' and a moment of the fall ('orbit 3 minutes'), at the camera of its old picture: src/makers/fauna/cast/worlds.ts,
//   init? (a script put in the page before its own), read? (an expression, for the line printed), poll? (one printed every 5 s from the start),
//   Every picture is first drawn at a quarter and half its width, each in a page of its own; the job is refused if a pass would hold the card for over 100 ms at the next size (../gpu-safe).
//   A timed job (time) is not: the same view must have been drawn by another job before it.
//   budget? (the suns' light into and out of the telescope pass, and how it falls off outside a disc),
//   stops? longer or shorter than the exposure the meter chose; then? obs set after it is held (the picture shown first sets it),
//   film? {legs, fps, up, ahead, below, meterAt, from, to, still, settle, lossless, measure}: frames `from` to `to` of the flight of tests/body/poses.ts, as they would be seen at `fps`.
//   Exposure and display levels follow the light, unless `meterAt` holds the exposure of one frame, or `still` the levels too. Without `up` the flight starts by day,
//   clip? {secs, fps}: the frames of a thing's scene from its moment on, its eye going as the old clip's did (KindScene.pan), under the exposure of the first,
//   sights? [[l, b]] with distances [pc], obs?, params?, preset?, width?, height?, hash? (keeps the linear light), png?, time?: frames, root? (another checkout, without bodies)}.
// Prints one JSON line a job: SHA-256 of the linear light, and median GPU ms of every pass.
import { continuity } from './continuity.mjs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { STOPPED, buildId, guardPage, judge, mayStart } from '../gpu-safe/guard.mjs';
import { handMarch } from '../gpu-safe/hook.mjs';
import { fileURLToPath } from 'node:url';
import { flightJob, flightQuery, recordFlight, recordLevels, watchFlight } from '../universe/flight.mjs';
import { freePort } from '../free-port.mjs';
import { openBrowser } from '../soft-browser.mjs';

const [out, jobFile] = process.argv.slice(2);
if (!jobFile) throw Error('usage: capture.mjs OUTPUT_DIR jobs.json');
mkdirSync(out, { recursive: true });
const software = process.env.SOFTWARE === '1';
// The software adapter is no shared chip: a stop file of its own, and whole frames.
if (software) Object.assign(process.env, { GPU_STOP_FILE: join(out, 'stopped'), GPU_WHOLE_FRAMES: '1' });
mayStart();
const here = fileURLToPath(new URL('../..', import.meta.url)), servers = new Map();
async function serve(root) {
  if (!servers.has(root)) {
    const server = await createServer({ root, configFile: false, envFile: false, plugins: [handMarch()], cacheDir: join(out, `vite-${process.pid}-${servers.size}`),
      define: { __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) },
      server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error' });
    await server.listen();
    servers.set(root, server);
  }
  return servers.get(root).resolvedUrls.local[0];
}
const ready = (page) => page.waitForFunction(() => {
  const ok = globalThis.__vtReady !== false && globalThis.__dustFieldReady !== false && globalThis.__landReady !== false && globalThis.__itemsReady !== false && window.__galaxySession.telemetry()?.dustAccumulating === false && !window.__galaxySession.telemetry().opticsPending, now = performance.now();
  if (!ok) globalThis.__readySince = 0; else globalThis.__readySince ||= now;
  return ok && now - globalThis.__readySince > 1500;
}, null, { timeout: 300000, polling: 250 }).catch(() => console.log('not ready'));
let browser, polls, bad = 0, gone = false;
/** What the canvas shows: the paced page keeps it in a texture of its own, so a screenshot would not see it. */
async function shot(page, path, jpeg) {
  if (!await page.evaluate(() => !!globalThis.paced?.pixels)) return page.screenshot({ path, ...jpeg && { type: 'jpeg', quality: 92 } });
  writeFileSync(path, Buffer.from(await page.evaluate(async (type) => {
    const from = document.getElementById('galaxy-canvas'), px = window.__flightPixels ?? await globalThis.paced.pixels(from), to = new OffscreenCanvas(from.width, from.height);
    to.getContext('2d').putImageData(new ImageData(px, from.width, from.height), 0, 0);
    const url = await to.convertToBlob({ type, quality: 0.92 }).then((b) => new Promise((d) => { const f = new FileReader(); f.onload = () => d(f.result); f.readAsDataURL(b); }));
    return url.slice(url.indexOf(',') + 1);
  }, jpeg ? 'image/jpeg' : 'image/png'), 'base64'));
}
process.on('SIGTERM', () => { void browser?.close(); process.exit(1); });
try {
  const input = jobFile === '--universe' ? [flightJob(process.argv.slice(4))]
    : jobFile === '--continuity' ? [{ id: 'continuity', continuity: true, width: 960, height: 600 }]
    : JSON.parse(readFileSync(jobFile, 'utf8'));
  browser = await openBrowser(chromium);
  const jobs = input.flatMap((job) => (job.time || software ? [1] : [0.25, 0.5, 1]).map((size) => ({ job, size })));
  for (const { job, size } of jobs) {
    const root = job.root ? resolve(job.root) : here, [width, height] = [job.width ?? 3024, job.height ?? 1890].map((x) => job.universe || job.levels ? Math.ceil(x * size) : 2 * Math.round(x * size / 2));
    // What is drawn, whatever is read from it.
    const { id, time, png, hash, bands, read, poll, settle, ...drawn } = job, view = `${job.pose ?? (job.far ? 'far' : 'view')} ${createHash('sha256').update(JSON.stringify(Object.entries(drawn).sort())).digest('hex').slice(0, 12)}`;
    const scale = job.universe || job.levels ? 1 : 2;
    const page = await browser.newPage({ viewport: { width: width / scale, height: height / scale }, deviceScaleFactor: scale });
    page.on('pageerror', (e) => console.error(job.id, e.message));
    // Timed jobs send whole frames, and so does the software adapter, which holds nobody up.
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('404')) console.error(job.id, m.text().slice(0, 1500)); });
    // The app gives a graphics device 15 s to start, which the software one does not manage on a busy machine.
    if (software) await page.addInitScript(() => { const wait = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 ? 1e6 : ms, ...a); });
    if (job.init) await page.addInitScript({ path: job.init });
    let guard;
    try {
      guard = await guardPage(page, { lane: 'planet', job: view, build: buildId(join(root, 'src')) + buildId(join(root, 'tests/body')), probing: software || (size < 1 && size), march: !job.universe && job.march !== false,
        pace: !job.time && !software && !(job.universe?.live && size === 1), ...software && { stop: 1e9 } });
      await guard.race((async () => {
      const query = job.universe ? flightQuery(job.universe) : job.query;
      await page.goto(await serve(root) + `headless.html${query ? query + '&' : '?'}submitBudgetMs=50`, { timeout: 120000 });
      await page.waitForFunction(() => window.__galaxySession, null, { timeout: 120000 });
      const debug = async action => {
        const result = await action, sent = await guard.finish();
        if (size < 1) judge(await page.evaluate(() => globalThis.paced.costs()), size, { state: guard });
        console.log(JSON.stringify({ id: job.id, size, result, sent }));
      };
      if (job.universe?.live) return debug(watchFlight(page));
      if (job.universe) return debug(recordFlight(page, width, height, job.universe, size === 1 && out));
      if (job.poll) polls = setInterval(() => page.evaluate(job.poll).then((x) => console.log(job.id, 'so far', JSON.stringify(x)), () => {}), 5000);
      const at = await page.evaluate(async (j) => {
        const s = window.__galaxySession;
        s.setScene({ preset: j.preset ?? 'milky_way' });
        if (j.params) s.setScene({ params: j.params });
        s.setInstrument({ obs: { freezeDetectorNoise: true, ...j.obs } });
        if (j.levels === 'universe' || j.levels === 'galaxies') s.setInstrument({ obs: { enableDeepField: true } });
        let info = null;
        if (j.alien) {
          // An old alien place at the camera of its old picture (src/makers/alien): {id, cam?, words?, around?, chosen? (kinds beside its own things and trees)}.
          const [a, u] = await Promise.all(['/src/makers/alien/worlds.ts', '/src/makers/galaxy/scene/units.ts'].map((x) => import(x))), { chosen, ...view } = j.alien; await (await import('/src/makers/alien/places.ts')).alienSoon(view.id); const scene = a.alienWorld(view);
          s.setBodies(scene); s.setCamera(a.alienCamera(scene, view, u.galaxyScale(s.state().params)));
          if (chosen) s.renderer.things.chosen = chosen;
          window.__scene = scene; info = s.state().camera.fovYDeg;
        } else if (j.age) {
          const [a, u] = await Promise.all(['/src/makers/fauna/cast/worlds.ts', '/src/makers/galaxy/scene/units.ts'].map((x) => import(x))), k = u.galaxyScale(s.state().params), moment = j.age.startsWith('orbit ') && j.age.slice(6); if (j.age.startsWith('ossar')) await (await import('/src/makers/flora/old/town.ts')).townSoon();
          const scene = moment ? a.fallWorld(moment) : a.ageWorld(j.age); s.setBodies(scene); s.setCamera(moment ? a.fallCamera(scene, k) : a.ageCamera(scene, j.age, k));
          window.__scene = scene; info = s.state().camera.fovYDeg;
        } else if (j.system) {
          // A place that opens by name at the camera of its old picture: 'made launch-dawn', a building, a street.
          const [m, l, u] = await Promise.all(['/tests/body/poses.ts', '/src/kinds/planet/living/scenes.ts', '/src/makers/galaxy/scene/units.ts'].map((x) => import(x))), scene = l.systemOf(j.system), v = scene?.look;
          if (!v) throw new Error(`No view named ${j.system}`);
          await (await import('/src/makers/made/core.ts')).madeSoon();
          s.setBodies(scene); s.setCamera(m.place(scene, u.galaxyScale(s.state().params), v.eye, v.fwd, v.up, v.fov));
          window.__scene = scene; info = s.state().camera.fovYDeg;
        } else if (j.pose || j.far || j.thing) {
          const [m, b, u] = await Promise.all(['/tests/body/poses.ts', '/src/engine/body/scene.ts', '/src/makers/galaxy/scene/units.ts'].map((x) => import(x)));
          const scene = j.world ? (await import('/src/kinds/planet/living/example.ts')).livingScene(j.world, j.change) : b.twoSuns(), k = u.galaxyScale(s.state().params);
          for (const sphere of scene.spheres) Object.assign(sphere, j.spheres?.[sphere.id]);
          if (j.detailed !== undefined) scene.detailed = j.detailed;
          if (j.hour) scene.time = (await import('/src/universe/clock.ts')).steps(3600 * j.hour);
          if (j.bodies !== false) s.setBodies(scene);
          // A world with the old ground all over it has no heights until its maker is here.
          if (scene.spheres.some((x) => x.land?.strewn)) await (await import('/src/makers/ground/core.ts')).groundSoon('wide mars');
          if (j.thing) {
            const [t, l, c] = await Promise.all(['/tools/kinds/site.ts', '/src/kinds/index.ts', '/src/kinds/scenes.ts'].map((x) => import(x))), kind = l.KINDS.find((x) => x.id === j.thing.kind);
            { const g = await import('/src/makers/ground/makers.ts'), m = [j.thing.over?.maker, { 'beech-wood': 'valley', 'rock-wall': 'valley' }[j.thing.kind]].filter((x) => g.MAKERS.includes(x)); await Promise.all(m.map((x) => g.makerSoon(x))); }
            if (j.thing.kind === 'made-thing') await (await import('/src/makers/made/core.ts')).madeSoon();
            const shown = { ...(c.SCENES[j.thing.kind].find((x) => x.name === j.thing.scene) ?? c.MORE[j.thing.kind]?.().find((x) => x.name === j.thing.scene)), ...j.thing.over };
            s.setCamera(j.thing.round ? t.onRound(scene, k, kind, shown, s.renderer.things, j.thing.round) : t.onWorld(scene, k, kind, shown, s.renderer.things, 'world', j.thing.lift));
            // Others on the same site, moved by `at`; and kinds that fill the ground by themselves.
            for (const w of j.thing.with ?? []) {
              const other = c.SCENES[w.kind].find((x) => x.name === w.scene), at = w.at ?? [0, 0, 0];
              t.onWorld(scene, k, l.KINDS.find((x) => x.id === w.kind), { ...shown, items: other.items.map((i) => ({ ...i, place: { ...i.place, offset: i.place.offset.map((x, q) => x + at[q]) } })) }, s.renderer.things, 'world', j.thing.lift);
            }
            if (j.clip) {
              // Every camera from the scene's first moment: the site goes on with the ground.
              const n = Math.round(j.clip.secs * j.clip.fps), base = scene.time ?? 0n, { SECOND } = await import('/src/universe/clock.ts'), cams = Array.from({ length: n }, (_, i) => t.onWorld(scene, k, kind, t.panned(shown, i / j.clip.fps), { put() {} }, 'world', j.thing.lift));
              window.__clip = async (i) => {
                scene.time = base + SECOND * BigInt(Math.round(1e6 * i / j.clip.fps)) / 1000000n; s.setBodies(scene); s.setCamera(cams[i]);
                await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
              };
            }
            if (j.thing.chosen) s.renderer.things.chosen = j.thing.chosen;
            if (j.thing.gone) s.renderer.things.drop({ frame: `${scene.frame.id}/world/ground`, level: 0, at: [0, 0, 0] });
          } else if (j.pose) s.setCamera(m.poses(scene, k)[j.pose]);
          else { const c = structuredClone(s.state().camera); m.distant(c, scene, k, ...j.far); s.setCamera(c); }
          window.__scene = scene; info = s.state().camera.fovYDeg;
        }
        if (j.sun) s.setCamera((await import('/src/makers/galaxy/milky-way.ts')).sunPose(...j.sun, 62));
        if (j.view) s.setCamera(j.view);
        s.setCamera({ width: innerWidth * devicePixelRatio, height: innerHeight * devicePixelRatio });
        return info;
      }, job);
      if (job.levels) return debug(recordLevels(page, job, size === 1 && out));
      await ready(page);
      await page.waitForTimeout(job.settle ?? 1200);
      const row = { id: job.id, fov: at }, costs = () => page.evaluate(() => globalThis.paced.costs());
      if (job.continuity) {
        row.issues = await continuity(page, size === 1 ? out : null, shot);
        row.sent = await guard.finish();
        if (size < 1) judge(await costs(), size, { state: guard });
        console.log(JSON.stringify({ ...row, size }));
        return;
      }
      if (size < 1 && !job.film && !job.clip) { row.sent = await guard.finish(); judge(await costs(), size, { state: guard }); console.log(JSON.stringify({ ...row, probe: size })); return; }
      if (job.hash) {
        const raw = Buffer.from(await page.evaluate(async (bands) => (await window.__galaxySession.readback({ stage: 'optics', ...bands && { bandIds: bands } })).b64, job.bands), 'base64');
        writeFileSync(join(out, `${job.id}.f32`), raw);
        row.linear = createHash('sha256').update(raw).digest('hex').slice(0, 24);
      }
      // Light of the world's face from `pc` along each [l, b], with dust and without: what the galaxy in front lets through.
      if (job.sights) row.sights = await page.evaluate(async ({ sights, distances }) => {
        const s = window.__galaxySession, [m, u, g] = await Promise.all(['/tests/body/poses.ts', '/src/makers/galaxy/scene/units.ts', '/src/makers/galaxy/milky-way.ts'].map((x) => import(x)));
        const k = u.galaxyScale(s.state().params), out = [];
        const face = async () => {
          const r = await s.readback({ stage: 'scene' }), v = new Float32Array(Uint8Array.from(atob(r.b64), (c) => c.charCodeAt(0)).buffer), [, h, w] = r.shape;
          return [0, 1, 2].map((c) => { let t = 0; for (let y = -8; y < 8; y++) for (let x = -8; x < 8; x++) t += v[(c * h + (h >> 1) + y) * w + (w >> 1) + x]; return t / 256; });
        };
        for (const [l, b] of sights) for (const pc of distances) {
          const c = structuredClone(s.state().camera);
          m.distant(c, window.__scene, k, g.galacticDirection(l, b), pc, 1.6); s.setCamera(c);
          s.setInstrument({ obs: { enableDust: true } }); const a = await face();
          s.setInstrument({ obs: { enableDust: false } }); const z = await face();
          out.push([l, b, pc, ...a.map((x, i) => +(x / z[i]).toFixed(4)), +z[1].toPrecision(3)]);
        }
        return out;
      }, job);
      // Green light of the frame before and after the telescope, over what the suns send by their temperatures and sizes.
      if (job.budget) row.budget = await page.evaluate(async () => {
        const s = window.__galaxySession, [f, p, u, b, n] = await Promise.all(['/src/engine/body/frame.ts', '/src/makers/galaxy/spectra.ts', '/src/makers/galaxy/scene/units.ts', '/src/engine/body/scene.ts', '/src/universe/scene-frames.ts'].map((x) => import(x)));
        const { camera, obs, params } = s.state(), fr = f.bodyFrame(window.__scene, camera, n.flightFrames(u.galaxyScale(params), b.systemFrames(window.__scene)), { channels: p.channelBands({ ...obs, presentMode: 2 }), z: p.bandRedshift(obs) }), out = {};   // the bands readback uses
        const stars = fr.sourceRow.map((r, k) => ({ sent: fr.sources[k * 8 + 1] * (149597870.7 / Math.hypot(...fr.eyeKm[r])) ** 2, c: fr.eyeKm[r],
          rad: fr.order[r].radiusM / 1e3 / Math.hypot(...fr.eyeKm[r]) }));
        out.sent = stars.map((x) => x.sent);
        for (const stage of ['scene', 'optics']) {
          const r = await s.readback({ stage }), v = new Float32Array(Uint8Array.from(atob(r.b64), (c) => c.charCodeAt(0)).buffer), [, h, w] = r.shape;
          const focal = h / 2 / Math.tan(camera.fovYDeg * Math.PI / 360), g = v.subarray(h * w, 2 * h * w);
          let sum = 0, top = 0; for (const x of g) { sum += x; top = Math.max(top, x); }
          out[stage] = { sum, top, overSent: sum / out.sent.reduce((a, b) => a + b) };
          const k = stars[0], cx = w / 2 - k.c[0] / k.c[2] * focal, cy = h / 2 + k.c[1] / k.c[2] * focal, R = k.rad * focal;
          out[stage].radiusPx = R;
          // Mean of the rings at R + 2, 4, 8 ... pixels, over the brightest pixel.
          out[stage].fall = [2, 4, 8, 16, 32, 64, 128].map((d) => { let t = 0, n = 0; for (let i = 0; i < 720; i++) { const x = Math.round(cx + (R + d) * Math.cos(i / 114.6)), y = Math.round(cy + (R + d) * Math.sin(i / 114.6));
            if (x >= 0 && y >= 0 && x < w && y < h) { t += g[y * w + x]; n++; } } return n ? +(t / n / top).toPrecision(3) : null; });
        }
        return out;
      });
      if (job.then || job.stops) {
        row.exposure = await page.evaluate(async ({ then, stops }) => { const s = window.__galaxySession, e = await s.holdExposure(); s.setInstrument({ obs: { ...then, exposureTimeSec: e[0] * 2 ** (stops ?? 0) } }); return e; }, job);
        await ready(page);
        await page.waitForTimeout(job.settle ?? 1200);
      }
      if (job.clip) {
        const dir = join(out, job.id), n = Math.round(job.clip.secs * job.clip.fps); mkdirSync(dir, { recursive: true });
        row.exposure = await page.evaluate(() => window.__galaxySession.holdExposure());
        await page.evaluate((s) => window.__galaxySession.frameSeconds(s), 1 / job.clip.fps);
        for (let i = 0; i < n; i++) {
          if (size < 1 && i % 20) continue;
          await page.evaluate((i) => window.__clip(i), i); await ready(page);
          if (size === 1) await shot(page, join(dir, `${String(i).padStart(5, '0')}.jpg`), true);
        }
        if (size < 1) { row.sent = await guard.finish(); judge(await costs(), size, { state: guard }); return; }
        row.clip = n;
      }
      if (job.film) {
        // Every frame of the flight through the session, and where double precision puts the planet's edge in the middle column.
        const dir = join(out, job.id); mkdirSync(dir, { recursive: true });
        await page.evaluate(async (f) => {
          const s = window.__galaxySession, [t, u, r, c] = await Promise.all(['/tests/body/poses.ts', '/src/makers/galaxy/scene/units.ts', '/src/core/frames.ts', '/src/core/camera.ts'].map((x) => import(x)));
          const scene = window.__scene, k = u.galaxyScale(s.state().params), sun = t.unit(t.sphere(scene, 'sun a').position.map((x, i) => x - t.sphere(scene, 'world').position[i])), side = t.unit(t.cross([0, 0, 1], sun)), up = f.up ? t.unit(f.up) : t.unit(sun.map((x, i) => x + .7 * side[i])), ahead = f.ahead ?? t.unit(side.map((x, i) => x - .7 * sun[i])), path = t.flight(scene, k, up, f.legs, f.fps), cam = structuredClone(s.state().camera), R = t.sphere(scene, 'world').radiusM;
          Object.assign(cam, { mode: 'fly', fovYDeg: 60, focalLength_mm: undefined, aim: undefined });
          window.__film = async (i) => {
            path.fly(cam, i);
            const eye = r.convert(c.cameraPlace(cam, path.frames()), path.ground()).offset;
            t.turn(cam, t.overHorizon(eye, R, ahead, f.below), path.ground(), path.frames());
            s.setBodies(f.empty ? null : scene);
            s.setCamera(structuredClone(cam));
            await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
            return { h: path.height(i), edge: cam.height / 2 + Math.tan(f.below) * c.cameraFocalPx(s.state().camera), frame: c.cameraPlace(cam, path.frames()).frame.id };
          };
        }, job.film);
        const { from = 0, to = 2 * job.film.legs, meterAt, still, lossless, fps } = job.film, start = async (n) => {
          await page.evaluate(async (n) => { for (let i = 0; i <= n; i++) await window.__film(i); }, n);
          await ready(page);
          await page.waitForTimeout(4500);
        };
        if (meterAt !== undefined) { await start(meterAt); row.exposure = await page.evaluate(() => window.__galaxySession.holdExposure()); }
        if (!still) await start(from);
        await page.evaluate((s) => window.__galaxySession.frameSeconds(s), still ? 0 : 1 / fps);
        const lines = [];
        for (let i = 0; i <= to; i++) {
          const line = JSON.stringify(await page.evaluate((n) => window.__film(n), i));
          if (i < from || size < 1 && (i - from) % 20) continue;
          if (job.film.settle) { await ready(page); await page.waitForTimeout(300); }
          // The light itself: means of a block near each upper corner, before and after the telescope, and what the picture is shown with.
          if (job.film.measure) (row.light ??= []).push([i, ...await page.evaluate(async () => {
            const s = window.__galaxySession, out = [await s.exposure()];
            for (const stage of ['scene', 'optics']) {
              const r = await s.readback({ stage }), v = new Float32Array(Uint8Array.from(atob(r.b64), (c) => c.charCodeAt(0)).buffer), [, h, w] = r.shape;
              out.push([.05, .8].map((x) => { const all = []; for (let y = h * .3 | 0; y < h * .4; y += 2) for (let c = w * x | 0; c < w * (x + .15); c += 2) all.push(v[w * h + y * w + c]); return +all.sort((a, b) => a - b)[all.length >> 1].toPrecision(4); }));
            }
            return out;
          })]);
          lines.push(line);
          if (size < 1) continue;
          await shot(page, join(dir, `${String(i).padStart(5, '0')}.${lossless ? 'png' : 'jpg'}`), !lossless);
        }
        if (size < 1) { row.sent = await guard.finish(); judge(await costs(), size, { state: guard }); return; }
        writeFileSync(join(dir, 'frames.jsonl'), lines.join('\n'));
        row.film = lines.length;
      }
      if (job.read) row.read = await page.evaluate(job.read);
      row.costs = await page.evaluate(() => globalThis.paced?.costs?.().slice(0, 8).map(([n, ms]) => [n, +ms.toFixed(1)]));
      row.land = await page.evaluate(() => globalThis.__landMade);
      if (job.png !== false) await shot(page, join(out, `${job.id}.png`));
      if (job.time) row.ms = await page.evaluate(async (n) => {
        const s = window.__galaxySession, base = structuredClone(s.state().camera), rows = {}, q = base.flyQuat;
        for (let i = 0; i < n; i++) {
          // A slow turn: every pass runs again in every frame.
          const a = 1e-5 * (i + 1), c = Math.cos(a), t = Math.sin(a);
          s.setCamera({ flyQuat: [q[0] * c + q[3] * t, q[1] * c + q[2] * t, q[2] * c - q[1] * t, q[3] * c - q[0] * t] });
          await new Promise((r) => requestAnimationFrame(r));
          const g = s.telemetry()?.gpuPasses;
          if (i < 30 || !g) continue;
          for (const [k, v] of Object.entries({ ...g.subpasses, total: g.totalPassesMs, span: g.gpuSpanMs })) (rows[k] ??= []).push(v);
        }
        s.setCamera(base);
        return Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, [+v.sort((a, b) => a - b)[v.length >> 1].toFixed(3), +v[Math.floor(v.length * .9)].toFixed(3)]]));
      }, job.time);
      row.sent = await guard.finish();
      console.log(JSON.stringify(row));
      })());
    } catch (e) {
      bad++; console.log(job.id, 'FAILED', e.message.slice(0, 1500));
      // Nothing more on this card from here, not even the next picture: others share it.
      gone = size < 1 || /GPU (STOP|PROBE|FAILED)|GPU stopped/.test(e.message);
    } finally { clearInterval(polls); if (!gone) await page.close(); }
    if (gone) break;
  }
} finally {
  await browser?.close();
  for (const s of servers.values()) await s.close();
}
process.exit(gone ? STOPPED : bad ? 1 : 0);
