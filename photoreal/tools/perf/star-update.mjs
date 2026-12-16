// Run against a production preview with exclusive GPU access. The first
// submission and queue drain have independent budgets (milliseconds).
import {chromium} from '@playwright/test';
import {strict as assert} from 'node:assert';

const browser = await chromium.launch({
  channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({viewport: {width: 1280, height: 800}});
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:4173/');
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
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Edited frame never submitted')), 10000);
      GPUQueue.prototype.submit = function (...args) {
        submit.apply(this, args);
        const end = performance.now();
        // Telemetry is published synchronously after the render submits.
        queueMicrotask(() => {
          const t = v.getState().lastTelemetry;
          if (t.modelRebuilds <= before) return;
          GPUQueue.prototype.submit = submit;
          this.onSubmittedWorkDone().then(() => {
            const done = performance.now();
            clearTimeout(timeout);
            resolve({submitMs: end - start, gpuMs: done - end, completionMs: done - start,
              hits: t.starfield.cellHits, misses: t.starfield.cellMisses});
          }, reject);
        });
      };
      const start = performance.now();
      v.setParams({dust});
    });
  });
  console.log(result);
  const submitBudget = Number(process.env.SUBMIT_BUDGET_MS ?? 100);
  const gpuBudget = Number(process.env.GPU_BUDGET_MS ?? 100);
  const failures = [];
  if (!(result.submitMs < submitBudget)) failures.push(`submission exceeded ${submitBudget} ms`);
  if (!(result.gpuMs < gpuBudget)) failures.push(`GPU queue completion exceeded ${gpuBudget} ms`);
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
