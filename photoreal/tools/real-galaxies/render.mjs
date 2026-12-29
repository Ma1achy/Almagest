// Render the real-galaxy presets for the comparison sheets and time each
// preset load. Builds the current tree, serves headless.html and drives
// window.__galaxySession. Linear readbacks go to scratch, never the repo.
//   node tools/real-galaxies/render.mjs --out <dir> [--browser chromium|webkit]
//        [--only real_m31,...] [--timing-only]
// Set GALAXY_GPU_LOCK to share the perf harness GPU lock.
import fs from 'node:fs';
import path from 'node:path';
import { chromium, webkit, devices } from '@playwright/test';
import { acquireLock, buildAndServe } from '../perf/lib.mjs';
const FIELDS = JSON.parse(fs.readFileSync(new URL('./fields.json', import.meta.url), 'utf8'));

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
};
const out = arg('out');
if (!out) throw new Error('--out <dir> is required');
const browserName = arg('browser', 'chromium');
const only = arg('only', '')?.split(',').filter(Boolean);
const timingOnly = process.argv.includes('--timing-only');
const ids = Object.keys(FIELDS).filter(id => !only.length || only.includes(id));

// Same bands in the render and the reference cutouts (fetch_refs.py).
const BAND_SETS = {
  galex: ['galex.fuv', 'galex.nuv', 'galex.nuv'],
  optical: ['sdss.g', 'sdss.r', 'sdss.i'],
  wise12: ['wise.w1', 'wise.w2', 'wise.w2'],
  wise3: ['wise.w3', 'wise.w3', 'wise.w3'],
};

const lock = process.env.GALAXY_GPU_LOCK ? await acquireLock(path.resolve(process.env.GALAXY_GPU_LOCK)) : null;
const server = await buildAndServe();
const mobile = browserName === 'webkit';
const browser = mobile
  ? await webkit.launch()
  : await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] });
const timings = [];
try {
  const context = mobile ? await browser.newContext({ ...devices['iPhone 13'] })
    : await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.on('console', m => { if (m.type() === 'error') console.error('[page]', m.text()); });
  // GPU completion bounds the render work (tools/perf/stellar-edits.mjs).
  await page.addInitScript(() => {
    const submit = GPUQueue.prototype.submit;
    window.submissions = 0;
    GPUQueue.prototype.submit = function (...args) {
      submit.apply(this, args);
      window.submissions++;
      window.lastQueue = this;
    };
  });
  await page.goto(new URL('headless.html', server.url).href);
  await page.waitForFunction(() => window.__galaxySession && window.lastQueue, undefined, { timeout: 120000 });
  const backend = await page.evaluate(() => window.__galaxySession.backend);
  console.error(`${browserName}: backend ${backend}`);
  for (let iteration = 0; iteration < 3; iteration++) {
    for (const id of ids) {
      const t = await page.evaluate(async preset => {
        const api = window.__galaxySession;
        api.setInstrument({ obs: { freezeDetectorNoise: true, exposureProgram: 'M' } });
        // Start from a different scene so every load regenerates.
        api.setScene({ preset: 'spiral' });
        for (let i = 0; i < 30; i++) await new Promise(requestAnimationFrame);
        await window.lastQueue.onSubmittedWorkDone();
        let previous = window.submissions, first;
        const start = performance.now();
        api.setScene({ preset });
        for (let frames = 1; frames <= 400; frames++) {
          await new Promise(requestAnimationFrame);
          if (previous === window.submissions) continue;
          previous = window.submissions;
          const tel = api.telemetry();
          await window.lastQueue.onSubmittedWorkDone();
          const elapsed = performance.now() - start;
          first ??= elapsed;
          if (!tel.hierarchy.spawnsThisFrame && !tel.starfield.budgetExhausted && !tel.starfield.fadingIn) {
            return { firstMs: first, settledMs: elapsed, frames, kpcPerUnit: api.state().params.kpcPerUnit,
              distanceMpc: api.state().obs.distanceMpc };
          }
        }
        throw new Error(`${preset} did not settle within 400 frames`);
      }, id);
      timings.push({ browser: browserName, backend, iteration, id, ...t });
      console.error(JSON.stringify(timings.at(-1)));
    }
  }
  if (!timingOnly) {
    for (const id of ids) {
      const f = FIELDS[id];
      const dir = path.join(out, id);
      fs.mkdirSync(dir, { recursive: true });
      const meta = { id, pixscale: f.pixscale, width: f.size, height: f.size, sets: {} };
      for (const [name, bandIds] of [...Object.entries(BAND_SETS), ['tau', null]]) {
        const r = await page.evaluate(async ({ preset, bandIds, size, pixscale }) => {
          const api = window.__galaxySession;
          api.setScene({ preset });
          // The harness wants the galaxy alone; Earth-foreground stars are
          // in both the render and the reference, so leave them on.
          for (let i = 0; i < 40; i++) await new Promise(requestAnimationFrame);
          const opts = { width: size, height: size, pixelScaleArcsec: pixscale };
          if (bandIds) opts.bandIds = bandIds; else opts.stage = 'tauV';
          const rb = await api.readback(opts);
          return { ...rb, kpcPerUnit: api.state().params.kpcPerUnit };
        }, { preset: id, bandIds, size: f.size, pixscale: f.pixscale });
        if (r.kpcPerUnit === undefined) throw new Error(`${id}: preset did not load (no kpcPerUnit)`);
        fs.writeFileSync(path.join(dir, `${name}.f32`), Buffer.from(r.b64, 'base64'));
        meta.sets[name] = { bandIds, shape: r.shape, fluxUnit: r.fluxUnit, pixelScaleArcsec: r.pixelScaleArcsec };
      }
      fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 1));
      console.error(`${id}: readbacks written`);
    }
  }
  await context.close();
} finally {
  await browser.close();
  await server.close();
  lock?.release();
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, `timings-${browserName}.json`), JSON.stringify(timings, null, 1));
