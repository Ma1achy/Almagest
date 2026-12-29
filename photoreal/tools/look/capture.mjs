// Pictures and linear band images of fixed views, through the headless session:
//   node tools/look/capture.mjs OUTPUT_DIR jobs.json
// A job: {id, preset?, view? (a flight of tests/motion-paths.ts, at `pose`, 26), camera?, params?, obs?, width?, height?, dpr?, settle?,
//   shots?: [{id, look?, survey?, press?, obs?}], time?: [shots to time], clip?: [shots to film along the flight], poses?: [linear images along the flight], linear?: [[band, band, band], ...], root? (another checkout)}.
// Linear images are written as planar float32, nMgy per pixel after the telescope: ID.BAND.f32.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [out, jobFile] = process.argv.slice(2);
if (!jobFile) throw Error('usage: capture.mjs OUTPUT_DIR jobs.json');
mkdirSync(out, { recursive: true });
const here = fileURLToPath(new URL('../..', import.meta.url));
const servers = new Map();
async function serve(root) {
  if (servers.has(root)) return servers.get(root).resolvedUrls.local[0];
  const server = await createServer({
    root, configFile: false, envFile: false, cacheDir: join(process.env.TMPDIR ?? out, 'vite-colour-' + process.pid + '-' + servers.size),
    define: { __ROSSE_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error',
  });
  servers.set(root, server);
  await server.listen();
  return server.resolvedUrls.local[0];
}
const ready = (page) => page.waitForFunction(() => {
  // The march averages 16 phases on a still: a partial mean is softer.
  const ok = globalThis.__vtReady !== false && globalThis.__dustFieldReady !== false && window.__galaxySession.telemetry()?.dustAccumulating === false, now = performance.now();
  if (!ok) globalThis.__readySince = 0;
  else globalThis.__readySince ||= now;
  return ok && now - globalThis.__readySince > 1500;
}, null, { timeout: 90000, polling: 250 }).catch(() => console.log('not ready'));
let browser, bad = 0;
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
  for (const job of JSON.parse(readFileSync(jobFile, 'utf8'))) {
    const page = await browser.newPage({ viewport: { width: job.width ?? 1512, height: job.height ?? 945 }, deviceScaleFactor: job.dpr ?? 1 });
    const t0 = Date.now();
    page.on('pageerror', (e) => console.error(job.id, e.message));
    page.on('console', (m) => { if (m.text().startsWith('SHOT')) console.log(job.id, m.text()); if (['error', 'warning'].includes(m.type()) && !m.text().includes('404')) console.error(job.id, m.text().slice(0, 1200)); });
    try {
      await page.goto(await serve(job.root ? resolve(job.root) : here) + 'headless.html');
      await page.waitForFunction(() => window.__galaxySession, null, { timeout: 120000 });
      await page.evaluate(async (j) => {
        const s = window.__galaxySession;
        const m = j.view && await import('/tests/motion-paths.ts');
        s.setScene({ preset: j.preset ?? (j.view?.startsWith('triple') ? 'spiral' : j.view === 'antennae_merger' ? 'antennae_merger' : 'milky_way') });
        s.setInstrument({ obs: { freezeDetectorNoise: true } });
        if (j.view?.startsWith('triple')) s.setScene({ params: { placements: m.placements } });
        if (m) {
          s.setCamera(m.origin(j.view, s.state().params));
          window.__origin = structuredClone(s.state().camera);
          s.setCamera(m.trajectory(j.view, structuredClone(s.state().camera))[j.pose ?? 26].pose);
        }
        if (j.camera) s.setCamera(j.camera);
        if (j.params) s.setScene({ params: j.params });
        if (j.obs) s.setInstrument({ obs: j.obs });
        const dpr = devicePixelRatio;
        s.setCamera({ width: innerWidth * dpr, height: innerHeight * dpr });
        window.__ideal = structuredClone(s.state().obs);
        // Setting a distance places the camera again: every shot restores the pose.
        window.__pose = structuredClone(s.state().camera);
      }, job);
      await ready(page);
      // Rest-frame filters at the same angular scale: a fixed narrow band would miss a redshifted line.
      if (job.linear) await page.evaluate(() => window.__galaxySession.setInstrument({ obs: { ...window.__ideal,
        distanceMpc: window.__ideal.distanceMpc / (1 + window.__ideal.redshiftZ) ** 2, redshiftZ: 0 } }));
      if (job.linear) await page.evaluate(() => window.__galaxySession.setCamera(window.__pose));
      for (const pose of job.poses ?? [null]) for (const bands of job.linear ?? []) {
        if (pose !== null) await page.evaluate(async ([j, n]) => { const m = await import('/tests/motion-paths.ts'), s = window.__galaxySession, c = m.trajectory(j.view, structuredClone(window.__origin))[n].pose; s.setCamera({ ...c, width: innerWidth * devicePixelRatio, height: innerHeight * devicePixelRatio }); }, [job, pose]);
        const tag = pose === null ? '' : '@' + pose;
        const r = await page.evaluate((bandIds) => window.__galaxySession.readback({ stage: 'optics', bandIds }), bands);
        const [, h, w] = r.shape, buf = Buffer.from(r.b64, 'base64');
        bands.forEach((b, i) => writeFileSync(join(out, `${job.id}${tag}.${b}.f32`), buf.subarray(i * w * h * 4, (i + 1) * w * h * 4)));
        writeFileSync(join(out, `${job.id}${tag}.json`), JSON.stringify({ w, h, pixelScaleArcsec: r.pixelScaleArcsec }));
      }
      for (const shot of job.shots ?? []) {
        await page.evaluate(async (x) => {
          const s = window.__galaxySession;
          if (x.survey) s.setInstrument({ surveyPreset: x.survey });
          else s.setInstrument({ obs: { pressProcessing: undefined, tonemapMode: undefined, stackCount: undefined, look: undefined, ...window.__ideal } });
          if (x.look) { const g = await import('/src/graph/observe.ts'), o = {}; g.installLook(o, x.look); s.setInstrument({ obs: o }); }
          if (x.press) { const p = await import('/src/graph/press.ts'), o = {}; p.installRelease(o, x.survey); s.setInstrument({ obs: { surveyStretch: true, ...o } }); }
          if (x.obs) s.setInstrument({ obs: x.obs });
          s.setCamera(window.__pose);
          const { currentGraph } = await import('/src/graph/observe.ts'); console.log('SHOT ' + x.id + ' = ' + currentGraph(s.state().obs).device.name);
        }, shot);
        await page.waitForTimeout(800);
        await ready(page);
        await page.waitForTimeout(job.settle ?? 1000);
        await ready(page);
        await page.screenshot({ path: join(out, `${job.id}-${shot.id}.png`) });
      }
      // A flight at true speed, sampled 15 times a second from the canvas: shows exposure pumping.
      for (const shot of job.clip ?? []) {
        const shots = await page.evaluate(async ([j, x]) => {
          const m = await import('/tests/motion-paths.ts'), g = await import('/src/graph/observe.ts'), s = window.__galaxySession, o = {};
          s.setInstrument({ obs: { look: undefined, ...window.__ideal } });
          if (x.look) { g.installLook(o, x.look); s.setInstrument({ obs: o }); }
          const path = m.trajectory(j.view, structuredClone(window.__origin)), size = { width: innerWidth * devicePixelRatio, height: innerHeight * devicePixelRatio };
          const canvas = document.getElementById('galaxy-canvas'), frames = [], raf = () => new Promise((r) => requestAnimationFrame(r));
          s.setCamera({ ...path[0].pose, ...size });
          for (let i = 0; i < 240; i++) await raf();
          const start = performance.now(), end = path.findIndex((p) => p.hold);
          let next = 0;
          for (;;) {
            const i = Math.floor((performance.now() - start) * .06);
            if (i >= end) break;
            s.setCamera({ ...path[i].pose, ...size });
            await raf();
            if (i >= next) { frames.push(createImageBitmap(canvas, { resizeWidth: 1008, resizeHeight: 630 })); next = i + 4; }
          }
          const out = [];
          for (const f of await Promise.all(frames)) {
            const c = new OffscreenCanvas(1008, 630); c.getContext('2d').drawImage(f, 0, 0); f.close();
            const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: .93 })).arrayBuffer());
            let t = ''; for (let k = 0; k < b.length; k += 8192) t += String.fromCharCode(...b.subarray(k, k + 8192));
            out.push(btoa(t));
          }
          return out;
        }, [job, shot]);
        shots.forEach((b, i) => writeFileSync(join(out, `${job.id}-${shot.id}-${String(i).padStart(3, '0')}.jpg`), Buffer.from(b, 'base64')));
        console.log('CLIP', job.id, shot.id, shots.length, 'frames');
      }
      // GPU time of the display passes with the camera turning, one block per shot, repeated.
      for (let rep = 0; rep < (job.time ? 3 : 0); rep++) for (const shot of job.time) {
        const row = await page.evaluate(async (x) => {
          const s = window.__galaxySession, look = [], compose = [], total = [];
          s.setInstrument({ obs: { look: undefined, ...window.__ideal, ...x.obs } });
          if (x.look) { const g = await import('/src/graph/observe.ts'), o = {}; g.installLook(o, x.look); s.setInstrument({ obs: o }); }
          s.setCamera(window.__pose);
          for (let i = 0; i < 150; i++) {
            s.setCamera({ azDeg: window.__pose.azDeg + .02*i });
            await new Promise((r) => requestAnimationFrame(r));
            const g = s.telemetry()?.gpuPasses;
            if (i < 40 || !g) continue;
            look.push(g.subpasses.lookMs ?? 0); compose.push(g.subpasses.composeSkyMs ?? 0); total.push(g.totalPassesMs ?? 0);
          }
          const mid = (v) => +v.sort((a, b) => a-b)[v.length >> 1]?.toFixed(3);
          return { id: x.id, frames: look.length, look: mid(look), compose: mid(compose), total: mid(total) };
        }, shot);
        console.log('TIME', job.id, JSON.stringify(row));
      }
      console.log(job.id, 'done', ((Date.now() - t0) / 1000).toFixed(0) + ' s');
    } catch (e) { bad++; console.log(job.id, 'FAILED', e.message.slice(0, 1200)); } finally { await page.close(); }
  }
} finally {
  await browser?.close();
  for (const s of servers.values()) await s.close();
}
process.exit(bad ? 1 : 0);
