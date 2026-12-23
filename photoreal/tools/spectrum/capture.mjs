// Pictures of the running renderer at any wavelength, through the headless session:
//   node tools/spectrum/capture.mjs OUTPUT_DIR jobs.json
// A job: {id, preset?, params?, camera?, survey?, obs?, bands?: [{um, width?} x3], query?, width?, height?, dpr?, time? (GPU and main-thread ms while moving), move? (a second picture, ID-moving, taken in flight), root? (another checkout),
//   patch? ([[file ending, old text, new text]]: a trial of a change to a source file, for timings)}.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freePort } from '../free-port.mjs';

const [out, jobFile] = process.argv.slice(2);
if (!jobFile) throw Error('usage: capture.mjs OUTPUT_DIR jobs.json');
// Times from a busy machine mean nothing: leave before opening a browser, and again before each timed job.
const busy = () => {
  const load = loadavg()[0];
  if (load < 12) return;
  console.error(`NOT TIMED: 1-minute load ${load.toFixed(1)} is 12 or more`);
  return true;
};
if (JSON.parse(readFileSync(jobFile, 'utf8')).some((job) => job.time) && busy()) process.exit(75);
mkdirSync(out, { recursive: true });
const here = fileURLToPath(new URL('../..', import.meta.url));
const servers = new Map();
const patched = (patch) => ({ name: 'patch', enforce: 'pre', load(id) {
  const [path, query] = id.split('?'), hits = patch.filter(([file]) => path.endsWith(file));
  if (!hits.length) return null;
  let text = readFileSync(path, 'utf8');
  for (const [file, from, to] of hits) { if (!text.includes(from)) throw Error(`${file}: not found: ${from}`); text = text.replaceAll(from, to); }
  return query === 'raw' ? `export default ${JSON.stringify(text)}` : text;
} });
async function serve(root, patch) {
  const key = JSON.stringify([root, patch]);
  if (servers.has(key)) return servers.get(key).resolvedUrls.local[0];
  const server = await createServer({
    root, configFile: false, envFile: false, plugins: patch ? [patched(patch)] : [], cacheDir: join(out, '.vite', String(servers.size)),
    define: { __ROSSE_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, fs: { strict: false } }, logLevel: 'error',
  });
  servers.set(key, server);
  await server.listen();
  return server.resolvedUrls.local[0];
}
let browser, held;
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
  for (const job of JSON.parse(readFileSync(jobFile, 'utf8'))) { try {
    // Jobs of one scene and window share a page, and so its trees and tables.
    const key = JSON.stringify([job.root, job.preset, job.params, job.width, job.height, job.dpr, job.query, job.patch]);
    const again = held?.key === key && !job.survey;
    if (!again) await held?.page.close();
    const page = again ? held.page : await browser.newPage({ viewport: { width: job.width ?? 1512, height: job.height ?? 945 }, deviceScaleFactor: job.dpr ?? 1 });
    held = job.survey ? null : { key, page };
    if (!again) {
    page.on('pageerror', (e) => console.error(job.id, e.message));
    page.on('response', (r) => { if (r.status() >= 400) console.error(job.id, r.status(), r.url()); });
    page.on('console', (m) => { if (m.type() !== 'log' && m.type() !== 'debug' && m.type() !== 'info') console.error(job.id, m.text().slice(0, 600)); });
    await page.goto(await serve(job.root ? resolve(job.root) : here, job.patch) + 'headless.html' + (job.query ?? ''));
    await page.waitForFunction(() => window.__galaxySession, null, { timeout: 120000 });
    }
    const notes = await page.evaluate(([j, again]) => {
      const s = window.__galaxySession;
      if (!again) {
        s.setScene({ preset: j.preset ?? 'milky_way', params: j.params });
        globalThis.__view = structuredClone(s.state().camera);
      }
      const view = structuredClone(globalThis.__view);
      if (j.survey) s.setInstrument({ surveyPreset: j.survey });
      s.setInstrument({ obs: { freezeDetectorNoise: true, ...j.obs } });
      const notes = j.bands && s.observeBands ? s.observeBands(j.bands) ?? [] : [];
      // An older checkout knows only the three centres.
      if (j.bands && !s.observeBands) s.setInstrument({ obs: { surveyPreset: 'custom_lambda', bandIds: ['custom_r', 'custom_g', 'custom_b'], bandWavelengthsUm: j.bands.map(b => b.um) } });
      // A new distance moves the camera to frame the target: go back to the preset's own view.
      s.setCamera(j.camera ?? view);
      return notes;
    }, [job, again]);
    // The dust tree and the dust texture load after the scene; a picture before them has no dust and no gas.
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => {
      const ready = globalThis.__vtReady === true && globalThis.__dustFieldReady === true, now = performance.now();
      if (!ready) globalThis.__readySince = 0;
      else globalThis.__readySince ||= now;
      return ready && now - globalThis.__readySince > 1500;
    }, null, { timeout: 240000, polling: 250 });
    await page.waitForTimeout(job.settle ?? 8000);
    await page.screenshot({ path: join(out, job.id + '.png') });
    writeFileSync(join(out, job.id + '.txt'), notes.join('\n'));
    // Small steady steps of the camera: along the disc in flight, round the target in orbit.
    await page.evaluate(() => { globalThis.__step = (c, d) => c.mode === 'orbit' ? { ...c, azDeg: (c.azDeg ?? 0) + 200 * d } : { ...c, flyPos: [c.flyPos[0] + d, c.flyPos[1], c.flyPos[2]] }; });
    if (job.move) {
      await page.evaluate(async () => {
        const s = window.__galaxySession, c = structuredClone(s.state().camera); let i = 0; globalThis.__moving = true;
        const on = () => { if (!globalThis.__moving) { s.setCamera(c); return; } s.setCamera(globalThis.__step(c, 3e-4 * i++)); requestAnimationFrame(on); };
        on(); await new Promise(r => setTimeout(r, 1500));
      });
      await page.screenshot({ path: join(out, job.id + '-moving.png') });
      await page.evaluate(async () => { globalThis.__moving = false; await new Promise(r => setTimeout(r, 1000)); });
    }
    if (job.time && busy()) { process.exitCode = 75; break; }
    if (job.time) console.log('TIME', job.id, JSON.stringify(await page.evaluate(async () => {
      const s = window.__galaxySession, c = structuredClone(s.state().camera), gpu = [], cpu = []; let last;
      for (let i = 0; i < 90; i++) {
        s.setCamera(globalThis.__step(c, 2e-6 * (i % 2 ? i : -i)));
        await new Promise(r => requestAnimationFrame(r));
        const t = s.telemetry(); if (!t) continue;
        cpu.push(t.cpuMs ?? t.frameMs ?? 0);
        if (t.gpuPasses && t.gpuPasses !== last) { last = t.gpuPasses; gpu.push(structuredClone(last)); }
      }
      const fly = [];
      for (let i = 0; i < 90; i++) {
        const t0 = performance.now(); s.setCamera(globalThis.__step(c, -3e-4 * i));
        await new Promise(r => requestAnimationFrame(r)); const t = s.telemetry(); fly.push(+(t?.cpuMs ?? 0));
      }
      s.setCamera(c); fly.sort((x, y) => x - y);
      const med = a => a.sort((x, y) => x - y)[a.length >> 1], passes = {};
      for (const g of gpu) for (const [k, v] of Object.entries(g.subpasses ?? {})) (passes[k] ??= []).push(v ?? 0);
      return { fly: [fly[45], fly[85], fly[89]], points: window.__near, active: s.telemetry()?.activeSplatCount, samples: gpu.length, span: med(gpu.map(g => g.gpuSpanMs)), cpu: med(cpu), stages: s.telemetry()?.cpuStages, passes: Object.fromEntries(Object.entries(passes).map(([k, v]) => [k, med(v)])) };
    })));
    console.log('starlight', JSON.stringify(await page.evaluate(() => globalThis.__vtLight ?? null)));
    console.log(job.id, notes.length ? '\n  ' + notes.join('\n  ') : '');
    if (job.survey) await page.close();
  } catch (e) { console.error(job.id, 'FAILED', String(e).slice(0, 200), JSON.stringify(await held?.page.evaluate(() => ({ vt: globalThis.__vtReady, dust: globalThis.__dustFieldReady, light: globalThis.__vtLight })).catch(() => null))); await held?.page.close(); held = null; } }
} finally {
  await browser?.close();
  for (const s of servers.values()) await s.close();
}
