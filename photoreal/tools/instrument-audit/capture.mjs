// node tools/instrument-audit/capture.mjs OUTPUT_DIR [job ids...]
// Render each instrument job through the headless session and save the
// noise-free optics tap and the calibrated detector tap, both in signed
// nMgy per product pixel, as three float32 planes plus a JSON sidecar.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIELD, jobs } from './jobs.mjs';
import { freePort } from '../free-port.mjs';

const [out, ...only] = process.argv.slice(2);
if (!out) throw Error('usage: capture.mjs OUTPUT_DIR [ids]');
mkdirSync(out, { recursive: true });
const root = fileURLToPath(new URL('../..', import.meta.url));
const server = await createServer({
  root, configFile: false, envFile: false, cacheDir: join(out, 'vite'),
  define: { __ROSSE_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) },
  server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false },
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome', args: [
    '--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-crash-reporter',
  ] });
  const page = await browser.newPage({ viewport: { width: 384, height: 384 } });
  page.on('pageerror', (e) => console.error(e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 400)); });
  await page.goto(server.resolvedUrls.local[0] + 'headless.html');
  await page.waitForFunction(() => window.__galaxySession, null, { timeout: 120000 });
  for (const job of jobs) {
    if (only.length && !only.includes(job.id)) continue;
    for (const kind of ['field', 'star']) {
      const t0 = Date.now();
      const result = await page.evaluate(async ({ j, kind, size }) => {
        const s = window.__galaxySession;
        const { instrumentFor } = await import('/src/rosse-core/camera-state.ts');
        s.setScene({ preset: 'spiral', params: kind === 'star'
          ? { subjectMode: 'star', starSubjectBright: 1.5, intrinsicLum1e6LsunR: 2.4e7 } : { subjectMode: 'galaxy' } });
        s.setInstrument({ surveyPreset: j.survey, obs: {
          cameraPreset: j.camera, autoExposure: false, exposureProgram: undefined,
          enableDeepField: kind === 'field', enableForegroundStars: kind === 'field',
          freezeDetectorNoise: true, eclipticLatitudeDeg: j.elat, artefactMode: 'none',
          ...(j.seconds ? { exposureTimeSec: j.seconds, stackCount: j.stack } : {}),
        } });
        s.setCamera({ inclDeg: 0, paDeg: 0, galacticLatitudeDeg: j.glat,
          panGal: kind === 'star' ? [0, 0, 0] : [10, 0, 0] });
        const { obs } = s.state();
        const device = instrumentFor(obs);
        const taps = {};
        for (const stage of ['optics', 'calibrated']) {
          const r = await s.readback({ width: size, height: size, stage, geometryPolicy: 'literal',
            pixelScaleArcsec: j.scale });
          taps[stage] = r.b64;
        }
        return { taps, bands: obs.bandIds, camera: device.presetId,
          seconds: obs.exposureTimeSec ?? device.exposureTimeSec, stack: obs.stackCount ?? device.stackCount,
          native: 206.264806247 * device.pixelSizeUm / (device.focalLengthM * 1000) };
      }, { j: job, kind, size: FIELD });
      const { taps, ...meta } = result;
      for (const [stage, b64] of Object.entries(taps))
        writeFileSync(join(out, `${job.id}-${kind}-${stage}.f32`), Buffer.from(b64, 'base64'));
      writeFileSync(join(out, `${job.id}-${kind}.json`), JSON.stringify({ ...job, kind, size: FIELD, ...meta }));
      console.log(job.id, kind, meta.camera, meta.bands.join(','), (Date.now() - t0) + ' ms');
    }
  }
  await page.close();
} finally {
  await browser?.close();
  await server.close();
}
