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
import { freePort } from '../free-port.mjs';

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
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error',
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
// Runs in the page: copies each canvas texture as its frame is submitted.
function recorder() {
  const configure = GPUCanvasContext.prototype.configure, current = GPUCanvasContext.prototype.getCurrentTexture;
  let device, texture, on = false, every = 0, last = 0, t0 = 0, work = [];
  const rec = window.__recorder = { tag: 0, count: 0, idle: () => device.queue.onSubmittedWorkDone(),
    start(ms) { on = true; every = ms; last = -1e9; t0 = performance.now(); work = []; },
    async stop() { on = false; const all = await Promise.all(work); return { frames: all.map((f) => f.slice(0, 3)), pictures: all.map((f) => f[3]).filter(Boolean) }; } };
  GPUCanvasContext.prototype.configure = function (c) { device = c.device; return configure.call(this, { ...c, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }); };
  // A frame is several submissions: copy once the page's own script has finished with it.
  GPUCanvasContext.prototype.getCurrentTexture = function () {
    const t = current.call(this);
    if (t !== texture) { texture = t; queueMicrotask(() => { texture = undefined; copy(t); }); }
    return t;
  };
  async function read(buffer, w, h, row, keep, at) {
    await buffer.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buffer.getMappedRange()); let sum = 0;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const p = y * row + 4 * x; sum += src[p] + src[p + 1] + src[p + 2]; }
    let picture;
    if (keep) {
      const px = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = y * row + 4 * x, q = 4 * (y * w + x); px[q] = src[p + 2]; px[q + 1] = src[p + 1]; px[q + 2] = src[p]; px[q + 3] = 255; }
      const c = new OffscreenCanvas(w, h); c.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0);
      const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: .93 })).arrayBuffer());
      picture = ''; for (let k = 0; k < b.length; k += 8192) picture += String.fromCharCode(...b.subarray(k, k + 8192));
      picture = btoa(picture);
    }
    buffer.destroy();
    return [...at, sum / (3 * 255 * Math.ceil(w / 2) * Math.ceil(h / 2)), picture];
  }
  function copy(t) {
    rec.count++;
    if (!on) return;
    if (t.format !== 'bgra8unorm') throw Error('recorder expects bgra8unorm, not ' + t.format);
    const row = Math.ceil(t.width / 64) * 256, now = performance.now() - t0;
    const buffer = device.createBuffer({ size: row * t.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: t }, { buffer, bytesPerRow: row }, [t.width, t.height]);
    device.queue.submit([enc.finish()]);
    const keep = now - last >= every;
    if (keep) last = now;
    work.push(read(buffer, t.width, t.height, row, keep, [+now.toFixed(1), rec.tag]));
  };
}
let browser, bad = 0;
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
  for (const job of JSON.parse(readFileSync(jobFile, 'utf8'))) {
    const page = await browser.newPage({ viewport: { width: job.width ?? 1512, height: job.height ?? 945 }, deviceScaleFactor: job.dpr ?? 1 });
    const t0 = Date.now();
    if (job.clip || job.time) await page.addInitScript(recorder);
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
      // A flight at true speed. Every submitted frame is copied from its canvas texture on the GPU, so a frame
      // the page skipped cannot read as black. CLIP.json holds [ms, path index, mean display level] per frame,
      // and beside it what reading the canvas from the page gave: [mean, whether that tick drew a frame].
      for (const shot of job.clip ?? []) {
        const { frames, canvas, pictures, idle } = await page.evaluate(async ([j, x]) => {
          const m = await import('/tests/motion-paths.ts'), g = await import('/src/graph/observe.ts'), s = window.__galaxySession, o = {};
          s.setInstrument({ obs: { look: undefined, ...window.__ideal } });
          if (x.look) { g.installLook(o, x.look); s.setInstrument({ obs: o }); }
          const path = m.trajectory(j.view, structuredClone(window.__origin)), size = { width: innerWidth * devicePixelRatio, height: innerHeight * devicePixelRatio };
          const element = document.getElementById('galaxy-canvas'), raf = () => new Promise((r) => requestAnimationFrame(r)), rec = window.__recorder;
          s.setCamera({ ...path[0].pose, ...size });
          for (let i = 0; i < 240; i++) await raf();
          const start = performance.now(), end = path.findIndex((p) => p.hold) + (j.hold ?? 0), canvas = [];
          rec.start(j.every ?? 66);
          for (;;) {
            const i = Math.floor((performance.now() - start) * .06);
            if (i >= end) break;
            rec.tag = i;
            s.setCamera({ ...path[i].pose, ...size });
            const before = rec.count;
            await raf();
            const drew = rec.count > before;
            canvas.push(createImageBitmap(element, { resizeWidth: 32, resizeHeight: 20 }).then((f) => {
              const c = new OffscreenCanvas(32, 20).getContext('2d'); c.drawImage(f, 0, 0); f.close();
              return [c.getImageData(0, 0, 32, 20).data.reduce((t, v, k) => k % 4 < 3 ? t + v : t, 0) / 1920 / 255, drew];
            }));
          }
          const result = { ...await rec.stop(), canvas: await Promise.all(canvas) };
          // The same page read on a tick that draws nothing, with the last frame still on screen.
          for (let i = 0; i < 300 && s.isRefining !== false; i++) await raf();
          for (let i = 0; i < 90; i++) await raf();
          const before = rec.count; await raf();
          const f = await createImageBitmap(element, { resizeWidth: 32, resizeHeight: 20 }), c = new OffscreenCanvas(32, 20).getContext('2d'); c.drawImage(f, 0, 0);
          result.idle = [Math.max(...c.getImageData(0, 0, 32, 20).data.filter((_, k) => k % 4 < 3)), rec.count > before];
          return result;
        }, [job, shot]);
        const name = join(out, `${job.id}-${shot.id}`);
        pictures.forEach((b, i) => writeFileSync(`${name}-${String(i).padStart(3, '0')}.jpg`, Buffer.from(b, 'base64')));
        writeFileSync(name + '.json', JSON.stringify({ frames, canvas, idle }));
        const black = canvas.filter((c) => c[0] === 0);
        console.log('CLIP', job.id, shot.id, frames.length, 'frames, darkest', Math.min(...frames.map((f) => f[2])).toFixed(4),
          '| page reads', canvas.length, 'black', black.length, 'of them drawn', black.filter((c) => c[1]).length, '| not drawn but lit', canvas.filter((c) => c[0] > 0 && !c[1]).length,
          '| idle tick: page reads max level', idle[0], idle[1] ? 'drawn' : 'not drawn');
        await page.screenshot({ path: name + '-idle.png' });
      }
      // GPU time of the display passes with the camera turning, one block per shot, repeated.
      for (let rep = 0; rep < (job.time ? 3 : 0); rep++) for (const shot of job.time) {
        const row = await page.evaluate(async (x) => {
          const s = window.__galaxySession, look = [], compose = [], total = [], whole = [];
          s.setInstrument({ obs: { look: undefined, ...window.__ideal, ...x.obs } });
          if (x.look) { const g = await import('/src/graph/observe.ts'), o = {}; g.installLook(o, x.look); s.setInstrument({ obs: o }); }
          s.setCamera(window.__pose);
          for (let i = 0; i < 150; i++) {
            // A fly camera ignores the orbit angle: step it sideways instead.
            const at = window.__pose.flyPos;
            s.setCamera(window.__pose.mode === 'fly' ? { flyPos: [at[0], at[1] + 1e-5*i, at[2]] } : { azDeg: window.__pose.azDeg + .02*i });
            const drawn = window.__recorder.count;
            await new Promise((r) => requestAnimationFrame(r));
            const t = performance.now();
            await window.__recorder.idle();
            if (i >= 40 && window.__recorder.count > drawn) whole.push(performance.now() - t);
            const g = s.telemetry()?.gpuPasses;
            if (i < 40 || !g) continue;
            look.push(g.subpasses.lookMs ?? 0); compose.push(g.subpasses.composeSkyMs ?? 0); total.push(g.totalPassesMs ?? 0);
          }
          const mid = (v) => +v.sort((a, b) => a-b)[v.length >> 1]?.toFixed(3);
          return { id: x.id, frames: look.length, look: mid(look), compose: mid(compose), total: mid(total), drawn: whole.length, whole: mid(whole) };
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
