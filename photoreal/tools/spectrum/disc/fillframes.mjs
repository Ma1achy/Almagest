// node fillframes.mjs OUT.json: screen frame gaps while a scene's light is filled, old tree against new.
import { createRequire } from 'node:module'; import { writeFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
import { freePort } from '../../free-port.mjs';
const N = new URL('../../../', import.meta.url).pathname.replaceAll('%20', ' '), req = createRequire(N + 'package.json');
const { chromium } = await import(pathToFileURL(req.resolve('@playwright/test')).href).then(m => m.default ?? m);
const { createServer } = await import(pathToFileURL(req.resolve('vite').replace('index.cjs', 'dist/node/index.js')).href);
const D = process.env.SPECTRUM_OUT + '/', roots = { old: D + 'stage3/fixed/photoreal', new: D + 'stage4/v2/photoreal' };
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
const rows = [], servers = [];
try {
  for (const k of ['old', 'new']) {
    const s = await createServer({ root: roots[k], configFile: false, envFile: false, cacheDir: D + 'stage4/.vite-' + k, define: { __ROSSE_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) }, server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, fs: { strict: false } }, logLevel: 'error' });
    await s.listen(); servers.push(s);
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    page.on('pageerror', e => console.error(k, e.message));
    await page.addInitScript(() => { const o = GPUQueue.prototype.submit; globalThis.__sub = []; GPUQueue.prototype.submit = function (x) { const fill = [...x].some(c => c.label === 'starlight fill'); if (fill) globalThis.__sub.push(performance.now()); return o.call(this, x); }; });
    await page.goto(s.resolvedUrls.local[0] + 'headless.html');
    await page.waitForFunction(() => window.__galaxySession, null, { timeout: 120000 });
    for (const preset of ['milky_way', 'rosse_merger_three_arm']) for (const again of [false, true]) {
      const r = await page.evaluate(async ({ preset, again }) => {
        const s = window.__galaxySession; globalThis.__sub = []; const gaps = []; let run = true, last = performance.now();
        const tick = t => { const n = performance.now(); gaps.push([n, n - last]); last = n; const c = s.state().camera; s.setCamera({ azDeg: (c.azDeg ?? 0) + .02 }); if (run) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
        s.setScene(again ? { preset, params: { flocc: .31 } } : { preset });
        const t0 = performance.now();
        while (performance.now() - t0 < 60000) { await new Promise(r => setTimeout(r, 200)); const l = globalThis.__sub.at(-1); if (l && performance.now() - l > 2500) break; }
        run = false; const a = globalThis.__sub[0] ?? 0, b = globalThis.__sub.at(-1) ?? 0, inside = gaps.filter(([t]) => t > a && t < b + 50).map(g => g[1]).sort((x, y) => x - y);
        const after = gaps.filter(([t]) => t > b + 1500).map(g => g[1]).sort((x, y) => x - y);
        return { fillMs: b - a, submits: globalThis.__sub.length, frames: inside.length, median: inside[inside.length >> 1], p95: inside[Math.floor(.95 * inside.length)], worst: inside.at(-1), restMedian: after[after.length >> 1], light: globalThis.__vtLight };
      }, { preset, again });
      rows.push({ k, preset, again, ...r }); console.log(JSON.stringify(rows.at(-1)));
    }
    await page.close();
  }
} finally { await browser.close(); for (const s of servers) await s.close(); writeFileSync(process.argv[2], JSON.stringify(rows, null, 1)); }
