// Shots of the real engine with stored flows, on software WebGPU (or a real GPU with --gpu).
//   node tools/objects/live-jets/shoot.mjs jobs.json OUT [--gpu]
// jobs: [{ name, preset?, params?, obs?, survey?, camera?, look?: { from, at, up, fov }, width, height, stage?, screen? }].
// `screen` writes NAME.png, the page as a viewer sees it. Otherwise each writes NAME.json (shape, pixel scale, seconds) and NAME.f32 (planar linear light, nMgy per pixel).
// A copy of the package is built with the start-up deadline raised: compiling on a CPU takes a minute.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

// ROSSE_PKG: another checkout of the package to shoot, for comparison.
const PKG = process.env.ROSSE_PKG ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export async function open({ gpu = false, page: file = 'headless.html', width = 256, height = 256 } = {}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'live-jets-'));
  for (const f of fs.readdirSync(PKG)) if (f !== 'node_modules' && f !== 'dist') fs.cpSync(path.join(PKG, f), path.join(work, f), { recursive: true });
  fs.symlinkSync(path.join(PKG, 'node_modules'), path.join(work, 'node_modules'));
  const ctx = path.join(work, 'src/photometric/gpu/context.ts');
  fs.writeFileSync(ctx, fs.readFileSync(ctx, 'utf8').replace('resolve(); }, 15000)', 'resolve(); }, 900000)'));
  // ROSSE_PHASES: samples in the still picture's mean, 16 in the engine. Four are enough to judge a shape on a CPU.
  if (process.env.ROSSE_PHASES) {
    const dv = path.join(work, 'src/photometric/dust-volume.ts');
    fs.writeFileSync(dv, fs.readFileSync(dv, 'utf8').replace('DV_ACC_FRAMES = 16', `DV_ACC_FRAMES = ${Number(process.env.ROSSE_PHASES)}`));
  }
  const { buildAndServe } = await import(pathToFileURL(path.join(work, 'tools/perf/lib.mjs')));
  const server = await buildAndServe();
  const { chromium } = createRequire(path.join(PKG, 'package.json'))('playwright');
  const args = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'];
  if (!gpu) args.push('--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader');
  const own = '/opt/pw-browsers/chromium';
  const browser = await chromium.launch({ headless: !gpu, args, ...(fs.existsSync(own) ? { executablePath: own } : {}) });
  const page = await browser.newPage({ viewport: { width, height } });
  const log = [];
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push(m.text()); });
  page.on('pageerror', e => log.push(String(e)));
  page.on('crash', () => console.error('the page crashed'));
  await page.goto(server.url + file);
  await page.waitForFunction(() => window.__galaxySession, null, { timeout: 900000 });
  return { page, log, async close() { await browser.close(); await server.close(); fs.rmSync(work, { recursive: true, force: true }); } };
}
/** Fly camera at `from`, looking at `at` (scene units, double precision). Rows right, down, back. */
export function look({ from, at, up = [0, 0, 1], fov = 40 }) {
  const n = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, x3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const z = n(from.map((v, i) => v - at[i])), x = n(x3(z, up)), y = x3(z, x), m = [...x, ...y, ...z];
  const t = m[0] + m[4] + m[8]; let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]; }
  else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]; }
  else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s]; }
  else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s]; }
  return { mode: 'fly', flyPos: from, flyQuat: q, fovYDeg: fov, sensorShortMm: undefined, focalLength_mm: undefined, orbitDistance: undefined };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [jobsFile, out] = process.argv.slice(2), jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));
  fs.mkdirSync(out, { recursive: true });
  const s = await open({ gpu: process.argv.includes('--gpu') });
  console.log('open', (process.uptime()).toFixed(0), 's');
  // The page's own frames would share the processor with the shots.
  if (!process.argv.includes('--gpu')) await s.page.evaluate(() => {
    const raf = window.requestAnimationFrame.bind(window);
    let held = null;
    window.__pause = true;
    window.requestAnimationFrame = f => window.__pause ? (held = f, 0) : raf(f);
    window.__resume = () => { window.__pause = false; if (held) raf(held); held = null; };
  });
  for (const j of jobs) {
    const t = Date.now();
    try {
      if (j.screen) {
        // What a viewer sees: the display's own exposure, optics and tone, settled.
        await s.page.setViewportSize({ width: j.width, height: j.height });
        await s.page.evaluate(({ j, cam }) => {
          const g = window.__galaxySession;
          if (j.preset || j.params) g.setScene({ preset: j.preset, params: j.params });
          if (j.survey || j.obs) g.setInstrument({ surveyPreset: j.survey, obs: j.obs });
          if (cam) { g.setCameraMode(cam.mode ?? 'orbit'); g.setCamera(cam); }
          window.__resume?.();
        }, { j, cam: j.look ? { ...look(j.look), width: j.width, height: j.height } : j.camera });
        await s.page.waitForTimeout(3000);
        for (let k = 0; k < 90; k++) {
          const m = await s.page.evaluate(() => { const m = window.__galaxySession.telemetry(); return { wait: m?.dustAccumulating, ms: Math.round(m?.frameMs ?? 0), slots: m?.activeSplatCount }; });
          if (m.wait === false) break;
          if (k % 6 === 0) console.log(' ', j.name, JSON.stringify(m), ((Date.now() - t) / 1000).toFixed(0), 's');
          await s.page.waitForTimeout(10000);
        }
        await s.page.screenshot({ path: path.join(out, j.name + '.png') });
        await s.page.evaluate(() => { window.__pause = true; });
        console.log(j.name, 'screen', ((Date.now() - t) / 1000).toFixed(0), 's', s.log.splice(0).map(x => x.slice(0, 600)).join('\n'));
        continue;
      }
    const r = await s.page.evaluate(async ({ j, cam }) => {
      const g = window.__galaxySession;
      if (j.preset || j.params) g.setScene({ preset: j.preset, params: j.params });
      if (j.survey || j.obs) g.setInstrument({ surveyPreset: j.survey, obs: j.obs });
      if (cam) g.setCameraMode(cam.mode ?? 'orbit');
      if (cam) g.setCamera(cam);
      const a = performance.now(), r = await g.readback({ width: j.width, height: j.height, stage: j.stage ?? 'scene', geometryPolicy: 'native' });
      return { ...r, ms: performance.now() - a };
    }, { j, cam: j.look ? { ...look(j.look), width: j.width, height: j.height } : j.camera });
    const { b64, ...meta } = r;
    fs.writeFileSync(path.join(out, j.name + '.f32'), Buffer.from(b64, 'base64'));
    fs.writeFileSync(path.join(out, j.name + '.json'), JSON.stringify({ ...meta, job: j }));
    console.log(j.name, r.shape.join('x'), ((Date.now() - t) / 1000).toFixed(0), 's', s.log.splice(0).map(x => x.slice(0, 600)).join('\n'));
    } catch (e) { console.error(j.name, 'failed:', String(e).slice(0, 400), '\n', s.log.splice(0).map(x => x.slice(0, 1500)).join('\n')); process.exitCode = 1; }
  }
  await s.close();
}
