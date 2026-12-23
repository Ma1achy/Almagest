// Census galaxies in the live renderer on software WebGPU, one at a time: node live.mjs <params.json> <out folder> [px]
// Run from a working copy whose start-up deadline in gpu/context.ts is raised (docs/cloud-render.md).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { buildAndServe } from '../../perf/lib.mjs';
const [file, out, px = '256'] = process.argv.slice(2), list = JSON.parse(fs.readFileSync(file, 'utf8')), server = await buildAndServe();
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: +px, height: +px } });
  page.setDefaultTimeout(900000); page.on('pageerror', e => console.log(String(e)));
  await page.goto(server.url + 'headless.html'); await page.waitForFunction(() => window.__galaxySession);
  fs.mkdirSync(out, { recursive: true });
  for (const g of list) {
    const t = Date.now();
    const state = await page.evaluate(async p => {
      const s = window.__galaxySession; s.setScene({ params: p }); s.setCamera({ inclDeg: 55, azDeg: 20, zoom: 0.9 });
      let still = 0;
      for (let i = 0; i < 30 && still < 3; i++) { await new Promise(requestAnimationFrame); still = s.telemetry().dustAccumulating ? 0 : still + 1; }
      return { drawn: s.state().params.starFormationRate };
    }, g.params);
    await page.locator('#galaxy-canvas').screenshot({ path: path.join(out, g.name + '.png') });
    console.log(g.name, `${((Date.now() - t) / 1000).toFixed(0)} s`, JSON.stringify(state));
  }
} finally { await browser.close(); await server.close(); }
