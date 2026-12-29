// Opens places by name in a real headless browser as far as "the ground stands", and draws nothing: node tools/page/open-place.mjs [name ...]
// Playwright's headless shell on its software adapter, the graphics chip refused (soft-browser.mjs). The world is given to the living planet's own code as the renderer gives it when it is
// shown; the map comes from the real worker. Then the ground's real worker is asked for the pages that a picture would ask for: the six faces, and a fine one under the eye.
// What it does not test is the renderer's part: that a shown world is handed on, and which pages a picture asks for.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { freePort } from '../free-port.mjs';
import { softBrowser } from '../soft-browser.mjs';

const root = resolve(import.meta.dirname, '../..'), dir = mkdtempSync(join(tmpdir(), 'open-place-')), names = process.argv.slice(2), ids = names.length ? names : ['place-l-meadow', 'ground-valley', 'ground-mars'];
const server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', cacheDir: join(dir, 'vite'), server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
let bad = 0, browser;
try {
  await server.listen(); const { port } = server.httpServer.address(), url = `http://127.0.0.1:${port}/open-place`;
  browser = await softBrowser(chromium);
  for (const id of ids) {
    const page = await browser.newPage(); page.on('pageerror', e => console.log(`  ${id}: ${e.message}`.slice(0, 300)));
    await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await page.goto(url);
    const got = await page.evaluate(async id => {
      const [{ namedPlace, stands }, { LivingStore }, { deepAt, fullAt }, { systemFrames }, { oldView }, { keptOf }, { waitsForMap, mapNote }, { holdPage }, { CELLS, STORE, faceOf, texelM }] = await Promise.all(['/src/ui/by-name.ts', '/src/photometric/body/living/living.ts', '/src/ground/makers.ts', '/src/photometric/body/scene.ts', '/src/alien/places.ts', '/src/ground/kept.ts', '/src/photometric/body/living/relief.ts', '/src/photometric/body/land/held.ts', '/src/photometric/body/land/cube.ts'].map(x => import(x)));
      const adapter = await navigator.gpu.requestAdapter(), device = await adapter.requestDevice(), n = namedPlace(id); if (!n) return { error: 'no such name' };
      await n.soon(); const from = performance.now(), scene = n.make(0n), up = n.up(scene), c = n.camera(scene, 1), pageMs = performance.now() - from;
      const w = scene.spheres.find(s => s.id === 'world'), waited = !stands(scene), eye = w.position.map((x, i) => x + up[i] * (w.radiusM + 3e4)), living = new LivingStore(device, () => {}), g = systemFrames(scene).solid.find(s => s.ground.id.endsWith('/world/ground')), l = Math.hypot(...c.place.at.offset), d = c.place.at.offset.map(x => x / l);
      if (!w.land) return { waited, pageMs, over: l - g.radius, wanted: l - g.radius };
      // Before it is shown nothing makes its map or its ground.
      await new Promise(r => setTimeout(r, 1500)); const alone = stands(scene), at = performance.now();
      living.choose({ order: scene.spheres, eyeKm: scene.spheres.map(s => s.position.map((x, i) => (x - eye[i]) / 1e3)) });
      while (waitsForMap(w.land, w.radiusM)) { if (performance.now() - at > 180000) return { waited, alone, error: 'its map did not come in 180 s' }; await new Promise(r => setTimeout(r, 50)); }
      const mapS = (performance.now() - at) / 1e3, begun = performance.now(), maker = new Worker('/src/photometric/body/land/worker.ts?worker_file&type=module', { type: 'module' }), note = mapNote(w.land, w.radiusM); if (note) maker.postMessage(note);
      const ask = at => new Promise((done, no) => { maker.onerror = e => no(Error(e.message || 'the ground worker broke')); maker.onmessage = ({ data }) => { if (data.error) no(Error(data.error)); else { holdPage(w.land, w.radiusM, at, data.page); done(data.page); } }; maker.postMessage({ id: 1, job: { land: w.land, radiusM: w.radiusM, ...at } }); });
      for (let face = 0; face < 6; face++) await ask({ face, level: 0, i: 0, j: 0 });
      if (!stands(scene)) return { waited, alone, error: 'its ground does not stand with six faces there' };
      let level = 0; while (level < 21 && texelM(w.radiusM, level) > 0.2) level++;
      const { face, u, v } = faceOf(d), X = (u + 1) / 2 * 2 ** level, Y = (v + 1) / 2 * 2 ** level, i = Math.floor(X), j = Math.floor(Y), p = await ask({ face, level, i, j }), x = (X - i) * CELLS + 1, y = (Y - j) * CELLS + 1, a = Math.floor(x), b = Math.floor(y), h = (a, b) => p.height[2 * (b * STORE + a)], s = x - a, t = y - b;
      const land = p.midM + (h(a, b) * (1 - s) + h(a + 1, b) * s) * (1 - t) + (h(a, b + 1) * (1 - s) + h(a + 1, b + 1) * s) * t, pagesS = (performance.now() - begun) / 1e3; maker.terminate();
      // The makers themselves, asked here only to compare. The old eye need not stand over the middle of its place: the land right under it counts, and the globe's round.
      const place = w.land.place, [ex, ey, ez] = (place.alien ? oldView(place.alien) : keptOf(place.maker)).eye, texel = texelM(w.radiusM, level);
      const wanted = ez - fullAt(place.maker, [ex, ey], texel)[0] - (w.planet.water > 0 ? deepAt(place.maker, [ex, ey])?.[0] ?? 0 : 0) + (ex * ex + ey * ey) / (2 * w.radiusM);
      return { waited, alone, mapS, pagesS, pageMs, over: l - g.radius - land, wanted, land: true };
    }, id).catch(e => ({ error: e.message.slice(0, 300) }));
    const ok = !got.error && Math.abs(got.over - got.wanted) < 0.1 && got.pageMs < 250 && !got.alone; if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${id}: ${got.error ?? `${got.land ? `waited: ${got.waited}; map after ${got.mapS.toFixed(1)} s, seven pages after ${got.pagesS.toFixed(1)} s more` : 'no land here'}; ${got.pageMs.toFixed(0)} ms on the page; eye ${got.over.toFixed(2)} m over the land, wanted ${got.wanted.toFixed(2)}`}`);
    await page.close();
  }
} finally { await browser?.close(); await server.close(); rmSync(dir, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);
