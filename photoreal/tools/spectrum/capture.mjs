// Pictures of the running renderer at any wavelength, through the headless session:
//   node tools/spectrum/capture.mjs OUTPUT_DIR jobs.json
// A job: {id, preset?, params?, camera?, survey?, obs?, bands?: [{um, width?} x3], width?, height?, dpr?, root? (another checkout)}.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [out, jobFile] = process.argv.slice(2);
if (!jobFile) throw Error('usage: capture.mjs OUTPUT_DIR jobs.json');
mkdirSync(out, { recursive: true });
const here = fileURLToPath(new URL('../..', import.meta.url));
const servers = new Map();
async function serve(root) {
  if (servers.has(root)) return servers.get(root).resolvedUrls.local[0];
  const server = await createServer({
    root, configFile: false, envFile: false, cacheDir: join(out, '.vite', String(servers.size)),
    define: { __ROSSE_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) },
    server: { host: '127.0.0.1', port: 0, hmr: false, fs: { strict: false } }, logLevel: 'error',
  });
  servers.set(root, server);
  await server.listen();
  return server.resolvedUrls.local[0];
}
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
  for (const job of JSON.parse(readFileSync(jobFile, 'utf8'))) {
    const page = await browser.newPage({ viewport: { width: job.width ?? 1512, height: job.height ?? 945 }, deviceScaleFactor: job.dpr ?? 1 });
    page.on('pageerror', (e) => console.error(job.id, e.message));
    page.on('console', (m) => { if (m.type() === 'error') console.error(job.id, m.text().slice(0, 600)); });
    await page.goto(await serve(job.root ? resolve(job.root) : here) + 'headless.html');
    await page.waitForFunction(() => window.__galaxySession, null, { timeout: 120000 });
    const notes = await page.evaluate((j) => {
      const s = window.__galaxySession;
      s.setScene({ preset: j.preset ?? 'milky_way', params: j.params });
      const view = structuredClone(s.state().camera);
      if (j.survey) s.setInstrument({ surveyPreset: j.survey });
      s.setInstrument({ obs: { freezeDetectorNoise: true, ...j.obs } });
      const notes = j.bands ? s.observeBands(j.bands) : [];
      // A new distance moves the camera to frame the target: go back to the preset's own view.
      s.setCamera(j.camera ?? view);
      return notes;
    }, job);
    // The dust tree and the dust texture load after the scene; a picture before them has no dust and no gas.
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => {
      const ready = globalThis.__vtReady === true && globalThis.__dustFieldReady === true, now = performance.now();
      if (!ready) globalThis.__readySince = 0;
      else globalThis.__readySince ||= now;
      return ready && now - globalThis.__readySince > 1500;
    }, null, { timeout: 90000, polling: 250 });
    await page.waitForTimeout(job.settle ?? 8000);
    await page.screenshot({ path: join(out, job.id + '.png') });
    writeFileSync(join(out, job.id + '.txt'), notes.join('\n'));
    console.log(job.id, notes.length ? '\n  ' + notes.join('\n  ') : '');
    await page.close();
  }
} finally {
  await browser?.close();
  for (const s of servers.values()) await s.close();
}
