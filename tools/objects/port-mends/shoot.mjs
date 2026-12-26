// Pictures of the real engine in the software WebGPU browser.
//   node tools/objects/port-mends/shoot.mjs jobs.json OUT [name ...]
// jobs: [{ name, preset?, params?, obs?, survey?, camera?, look?: { from, at, up, fov }, aim?, width, height, eval? }]; `eval` is run in the page with the
// session API as `g` after the picture, and its value is written as NAME.json. ALMAGEST_PKG: another checkout to draw. PHASES: samples in a
// still picture's mean (16 in the engine; 4 judge a shape and take a quarter of the time).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { look } from '../live-jets/shoot.mjs';
import { softBrowser } from '../../soft-browser.mjs';
import { freePort } from '../../free-port.mjs';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'), PKG = process.env.ALMAGEST_PKG ?? here, need = createRequire(path.join(here, 'package.json'));
const [jobsFile, out, ...only] = process.argv.slice(2), jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8')).filter(j => !only.length || only.includes(j.name));
fs.mkdirSync(out, { recursive: true });
const { createServer, transformWithEsbuild } = await import('vite'), { chromium } = need('playwright');
const server = await createServer({ root: PKG, configFile: path.join(PKG, 'vite.config.ts'), logLevel: 'error', cacheDir: path.join(process.env.TMPDIR ?? '/tmp', `vite-shoot-${process.pid}`), server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false } });
await server.listen();
const browser = await softBrowser(chromium), since = Date.now(), at = () => ((Date.now() - since) / 1000).toFixed(0) + ' s';
try {
  const page = await browser.newPage({ viewport: { width: 256, height: 256 } });
  page.setDefaultTimeout(0);
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning' || process.env.VERBOSE) console.log(`[${m.type()}]`, m.text().slice(0, 900)); });
  page.on('pageerror', e => console.log('[page]', String(e.stack ?? e).slice(0, 900)));
  const own = 'src/app/measure/offscreen.ts', { code } = await transformWithEsbuild(fs.readFileSync(path.join(here, own), 'utf8'), own, { format: 'iife', globalName: '__offscreen', sourcemap: false });
  await page.addInitScript(`${code}\nglobalThis.__offscreen = __offscreen; __offscreen.drawOffscreen();
    { const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 ? 9e5 : ms, ...a); }
    window.requestAnimationFrame = () => 0;`);
  if (process.env.PHASES) await page.route('**/dust-volume.ts*', async r => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace(/DV_ACC_FRAMES = 16/, `DV_ACC_FRAMES = ${+process.env.PHASES}`) }); });
  await page.goto(`${server.resolvedUrls.local[0]}headless.html`);
  await page.waitForFunction(() => window.__galaxySession, null, { polling: 200 });
  console.log('open', at());
  // SERVE=DIR: go on with every DIR/*.json that appears (one job list each, removed when read), until DIR/stop does. Making the shaders takes minutes.
  async function* all() { yield* jobs; const dir = process.env.SERVE; if (!dir) return; fs.mkdirSync(dir, { recursive: true });
    for (;;) { const f = fs.readdirSync(dir).filter(x => x.endsWith('.json')).sort()[0]; if (fs.existsSync(path.join(dir, 'stop'))) return;
      if (f) { const list = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); fs.rmSync(path.join(dir, f)); yield* list; } else await new Promise(r => setTimeout(r, 1000)); } }
  for await (const j of all()) {
    const start = Date.now(), width = j.width ?? 640, height = j.height ?? 400;
    try {
      const set = async (w, h) => { await page.setViewportSize({ width: w, height: h }); await page.evaluate(({ j, cam, w, h }) => {
        const g = window.__galaxySession;
        if (cam) g.setCameraMode(cam.mode ?? 'orbit');
        g.setCamera({ ...cam, width: w, height: h });
      }, { j, w, h, cam: j.look?.from ? look(j.look) : j.look ?? j.camera }); };
      await page.evaluate(j => { const g = window.__galaxySession;
        if (j.preset || j.params) g.setScene({ preset: j.preset, params: j.params });
        if (j.before) (0, eval)('g => {' + j.before + '}')(g);
        if (j.survey || j.obs) g.setInstrument({ surveyPreset: j.survey, obs: { ...j.obs } }); }, j);
      // One small picture asks for the scene; no more until it stands, since they would share the processor with its making.
      await set(256, 160);
      const stands = () => page.evaluate(() => { const vt = window.__galaxySession.renderer.resources?.dustVolume.vt; return !!vt?.scene && !vt.awaiting; });
      // Asked once more now and then: while shaders are made a frame is given up and asks for nothing.
      for (let k = 0; k < 7200 && !await stands(); k++) { if (k % 40 === 0) await page.evaluate(() => window.__galaxySession.picture()); await page.waitForTimeout(500); }
      if (process.env.VERBOSE) console.log(j.name, 'scene stands', ((Date.now() - start) / 1000).toFixed(0), 's');
      // aim: JS giving { from, at, up?, fov? } or a camera's own fields once the scene stands, for a camera beside something it holds.
      if (j.aim) { j.look = await page.evaluate(`(async () => { const g = window.__galaxySession, vt = g.renderer.resources.dustVolume.vt; return (${j.aim}); })()`); if (process.env.VERBOSE) console.log(j.name, JSON.stringify(j.look)); }
      await set(width, height);
      await page.evaluate(async n => { for (let i = 0; i < n; i++) await window.__galaxySession.picture(); }, j.frames ?? 2);
      const data = await page.evaluate(async () => { const c = document.getElementById('galaxy-canvas'), p = await __offscreen.readOffscreen(c), d = document.createElement('canvas'); d.width = p.width; d.height = p.height; d.getContext('2d').putImageData(new ImageData(p.data, p.width, p.height), 0, 0); return d.toDataURL('image/png').split(',')[1]; });
      fs.writeFileSync(path.join(out, j.name + '.png'), Buffer.from(data, 'base64'));
      if (j.eval) fs.writeFileSync(path.join(out, j.name + '.json'), JSON.stringify(await page.evaluate(`(async () => { const g = window.__galaxySession; return (${j.eval}); })()`)));
      console.log(j.name, ((Date.now() - start) / 1000).toFixed(0), 's');
    } catch (e) { console.error(j.name, 'failed:', String(e).slice(0, 600)); process.exitCode = 1; }
  }
} finally { await browser.close(); await server.close(); }
