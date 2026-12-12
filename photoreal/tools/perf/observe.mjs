// Run from photoreal. Pass --default for the unmodified launch survey.
import { chromium } from '@playwright/test';
import { acquireLock, buildAndServe } from './lib.mjs';
const server = await buildAndServe();
let browser, lock;
try {
  if (process.env.GALAXY_GPU_LOCK) lock = await acquireLock(process.env.GALAXY_GPU_LOCK);
  browser = await chromium.launch({
    channel: 'chrome',
    args: [
      '--enable-unsafe-webgpu',
      '--enable-webgpu-developer-features',
      '--use-angle=metal',
      '--ignore-gpu-blocklist',
    ],
  });
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1920, height: 1080 },
      deviceScaleFactor: mobile ? 3 : 1,
      isMobile: mobile,
      hasTouch: mobile,
    });
    page.on('pageerror', (e) => {
      console.error(e);
      process.exitCode = 1;
    });
    page.on('console', (m) => {
      if (m.type() === 'error') {
        console.error(m.text());
        process.exitCode = 1;
      }
    });
    if (mobile) {
      await (
        await page.context().newCDPSession(page)
      ).send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.addInitScript(() => {
        const request = navigator.gpu.requestAdapter.bind(navigator.gpu);
        navigator.gpu.requestAdapter = () => request({ powerPreference: 'low-power' });
        // Model half GPU throughput by pacing queue completions against the last measured span.
        const fence = GPUQueue.prototype.onSubmittedWorkDone;
        let end = 0;
        GPUQueue.prototype.onSubmittedWorkDone = function () {
          const span = window.__galaxyRenderer?.lastGpuPassTimings?.gpuSpanMs ?? 0;
          end = Math.max(performance.now(), end) + 2 * span;
          const deadline = end;
          return fence
            .call(this)
            .then(
              () =>
                new Promise((resolve) =>
                  setTimeout(resolve, Math.max(0, deadline - performance.now())),
                ),
            );
        };
      });
    }
    await page.goto(server.url);
    await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, {
      timeout: 90000,
    });
    for (const fly of [false, true]) {
      const result = await page.evaluate(
        async ({ fly, ideal }) => {
          const r = window.__galaxyRenderer,
            v = window.__galaxyViewer;
          v.setObs(
            ideal
              ? { presentMode: 1, cameraPreset: 'ideal_space', viewSurveyMode: 'mode_a' }
              : { presentMode: 1 },
          );
          v.setContinuousRender(true);
          if (fly) v.setCameraMode('fly');
          const samples = [],
            camera = v.getState().camera;
          if (!r.device || r.telemetry?.captureMode) throw Error('Requires interactive WebGPU');
          let pass;
          const render = r.render.bind(r);
          r.render = (...args) => {
            const start = performance.now(),
              t = render(...args);
            const sample = { start, cpu: t.frameMs, stars: t.activeSplatCount, ...t.cpuStages };
            if (t.gpuPasses && t.gpuPasses !== pass) {
              pass = t.gpuPasses;
              Object.assign(sample, pass, pass.subpasses);
            }
            if (!t.hasTimestampQuery)
              r.device.queue
                .onSubmittedWorkDone()
                .then(() => (sample.fence = performance.now() - start));
            samples.push(sample);
            return t;
          };
          const az = camera.azDeg;
          const deadline = performance.now() + 120000;
          while (samples.length < 101) {
            if (performance.now() > deadline) throw Error('Frame timeout');
            await new Promise(requestAnimationFrame);
            const c = camera,
              i = samples.length;
            if (fly) c.flyPos = [1 + i * 0.0003, 0, 0.05];
            else c.azDeg = az + i * 0.03;
          }
          r.render = render;
          await r.device.queue.onSubmittedWorkDone();
          const rows = samples.slice(40);
          const stats = {};
          for (const k of new Set(rows.flatMap(Object.keys))) {
            const a = rows
              .map((s) => s[k])
              .filter(Number.isFinite)
              .sort((a, b) => a - b);
            if (k !== 'start' && a.length) stats[k] = +a[a.length >> 1].toFixed(3);
          }
          return {
            camera: camera.deviceId ?? v.getState().obs.cameraPreset,
            fps: +(60000 / (rows.at(-1).start - rows[0].start)).toFixed(2),
            size: [r.canvas.width, r.canvas.height],
            ...r.telemetry,
            ...stats,
          };
        },
        { fly, ideal: !process.argv.includes('--default') },
      );
      console.log(JSON.stringify({ mobile, fly, ...result }));
      if (Math.round(result.fps) < (mobile ? 30 : 60)) process.exitCode = 1;
    }
    // A reduced motion preview must return to native size after input stops.
    await page.evaluate(() => window.__galaxyViewer.setContinuousRender(false));
    await page.waitForFunction(() => {
      const r = window.__galaxyRenderer;
      return (
        !r.telemetry?.renderScale ||
        r.telemetry.gpuTier ||
        (r.canvas.width === innerWidth && r.canvas.height === innerHeight)
      );
    });
    await page.close();
  }
} finally {
  lock?.release();
  await browser?.close();
  await server.close();
}
