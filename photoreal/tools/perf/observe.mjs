// Default launch view. Pass --webkit for the iPhone WebKit project on the host GPU.
import { chromium, webkit, devices } from '@playwright/test';
import { acquireLock, buildAndServe } from './lib.mjs';
const safari = process.argv.includes('--webkit');
const server = await buildAndServe();
let browser, lock;
try {
  if (process.env.GALAXY_GPU_LOCK) lock = await acquireLock(process.env.GALAXY_GPU_LOCK);
  browser = safari ? await webkit.launch() : await chromium.launch({
    channel: 'chrome',
    args: [
      '--enable-unsafe-webgpu',
      '--enable-webgpu-developer-features',
      '--use-angle=metal',
      '--ignore-gpu-blocklist',
    ],
  });
  for (const mobile of safari ? [true] : [false, true]) {
    const page = await browser.newPage(safari ? devices['iPhone 13'] : {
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
    if (mobile && !safari) {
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
    // Per-pass GPU timestamps are recorded only on request (?profile=1).
    await page.goto(server.url + (process.argv.includes('--g2') ? '?g2=1&profile=1' : '?profile=1'));
    await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, {
      timeout: 90000,
    });
    if (process.argv.includes('--proof')) {
      for (const fly of [false, true]) {
        for (const frame of [40, 80]) {
          const result = await page.evaluate(rasterDigest, { fly, frame });
          console.log(JSON.stringify({ mobile, fly, frame, ...result }));
        }
      }
      await page.close();
      continue;
    }
    for (const fly of process.argv.includes('--orbit') ? [false] : [false, true]) {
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
          const tasks = [];
          const observer = PerformanceObserver.supportedEntryTypes.includes('longtask')
            ? new PerformanceObserver(list => tasks.push(...list.getEntries()))
            : null;
          observer?.observe({ type: 'longtask' });
          const samples = [],
            camera = v.getState().camera;
          if (!r.device || r.telemetry?.captureMode) throw Error('Requires interactive WebGPU');
          let pass, violation;
          const render = r.render.bind(r);
          r.render = (...args) => {
            const start = performance.now(),
              t = render(...args);
            if (r.canvas.width !== innerWidth || r.canvas.height !== innerHeight ||
                r.telemetry.renderScale !== 1 || r.telemetry.gpuTier !== 0 ||
                r.telemetry.catalogueReduced || t.starfield.budgetExhausted)
              violation = 'Frame budget requires full-quality output throughout motion';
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
            if (violation) throw Error(violation);
            const c = camera,
              i = samples.length;
            if (fly) c.flyPos = [1 + i * 0.0003, 0, 0.05];
            else c.azDeg = az + i * 0.03;
          }
          r.render = render;
          await r.device.queue.onSubmittedWorkDone();
          const rows = samples.slice(40, 101);
          tasks.push(...(observer?.takeRecords() ?? []));
          observer?.disconnect();
          const longTasks = observer
            ? tasks.filter(t => t.startTime >= rows[0].start && t.startTime < rows.at(-1).start).length
            : null;
          const { requestedPairs, maxTileDemand, rejectedPairs, excessPairs, spillTiles } =
            await r.readTileDiagnostics();
          if (rejectedPairs || excessPairs) throw Error('Tile scatter count mismatch');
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
            longTasks, requestedPairs, maxTileDemand, spillTiles,
            fps: 60000 / (rows.at(-1).start - rows[0].start),
            size: [r.canvas.width, r.canvas.height],
            ...r.telemetry,
            ...stats,
          };
        },
        { fly, ideal: process.argv.includes('--ideal') },
      );
      console.log(JSON.stringify({ engine: safari ? 'webkit' : 'chrome', mobile, fly, ...result }));
      if (result.fps < (mobile ? 30 : 60)) process.exitCode = 1;
    }
    await page.close();
  }
} finally {
  lock?.release();
  await browser?.close();
  await server.close();
}

// Read the interactive display path independently of the timed run. A linear
// snapshot can select different support radii and point-star reconstruction.
async function rasterDigest({ fly, frame }) {
  const r = window.__galaxyRenderer;
  const v = window.__galaxyViewer;
  // Interactive freeze holds the previous detector frame. Pin it explicitly
  // and exclude wall-clock exposure adaptation from the display comparison.
  r.detectorFrame = 7;
  v.setObs({ presentMode: 1, freezeDetectorNoise: true, autoExposure: false, exposureProgram: false });
  const canvas = document.createElement('canvas');
  canvas.width = r.canvas.width;
  canvas.height = r.canvas.height;
  const ctx = canvas.getContext('2d');
  if (fly) v.setCameraMode('fly');
  v.setCamera(fly ? { flyPos: [1 + frame * 0.0003, 0, 0.05] } : { azDeg: frame * 0.03 });
  v.setContinuousRender(true);
  const render = r.render;
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Frame timeout')), 90000);
      let n = 0;
      r.render = function (...args) {
        const telemetry = render.apply(this, args);
        if (++n === 10) {
          // Copy before the browser presents and discards the GPU canvas.
          ctx.drawImage(r.canvas, 0, 0);
          clearTimeout(timer);
          resolve();
        }
        return telemetry;
      };
    });
  } finally {
    r.render = render;
    v.setContinuousRender(false);
  }
  const { width, height } = r.canvas;
  const size = width * height * 16;
  const staging = r.device.createBuffer({
    size: 2 * size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  try {
    const encoder = r.device.createCommandEncoder();
    encoder.copyBufferToBuffer(r.resources.fgEmissionBuf, 0, staging, 0, size);
    encoder.copyBufferToBuffer(r.resources.fgTransBuf, 0, staging, size, size);
    r.device.queue.submit([encoder.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const digest = async data => {
      const hash = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('');
    };
    const pixels = ctx.getImageData(0, 0, width, height).data;
    if (!pixels.some((x, i) => i % 4 !== 3 && x)) throw Error('Empty display capture');
    return {
      width, height,
      sha256: await digest(staging.getMappedRange()),
      displaySha256: await digest(pixels),
    };
  } finally {
    staging.destroy();
  }
}
