// Census galaxies in the live renderer on software WebGPU, one at a time: node live.mjs <params.json> <out folder> [px] [names, comma apart]
// One camera, one exposure: the instrument is never touched, so two runs can be laid side by side.
// Run from a working copy whose start-up deadline in gpu/context.ts is raised (docs/cloud-render.md).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { buildAndServe } from '../../perf/lib.mjs';
const [file, out, px = '256', only] = process.argv.slice(2), list = JSON.parse(fs.readFileSync(file, 'utf8')).filter(g => !only || only.split(',').includes(g.name)), server = await buildAndServe();
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: +px, height: +px } });
  page.setDefaultTimeout(1500000); page.on('pageerror', e => console.log(String(e)));
  await page.goto(server.url + 'headless.html?scenario=spiral'); await page.waitForFunction(() => window.__galaxySession);
  fs.mkdirSync(out, { recursive: true });
  for (const g of list) {
    const t = Date.now();
    await page.evaluate(({ params: p, view }) => {
      const s = window.__galaxySession; s.setScene({ params: p }); s.setCamera({ inclDeg: view, azDeg: 20, zoom: 0.9 });
      const w = window.watch = { still: 0, frames: 0, from: performance.now(), stop: false };
      const submit = window.plain ??= GPUQueue.prototype.submit;
      GPUQueue.prototype.submit = function (...a) { window.queue = this; return submit.apply(this, a); };
      (async () => { while (!w.stop) {
        await new Promise(requestAnimationFrame); if (window.queue) await window.queue.onSubmittedWorkDone();
        // no telemetry before the first frame, which takes about a minute here
        const t = s.telemetry(); w.frames++; w.still = !t || t.dustAccumulating || performance.now() - w.from < 45000 ? 0 : w.still + 1;
      } })();
    }, { params: g.params, view: g.view ?? 55 });
    let state, done = false;
    while (!done) {
      await new Promise(r => setTimeout(r, 5000));
      state = await page.evaluate(() => ({ still: window.watch.still, frames: window.watch.frames, seconds: Math.round((performance.now() - window.watch.from) / 1000) }));
      done = state.still >= 3 || state.seconds > 900;
      if (!done && state.seconds % 60 < 6) console.log('   ', g.name, JSON.stringify(state));
    }
    // what a frame costs: records drawn, and the passes when the adapter has clocks
    state.cost = await page.evaluate(() => { window.watch.stop = true; const t = window.__galaxySession.telemetry(), p = t.gpuPasses?.subpasses ?? {}; return { splats: t.activeSplatCount, ms: Object.fromEntries(Object.entries(p).filter(([, v]) => v > 20).map(([k, v]) => [k, Math.round(v)])) }; });
    await page.locator('#galaxy-canvas').screenshot({ path: path.join(out, g.name + '.png') });
    console.log(g.name, `${((Date.now() - t) / 1000).toFixed(0)} s`, JSON.stringify(state));
  }
} finally { await browser.close(); await server.close(); }
