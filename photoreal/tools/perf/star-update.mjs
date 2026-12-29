// Run against a production preview with exclusive GPU access. The first
// visible update includes edit handling, queue completion and a paint opportunity.
import {chromium} from '@playwright/test';
import {strict as assert} from 'node:assert';

const browser = await chromium.launch({
  channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({viewport: {width: 1280, height: 800}});
  // Per-pass GPU timestamps are recorded only on request.
  const url = new URL(process.argv[2] ?? 'http://127.0.0.1:4173/');
  url.searchParams.set('profile', '1');
  await page.goto(url.href);
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, {timeout: 120000});
  await page.evaluate(async () => {
    const v = window.__galaxyViewer;
    v.setGuiVisible(false);
    v.setObs({freezeDetectorNoise: true});
    v.setCameraMode('fly');
    v.setCamera({flyPos: [1.7346153846153847, 0, .0044], flyQuat: [.5, -.5, .5, .5], fovYDeg: 40});
    for (let i = 0; i < 150; i++) await new Promise(requestAnimationFrame);
    await window.__galaxyRenderer.waitForGpuIdle();
  });
  await page.locator('#galaxy-canvas').screenshot();
  const result = await page.evaluate(async () => {
    const v = window.__galaxyViewer;
    const before = v.getState().lastTelemetry.modelRebuilds;
    const dust = v.getState().params.dust * 1.3;
    const submit = GPUQueue.prototype.submit;
    const renderer = window.__galaxyRenderer;
    let first;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Edit did not finish')), 30000);
      GPUQueue.prototype.submit = function (...args) {
        submit.apply(this, args);
        const end = performance.now();
        // Telemetry is published synchronously after the render submits.
        queueMicrotask(() => {
          const t = v.getState().lastTelemetry;
          if (!t.dustAccumulating && t.modelRebuilds <= before) return;
          if (first && t.dustAccumulating) return;
          const passes = renderer.submittedTimings;
          const done = this.onSubmittedWorkDone().then(() => performance.now());
          const sample = (async () => {
            const completion = await done;
            await new Promise(requestAnimationFrame);
            return {progressive: !!t.dustAccumulating, paintMs: performance.now() - start,
              submitMs: end - start, gpuMs: completion - end, completionMs: completion - start,
              passes: await passes, cpu: t.cpuStages, hits: t.starfield.cellHits, misses: t.starfield.cellMisses};
          })();
          first ??= sample;
          if (t.dustAccumulating) return;
          GPUQueue.prototype.submit = submit;
          Promise.all([first, sample]).then(([initial, refined]) => {
            clearTimeout(timeout);
            resolve({initial, refined: initial === refined ? undefined : refined});
          }, reject);
        });
      };
      const start = performance.now();
      v.setParams({dust});
    });
  });
  console.log(JSON.stringify(result, null, 2));
  const budget = Number(process.env.UPDATE_BUDGET_MS ?? 100);
  assert(result.initial.paintMs < budget, `First update exceeded ${budget} ms`);
} finally {
  await browser.close();
}
