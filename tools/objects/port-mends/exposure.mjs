// Auto exposure of every camera, film, release and survey on five scenes, in the software WebGPU browser.
//   node tools/objects/port-mends/exposure.mjs OUT [scene,scene | all] [name part]
// Writes OUT/<scene>.json (a row a device: percentiles of the shown luma, shares burnt and black, the meter's state) and a small PNG each.
// Devices that a finished OUT/<scene>.json already has are skipped, so a run can go on where it stopped.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { look } from '../live-jets/shoot.mjs';
import { softBrowser } from '../../soft-browser.mjs';
import { freePort } from '../../free-port.mjs';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'), PKG = process.env.ALMAGEST_PKG ?? here, need = createRequire(path.join(here, 'package.json'));
const [out, which = 'all', part = ''] = process.argv.slice(2), W = +(process.env.WIDE ?? 128), H = Math.round(W * 5 / 8);
fs.mkdirSync(out, { recursive: true });
/** Cameras stand by the scene's own size (units) or beside its brightest star-forming region. */
const SCENES = {
  small: { preset: 'spiral', look: { from: [0, -24, 36], at: [0, 0, 0], up: [0, 1, 0], fov: 40 } },
  full: { preset: 'spiral', look: { from: [0, -4, 8], at: [0, 0, 0], up: [0, 1, 0], fov: 40 } },
  inside: { preset: 'spiral', look: { from: [1.8, 0.2, 0.004], at: [0, 0, 0], up: [0, 0, 1], fov: 70 } },
  region: { preset: 'spiral', aim: [500, 160] },
  elliptical: { preset: 'elliptical', look: { from: [0, -4, 8], at: [0, 0, 0], up: [0, 1, 0], fov: 40 } },
};
const { createServer, transformWithEsbuild } = await import('vite'), { chromium } = need('playwright');
const server = await createServer({ root: PKG, configFile: path.join(PKG, 'vite.config.ts'), logLevel: 'error', cacheDir: path.join(process.env.TMPDIR ?? '/tmp', `vite-exposure-${process.pid}`),
  server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false } });
await server.listen();
const browser = await softBrowser(chromium);
try {
  const page = await browser.newPage({ viewport: { width: 256, height: 256 } });
  page.setDefaultTimeout(0);
  page.on('console', m => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 400)); });
  page.on('pageerror', e => console.log('[page]', String(e.stack ?? e).slice(0, 400)));
  const own = 'src/app/measure/offscreen.ts', { code } = await transformWithEsbuild(fs.readFileSync(path.join(here, own), 'utf8'), own, { format: 'iife', globalName: '__offscreen', sourcemap: false });
  await page.addInitScript(`${code}\nglobalThis.__offscreen = __offscreen; __offscreen.drawOffscreen();
    { const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 ? 9e5 : ms, ...a); }
    window.requestAnimationFrame = () => 0;`);
  // One sample a picture and coarse cells for the regions' light: levels are asked for, not smoothness.
  await page.route('**/dust-volume.ts*', async r => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace(/DV_ACC_FRAMES = 16/, 'DV_ACC_FRAMES = 1').replace(/cells: 48, slices: 128/, 'cells: 16, slices: 32') }); });
  await page.goto(`${server.resolvedUrls.local[0]}headless.html`);
  await page.waitForFunction(() => window.__galaxySession, null, { polling: 200 });
  const names = await page.evaluate(async () => {
    const [S, O, P, C, F] = await Promise.all(['/src/session/renderer-session.ts', '/src/engine/camera/graph/observe.ts', '/src/makers/galaxy/spectra.ts', '/src/engine/camera/camera-optics.ts', '/src/engine/film/device.ts'].map(x => import(x)));
    const real = S.RendererSession.prototype.setCamera;
    S.RendererSession.prototype.setCamera = function (...a) { window.__s = this; return real.apply(this, a); };
    window.__galaxySession.setCamera({});
    const all = [...O.library.map(d => [`device: ${d.name}`, d]), ...O.library.filter(d => d.film).map(d => [`open shutter: ${d.name}`, { ...d, open: true }]), ...Object.keys(P.SURVEY_PRESETS).map(s => [`survey: ${s}`, { name: s, survey: s }]),
      ...Object.keys(C.PHYSICAL_CAMERA_PRESETS).map(c => [`camera: ${c}`, { name: c, survey: 'custom_bands', instrument: c }])];
    window.__devices = new Map(all);
    // Film on its own meter keeps to its body's shutter; 'open shutter' is the interface's 'As the survey did'.
    window.__install = d => { O.compile(O.graph(d)).install(window.__s); if (d.open) Object.assign(window.__s.obs, { filmAutomatic: false, filmProgram: undefined, filmTracking: true, filmSeconds: F.trackedSeconds(d.film), stackCount: 1, surveyReplay: true }); };
    return all.map(a => a[0]);
  });
  const say = () => page.evaluate(() => { const vt = window.__galaxySession.renderer.resources?.dustVolume.vt; return !!vt?.scene && !vt.awaiting; });
  for (const id of which === 'all' ? Object.keys(SCENES) : which.split(',')) {
    const sc = SCENES[id], file = path.join(out, `${id}.json`), rows = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    await page.evaluate(p => window.__galaxySession.setScene({ preset: p }), sc.preset);
    await page.setViewportSize({ width: W, height: H });
    await page.evaluate(({ W, H }) => { window.__galaxySession.setCamera({ width: W, height: H }); return window.__galaxySession.picture(); }, { W, H });
    for (let k = 0; k < 7200 && !await say(); k++) { if (k % 40 === 39) await page.evaluate(() => window.__galaxySession.picture()); await page.waitForTimeout(500); }
    const spot = sc.look ?? await page.evaluate(([d, h]) => { const vt = window.__galaxySession.renderer.resources.dustVolume.vt, r = [...vt.scene.hii.regions].sort((a, b) => b.stars - a.stars)[0], c = r.c.centre, l = Math.hypot(c[0], c[1]);
      return { from: [c[0] + d / r.pc * c[1] / l, c[1] - d / r.pc * c[0] / l, c[2] + h / r.pc], at: c, up: [0, 0, 1], fov: 60 }; }, sc.aim);
    for (const name of names.filter(n => n.includes(part))) {
      if (rows[name] && !part) continue;
      const since = Date.now();
      try {
        const got = await page.evaluate(async ({ name, cam, W, H }) => {
          const g = window.__galaxySession;
          window.__install(window.__devices.get(name));
          g.setCameraMode('fly'); g.setCamera({ ...cam, width: W, height: H });
          await g.picture(); await g.picture();
          const c = document.getElementById('galaxy-canvas'), p = await __offscreen.readOffscreen(c), n = p.width * p.height, luma = [];
          let burnt = 0, black = 0;
          for (let i = 0; i < n; i++) { const [r, G, b] = p.data.subarray(4 * i, 4 * i + 3), y = .2126 * r + .7152 * G + .0722 * b; luma.push(y); if (Math.min(r, G, b) >= 250) burnt++; if (Math.max(r, G, b) <= 4) black++; }
          luma.sort((a, b) => a - b);
          const d = document.createElement('canvas'); d.width = p.width; d.height = p.height;
          d.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0);
          const o = window.__s.obs;
          return { png: d.toDataURL('image/png').split(',')[1], row: { p: [2, 25, 50, 75, 98].map(q => Math.round(luma[Math.min(n - 1, Math.floor(q / 100 * n))])), burnt: +(burnt / n).toFixed(3), black: +(black / n).toFixed(3),
            meter: (await g.exposure()).map(x => +(+x).toPrecision(4)), program: o.exposureProgram ?? (o.filmDevice ? 'film' : 'visit') } };
        }, { name, cam: look(spot), W, H });
        rows[name] = got.row;
        fs.writeFileSync(path.join(out, `${id}-${name.replace(/[^\w]+/g, '-')}.png`), Buffer.from(got.png, 'base64'));
        console.log(id, name, JSON.stringify(got.row.p), got.row.burnt, got.row.black, ((Date.now() - since) / 1000).toFixed(1), 's');
      } catch (e) { rows[name] = { failed: String(e).slice(0, 200) }; console.log(id, name, 'failed', String(e).slice(0, 300)); }
      fs.writeFileSync(file, JSON.stringify(rows, null, 1));
    }
  }
} finally { await browser.close(); await server.close(); }
