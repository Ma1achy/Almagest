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
    const state = await page.evaluate(async ({ params: p, view }) => {
      const s = window.__galaxySession; s.setScene({ params: p }); s.setCamera({ inclDeg: view, azDeg: 20, zoom: 0.9 });
      let still = 0, drawn = 0;
      const submit = GPUQueue.prototype.submit; GPUQueue.prototype.submit = function (...a) { drawn++; window.queue = this; return submit.apply(this, a); };
      const from = performance.now();
      // no telemetry before the first frame, which takes about a minute here
      while (still < 3 && performance.now() - from < 1200000) { await new Promise(requestAnimationFrame); if (window.queue) await window.queue.onSubmittedWorkDone(); const t = s.telemetry(); still = !t || t.dustAccumulating || performance.now() - from < 60000 ? 0 : still + 1; }
      GPUQueue.prototype.submit = submit;
      return { submits: drawn, settled: still >= 3, seconds: Math.round((performance.now() - from) / 1000), rate: s.state().params.starFormationRate };
    }, { params: g.params, view: g.view ?? 55 });
    await page.locator('#galaxy-canvas').screenshot({ path: path.join(out, g.name + '.png') });
    console.log(g.name, `${((Date.now() - t) / 1000).toFixed(0)} s`, JSON.stringify(state));
  }
} finally { await browser.close(); await server.close(); }
