// The reference set of the universe work: 24 saved views, each with two noise seeds.
//   node tools/universe/reference.mjs OUTPUT_DIR [--root CHECKOUT/photoreal] [--only REGEX] [--seconds N] [--params JSON] [--bands JSON]
// 12 poses, with the sky layers on and off. Each view is stored as linear float32, planar (3, h, w), in nMgy per pixel before the
// telescope, for four band sets, with the finished picture as PNG and the whole resolved state in JSON. Seeds change the march's
// blue noise and the detector's noise, never the galaxy. Finished views are skipped, so an interrupted run goes on where it was.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { freePort } from '../free-port.mjs';

export const BANDS = {
  visible: { bandIds: ['sdss.i', 'sdss.r', 'sdss.g'] },
  infrared: { bandIds: ['jwst.miri.f2100w', 'jwst.miri.f770w', '2mass.ks'] },
  halpha: { stage: 'lineHaObserved' },
  // The renderer has no 21 cm band at f69cebb7 (its bands end at 500 um). The dust glow far out stands in for the cold gas.
  farinfrared: { bandIds: ['herschel.spire.plw', 'herschel.spire.psw', 'herschel.pacs.green'] },
};
// `path`: a pose of tests/motion-paths.ts. Without one the preset's own camera is used.
export const POSES = {
  'inside-sun': { preset: 'milky_way', path: 'sun' },
  'inside-arm': { preset: 'milky_way', path: 'arm' },
  'outside-face': { preset: 'milky_way', path: 'face' },
  'outside-close': { preset: 'milky_way', path: 'close' },
  'outside-elliptical': { preset: 'elliptical' },
  'outside-triple': { preset: 'spiral', path: 'triple', placements: true },
  'edge-on': { preset: 'milky_way', path: 'edge' },
  'merger-major': { preset: 'antennae_merger', path: 'antennae_merger' },
  'merger-inside': { preset: 'rosse_merger_minor', path: 'rosse_merger_minor-A' },
  m31: { preset: 'real_m31' },
  m33: { preset: 'real_m33' },
  lmc: { preset: 'real_lmc' },
};
const SKY = { sky: true, bare: false }, SEEDS = [1, 2];

const args = process.argv.slice(2), option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args.splice(i, 2)[1]; };
const root = resolve(option('--root', fileURLToPath(new URL('../..', import.meta.url))));
const only = new RegExp(option('--only', '.')), seconds = +option('--seconds', 1e9), params = JSON.parse(option('--params', 'null')), bands = JSON.parse(option('--bands', 'null')) ?? BANDS;
const [out] = args, t0 = Date.now(), since = () => (Date.now() - t0) / 1000;
if (!out) throw Error('usage: reference.mjs OUTPUT_DIR [--root DIR] [--only REGEX] [--seconds N] [--params JSON] [--bands JSON]');
mkdirSync(out, { recursive: true });
const commit = execFileSync('git', ['describe', '--always', '--dirty', '--abbrev=12'], { cwd: root, encoding: 'utf8' }).trim();

// The noise tile moves by a whole offset: the same blue noise, another sample.
const noise = (seed) => ({ name: 'noise-seed', enforce: 'pre', transform(code, id) {
  if (seed === 1 || !id.includes('generated/blue-noise')) return;
  if (!code.includes('export function blueNoiseRanks(')) throw Error('blue noise table not found');
  return code.replace('export function blueNoiseRanks(', 'function baseRanks(') +
    `\nexport function blueNoiseRanks() { const n = BLUE_NOISE_SIZE, a = baseRanks(); return a.map((_, i) => a[((i / n | 0) + 23) % n * n + (i + 41) % n]!); }`;
} });
const servers = [];
async function serve(seed) {
  const server = await createServer({ root, configFile: false, envFile: false, plugins: [noise(seed)], cacheDir: join(process.env.TMPDIR ?? tmpdir(), `vite-reference-${process.pid}-${seed}`),
    define: { __ROSSE_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error' });
  servers.push(server); await server.listen();
  return server.resolvedUrls.local[0];
}
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
// The GPU queue ends a job with SIGALRM, which stops node without `finally` and would leave the browser running.
process.on('SIGALRM', () => browser.close().finally(() => process.exit(142)));
const ready = (page) => page.waitForFunction(() => {
  const ok = globalThis.__vtReady !== false && globalThis.__dustFieldReady !== false && window.__galaxySession.telemetry()?.dustAccumulating === false, now = performance.now();
  if (!ok) globalThis.__readySince = 0; else globalThis.__readySince ||= now;
  return ok && now - globalThis.__readySince > 1500;
}, null, { timeout: 240000, polling: 250 });

let failed = 0, slowest = 60;
try {
  for (const seed of SEEDS) {
    let url;
    for (const [pose, scene] of Object.entries(POSES)) {
      const todo = Object.keys(SKY).filter((sky) => only.test(`${pose}.${sky}.s${seed}`) && !existsSync(join(out, `${pose}.${sky}.s${seed}.json`)));
      if (!todo.length) continue;
      if (since() + 1.3 * slowest > seconds) { console.log(`stopped before ${pose} s${seed}: out of time`); failed++; break; }
      url ??= await serve(seed);
      const start = since(), page = await browser.newPage({ viewport: { width: 1512, height: 945 }, deviceScaleFactor: 1 }), faults = [];
      page.on('pageerror', (e) => faults.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) faults.push(m.text().slice(0, 600)); });
      try {
        await page.goto(`${url}headless.html?scenario=${scene.preset}`);
        await page.waitForFunction(() => window.__galaxySession, null, { timeout: 180000 });
        await page.evaluate(async ({ scene, seed, params }) => {
          const s = window.__galaxySession, m = await import('/tests/motion-paths.ts');
          s.setScene({ preset: scene.preset });
          if (scene.placements) s.setScene({ params: { placements: m.placements } });
          if (scene.path) s.setCamera(m.origin(scene.path, s.state().params));
          if (params) s.setScene({ params });
          s.setInstrument({ obs: { look: 'signature', detectorFrame: seed, deepFieldDensity: 1 } });
          s.setCamera({ width: innerWidth, height: innerHeight });
          window.__pose = structuredClone(s.state().camera);
          const o = s.state().obs; window.__sky = { enableDeepField: true, enableForegroundStars: o.enableForegroundStars, cirrusStrength: o.cirrusStrength };
        }, { scene, seed, params });
        for (const sky of todo) {
          const id = `${pose}.${sky}.s${seed}`;
          await page.evaluate((on) => {
            const s = window.__galaxySession;
            s.setInstrument({ obs: on ? window.__sky : { enableDeepField: false, enableForegroundStars: false, cirrusStrength: 0 } });
            s.setCamera(window.__pose);
          }, SKY[sky]);
          await page.waitForTimeout(500); await ready(page);
          // A snapshot marches every sample in one frame. A screenshot of the window holds pages built over time, which differ from run to run.
          const png = await page.evaluate(() => window.__galaxySession.picture());
          writeFileSync(join(out, `${id}.png`), Buffer.from(png, 'base64'));
          const state = await page.evaluate(() => structuredClone(window.__galaxySession.state())), images = {};
          for (const [band, how] of Object.entries(bands)) {
            const r = await page.evaluate((o) => window.__galaxySession.readback(o), { stage: 'scene', ...how });
            writeFileSync(join(out, `${id}.${band}.f32`), Buffer.from(r.b64, 'base64'));
            images[band] = { shape: r.shape, stage: r.stage, unit: r.fluxUnit, pixelScaleArcsec: r.pixelScaleArcsec, ...how };
          }
          if (faults.length) throw Error(faults.join('\n').slice(0, 1500));
          const file = join(out, `${id}.json`);
          writeFileSync(file + '.part', JSON.stringify({ id, pose, sky: SKY[sky], seed, commit, params, images, state }, null, 1)); renameSync(file + '.part', file);
          console.log(id, 'saved', since().toFixed(0) + ' s');
        }
      } catch (e) { failed++; console.log(`${pose}.s${seed} FAILED`, e.message.slice(0, 1500), faults.join(' | ').slice(0, 800)); } finally { await page.close(); }
      slowest = Math.max(slowest, since() - start);
    }
  }
} finally { await browser.close(); for (const s of servers) await s.close(); }
process.exit(failed ? 1 : 0);
