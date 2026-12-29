// Each part of the light and gas of one view, as linear images from the same march:
//   node tools/showcase/capture.mjs OUTPUT_DIR jobs.json
// A job: {id, preset?, camera, width?, height?, looks?: [look], bands?: [{um, width?} x 3], root? (another checkout)}.
// Writes ID-LOOK.png and planar float32 ID.PART.f32 (3 channels, before the telescope).
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const V = ['eye.l+ha', 'eye.m+ha', 'eye.s+ha'], L = ['hst.acs.f658n', 'hst.acs.f625w', 'hst.acs.f814w'], T = Array(3).fill('hst.acs.f555w');
// Point stars are drawn apart from the march: the parts named dark* hold them alone, to subtract.
const PARTS = {
  gas: [T, { gas: 1, light: [0, 0, 0, 0] }], carve: [T, { gas: 2, light: [0, 0, 0, 0] }], darkT: [T, { light: [0, 0, 0, 0] }],
  all: [V], dark: [V, { light: [0, 0, 0, 0] }], stars: [V, { light: [1, 0, 0, 0] }],
  scatter: [V, { light: [0, 0, 0, 1] }],
  regions: [V, { light: [0, 1, 0, 0] }], diffuse: [V, { light: [0, 0, 1, 0] }],
  haRegions: [L, { light: [0, 1, 0, 0] }], haDiffuse: [L, { light: [0, 0, 1, 0] }], darkL: [L, { light: [0, 0, 0, 0] }],
  starsL: [L, { light: [1, 0, 0, 0] }],
  tau: [T, undefined, 'tauVColumn'],
};
const [out, jobFile] = process.argv.slice(2);
if (!jobFile) throw Error('usage: capture.mjs OUTPUT_DIR jobs.json');
mkdirSync(out, { recursive: true });
const here = fileURLToPath(new URL('../..', import.meta.url)), servers = [];
async function serve(root) {
  const server = await createServer({
    root, configFile: false, envFile: false, cacheDir: join(process.env.TMPDIR ?? out, `vite-showcase-${process.pid}-${servers.length}`),
    define: { __ROSSE_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error',
  });
  servers.push(server);
  await server.listen();
  return server.resolvedUrls.local[0];
}
const ready = (page) => page.waitForFunction(() => {
  const now = performance.now(), ok = globalThis.__vtReady !== false && globalThis.__dustFieldReady !== false &&
    window.__galaxySession.telemetry()?.dustAccumulating === false;
  globalThis.__readySince = ok ? globalThis.__readySince || now : 0;
  return ok && now - globalThis.__readySince > 1500;
}, null, { timeout: 90000, polling: 250 }).catch(() => console.log('not ready'));
let browser, bad = 0;
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
  for (const job of JSON.parse(readFileSync(jobFile, 'utf8'))) {
    const page = await browser.newPage({ viewport: { width: job.width ?? 1600, height: job.height ?? 1000 }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.error(job.id, e.message));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('404')) console.error(job.id, m.text().slice(0, 1200)); });
    const t0 = Date.now(), since = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';
    try {
      await page.goto(await serve(job.root ? resolve(job.root) : here) + 'headless.html');
      await page.waitForFunction(() => window.__galaxySession, null, { timeout: 120000 });
      await page.evaluate((j) => {
        const s = window.__galaxySession;
        s.setScene({ preset: j.preset ?? 'milky_way' });
        s.setInstrument({ obs: { freezeDetectorNoise: true } });
        s.setCamera({ ...j.camera, width: innerWidth, height: innerHeight });
        window.__pose = structuredClone(s.state().camera);
      }, job);
      await ready(page);
      for (const look of job.looks ?? []) {
        await page.evaluate(async (id) => {
          const s = window.__galaxySession, obs = structuredClone(s.state().obs);
          (await import('/src/graph/observe.ts')).installLook(obs, id);
          s.setInstrument({ obs }); s.setCamera(window.__pose);
        }, look);
        await page.waitForTimeout(800);
        await ready(page);
        await page.screenshot({ path: join(out, `${job.id}-${look}.png`) });
        console.log(job.id, look, since());
      }
      const read = async (part, bandIds, marchView, stage = 'raster') => {
        const r = await page.evaluate(([bandIds, marchView, stage]) => {
          const s = window.__galaxySession, o = s.state().obs;
          // The same pixel scale in the rest frame: a narrow band would miss a redshifted line.
          s.setInstrument({ obs: { look: undefined, marchView, distanceMpc: o.distanceMpc / (1 + o.redshiftZ) ** 2, redshiftZ: 0 } });
          s.setCamera(window.__pose);
          return s.readback({ stage, ...(bandIds ? { bandIds } : {}) });
        }, [bandIds, marchView, stage]);
        writeFileSync(join(out, `${job.id}.${part}.f32`), Buffer.from(r.b64, 'base64'));
        writeFileSync(join(out, `${job.id}.json`), JSON.stringify({ w: r.shape[2], h: r.shape[1], pixelScaleArcsec: r.pixelScaleArcsec }));
        console.log(job.id, part, since());
      };
      if (job.bands) {
        await page.evaluate((b) => window.__galaxySession.observeBands(b), job.bands);
        await read('bands', null, undefined);
      } else for (const p of job.parts ?? Object.keys(PARTS).filter((p) => p !== 'starsL')) await read(p, ...PARTS[p]);
    } catch (e) { bad++; console.log(job.id, 'FAILED', e.message.slice(0, 1200)); } finally { await page.close(); }
  }
} finally {
  await browser?.close();
  for (const s of servers) await s.close();
}
process.exit(bad ? 1 : 0);
