// The star system in the live renderer, through the headless session:
//   node tools/body/capture.mjs OUTPUT_DIR jobs.json
// A job: {id, pose? (tests/body/poses.ts), far? [direction, pc, radii], sun? [l, b], view? (a camera), bodies? (false: none), spheres? {id: patch}, hour? (of the scene), coarse? (only the pages of the whole globe), query? (of the page's address),
//   scout? (this picture has that many times fewer pixels than the next ones: stop if a pass would then take over 100 ms),
//   budget? (the suns' light into and out of the telescope pass, and how it falls off outside a disc),
//   stops? longer or shorter than the exposure the meter chose; then? obs set after it is held (the picture shown first sets it),
//   film? {legs, fps, up, ahead, below, meterAt, from, to, still, settle, lossless, measure}: frames `from` to `to` of the flight of tests/body/poses.ts, as they would be seen at `fps`.
//   Exposure and display levels follow the light, unless `meterAt` holds the exposure of one frame, or `still` the levels too. Without `up` the flight starts by day,
//   sights? [[l, b]] with distances [pc], obs?, params?, preset?, width?, height?, hash? (keeps the linear light), png?, time?: frames, root? (another checkout, without bodies)}.
// Prints one JSON line a job: SHA-256 of the linear light, and median GPU ms of every pass.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [out, jobFile] = process.argv.slice(2);
if (!jobFile) throw Error('usage: capture.mjs OUTPUT_DIR jobs.json');
mkdirSync(out, { recursive: true });
const here = fileURLToPath(new URL('../..', import.meta.url)), servers = new Map();
async function serve(root) {
  if (!servers.has(root)) {
    const server = await createServer({ root, configFile: false, envFile: false, cacheDir: join(out, `vite-${process.pid}-${servers.size}`),
      define: { __ROSSE_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) },
      server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error' });
    await server.listen();
    servers.set(root, server);
  }
  return servers.get(root).resolvedUrls.local[0];
}
const ready = (page) => page.waitForFunction(() => {
  const ok = globalThis.__vtReady !== false && globalThis.__dustFieldReady !== false && globalThis.__landReady !== false && window.__galaxySession.telemetry()?.dustAccumulating === false && !window.__galaxySession.telemetry().opticsPending, now = performance.now();
  if (!ok) globalThis.__readySince = 0; else globalThis.__readySince ||= now;
  return ok && now - globalThis.__readySince > 1500;
}, null, { timeout: 300000, polling: 250 }).catch(() => console.log('not ready'));
let browser, bad = 0;
const lost = (id, text) => {
  console.log(id, 'DEVICE LOST, stopping', text.slice(0, 300));
  browser?.process?.()?.kill('SIGKILL');
  void Promise.race([browser?.close(), new Promise((r) => setTimeout(r, 3000))]).finally(() => process.exit(3));
};
// Milliseconds one submission may take before the run ends. The dust's march is cut to half of it (?submitBudgetMs).
const MOST_MS = Number(process.env.MOST_MS ?? (process.env.SOFTWARE === '1' ? 1e9 : 400)), slow = (id, label, ms) => {
  console.log(id, `STOPPED: '${label}' took ${Math.round(ms)} ms from hand-over to done`);
  browser?.process?.()?.kill('SIGKILL'); setTimeout(() => process.exit(4), 1000);
};
/** In the page: every pass is handed to the graphics card in a command buffer of its own, so that none holds it for a whole frame; the longest of each are kept in __passes. */
function onePassASubmit(most) {
  if (!globalThis.GPUDevice) return;
  const make = GPUDevice.prototype.createCommandEncoder, submit = GPUQueue.prototype.submit, parts = new WeakMap(), passes = globalThis.__passes = {};
  GPUDevice.prototype.createCommandEncoder = function (...a) {
    const device = this, done = []; let inner = make.apply(device, a), label = '', used = false;
    const cut = (next) => { if (used) { done.push([label, inner.finish()]); inner = make.call(device); } label = next; used = true; };
    return new Proxy({}, { get: (_, k) => {
      if (k === 'finish') return (d) => { const last = inner.finish(d); parts.set(last, [...done, [label || 'copies', last]]); return last; };
      const v = Reflect.get(inner, k, inner);
      if (typeof v !== 'function') return v;
      return (...x) => { if (k === 'beginComputePass' || k === 'beginRenderPass') cut(x[0]?.label ?? `${k} ${x[0]?.timestampWrites?.beginningOfPassWriteIndex ?? ''}`); return inner[k](...x); };
    }, set: (_, k, v) => Reflect.set(inner, k, v, inner) });
  };
  let last = 0;
  GPUQueue.prototype.submit = function (list) {
    for (const c of list) for (const [label, one] of parts.get(c) ?? [['?', c]]) {
      submit.call(this, [one]); const at = performance.now();
      void this.onSubmittedWorkDone().then(() => { const now = performance.now(), ms = now - Math.max(at, last); last = now; passes[label] = Math.max(passes[label] ?? 0, ms); if (ms > most) void globalThis.__slowPass(label, ms); }, () => {});
    }
  };
}
const software = process.env.SOFTWARE === '1';
process.on('SIGTERM', () => { void browser?.close(); process.exit(1); });
try {
  browser = await chromium.launch({ channel: 'chrome', args: software
    ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist', '--disable-crash-reporter']
    : ['--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
  for (const job of JSON.parse(readFileSync(jobFile, 'utf8'))) {
    const page = await browser.newPage({ viewport: { width: (job.width ?? 3024) / 2, height: (job.height ?? 1890) / 2 }, deviceScaleFactor: 2 });
    page.on('pageerror', (e) => console.error(job.id, e.message));
    await page.exposeFunction('__slowPass', (label, ms) => slow(job.id, label, ms));
    await page.addInitScript(onePassASubmit, MOST_MS);
    // A lost graphics device ends the whole run at once: another try may take down what others have on the chip.
    page.on('console', (m) => { if (/device lost|is lost|Command buffer failed|GPU Hang|Recovery #/i.test(m.text())) lost(job.id, m.text()); });
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('404')) console.error(job.id, m.text().slice(0, 1500)); });
    try {
      await page.goto(await serve(job.root ? resolve(job.root) : here) + `headless.html${job.query ? job.query + '&' : '?'}submitBudgetMs=50`, { timeout: 120000 });
      await page.waitForFunction(() => window.__galaxySession, null, { timeout: 120000 });
      const at = await page.evaluate(async (j) => {
        const s = window.__galaxySession;
        s.setScene({ preset: j.preset ?? 'milky_way' });
        if (j.params) s.setScene({ params: j.params });
        s.setInstrument({ obs: { freezeDetectorNoise: true, ...j.obs } });
        let info = null;
        if (j.pose || j.far) {
          const [m, b, u] = await Promise.all(['/tests/body/poses.ts', '/src/photometric/body/scene.ts', '/src/photometric/scene/units.ts'].map((x) => import(x)));
          const scene = b.twoSuns(), k = u.galaxyScale(s.state().params);
          for (const sphere of scene.spheres) Object.assign(sphere, j.spheres?.[sphere.id]);
          if (j.detailed !== undefined) scene.detailed = j.detailed;
          if (j.hour) scene.timeS = 3600 * j.hour;
          if (j.bodies !== false) s.setBodies(scene);
          if (j.pose) s.setCamera(m.poses(scene, k)[j.pose]);
          else { const c = structuredClone(s.state().camera); m.distant(c, scene, k, ...j.far); s.setCamera(c); }
          window.__scene = scene; info = s.state().camera.fovYDeg;
        }
        if (j.sun) s.setCamera((await import('/src/photometric/milky-way.ts')).sunPose(...j.sun, 62));
        if (j.view) s.setCamera(j.view);
        s.setCamera({ width: innerWidth * devicePixelRatio, height: innerHeight * devicePixelRatio });
        if (j.pose && j.bodies !== false && !j.film && !j.coarse) {
          const [m, u] = await Promise.all(['/tests/body/poses.ts', '/src/photometric/scene/units.ts'].map((x) => import(x)));
          window.__scene.pages = m.pagesFor(window.__scene, s.state().camera, u.galaxyScale(s.state().params)); s.setBodies(window.__scene);
        }
        return info;
      }, job);
      await ready(page);
      await page.waitForTimeout(job.settle ?? 1200);
      const row = { id: job.id, fov: at };
      if (job.hash) {
        const raw = Buffer.from(await page.evaluate(async (bands) => (await window.__galaxySession.readback({ stage: 'optics', ...bands && { bandIds: bands } })).b64, job.bands), 'base64');
        writeFileSync(join(out, `${job.id}.f32`), raw);
        row.linear = createHash('sha256').update(raw).digest('hex').slice(0, 24);
      }
      // Light of the world's face from `pc` along each [l, b], with dust and without: what the galaxy in front lets through.
      if (job.sights) row.sights = await page.evaluate(async ({ sights, distances }) => {
        const s = window.__galaxySession, [m, u, g] = await Promise.all(['/tests/body/poses.ts', '/src/photometric/scene/units.ts', '/src/photometric/milky-way.ts'].map((x) => import(x)));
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
        const s = window.__galaxySession, [f, p, u, b, n] = await Promise.all(['/src/photometric/body/frame.ts', '/src/photometric/spectra.ts', '/src/photometric/scene/units.ts', '/src/photometric/body/scene.ts', '/src/photometric/scene/frames.ts'].map((x) => import(x)));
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
      if (job.film) {
        // Every frame of the flight through the session, and where double precision puts the planet's edge in the middle column.
        const dir = join(out, job.id); mkdirSync(dir, { recursive: true });
        await page.evaluate(async (f) => {
          const s = window.__galaxySession, [t, u, r, c] = await Promise.all(['/tests/body/poses.ts', '/src/photometric/scene/units.ts', '/src/rosse-core/frames.ts', '/src/rosse-core/camera.ts'].map((x) => import(x)));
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
          if (i < from) continue;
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
          await page.screenshot({ path: join(dir, `${String(i).padStart(5, '0')}.${lossless ? 'png' : 'jpg'}`), ...!lossless && { type: 'jpeg', quality: 92 } });
        }
        writeFileSync(join(dir, 'frames.jsonl'), lines.join('\n'));
        row.film = lines.length;
      }
      row.longest = await page.evaluate(() => Object.fromEntries(Object.entries(globalThis.__passes ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, Math.round(v)])));
      // A small picture goes first: no pass of the full one, but the march that is cut by its own time, may hold the card for more than 100 ms.
      if (job.scout) for (const [label, ms] of Object.entries(row.longest)) if (label !== 'dust march' && ms * job.scout > 100) { console.log(JSON.stringify(row)); throw Error(`STOPPED: '${label}' would take ${ms * job.scout} ms`); }
      row.land = await page.evaluate(() => globalThis.__landMade);
      if (job.png !== false) await page.screenshot({ path: join(out, `${job.id}.png`) });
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
      console.log(JSON.stringify(row));
    } catch (e) { bad++; console.log(job.id, 'FAILED', e.message.slice(0, 1500)); if (/STOPPED/.test(e.message)) break; } finally { await page.close(); }
  }
} finally {
  await browser?.close();
  for (const s of servers.values()) await s.close();
}
process.exit(bad ? 1 : 0);
