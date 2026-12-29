// light_at of the shader against the CPU, and thin lit rims against a finer picture, the horizon from 10 m in motion, a flight from 1 cm to 100,000 km and back: node tools/body/check.mjs   (SOFTWARE=1: Chrome's software adapter)
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { freePort } from '../free-port.mjs';

const server = await createServer({ root: fileURLToPath(new URL('../..', import.meta.url)), configFile: false, envFile: false, logLevel: 'error',
  cacheDir: join(tmpdir(), `vite-body-${process.pid}`), server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null, fs: { strict: false } } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
    ...process.env.SOFTWARE === '1' ? ['--use-webgpu-adapter=swiftshader'] : ['--use-angle=metal']] });
  const page = await browser.newPage(), url = server.resolvedUrls.local[0];
  await page.route('**/blank', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(url + 'blank');
  console.log(JSON.stringify(await page.evaluate(async () => { const t = await import('/tests/body/gpu.ts'); return [await t.compareLight(), await t.compareRim(), await t.compareHorizon(), await t.compareFlight()]; }), null, 1));
} finally { await browser?.close(); await server.close(); }
