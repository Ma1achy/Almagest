// Start a production preview first. Pass the base URL as argument one.
// Set TMPDIR and HOME on the external volume before launching Playwright.
import { chromium } from '@playwright/test';

const origin = process.argv[2] ?? 'http://127.0.0.1:4173';
const edits = {
  warm: { preset: 'barred' },
  preset: { preset: 'spiral' },
  mass: { params: { intrinsicLum1e6LsunR: 23000 } },
  // Set DIRECT_GAS=1 on builds exposing the independent gas fraction.
  ...(process.env.DIRECT_GAS
    ? { gasFraction: { params: { gasFraction: .32 } } }
    : { gasProxy: { params: { knots: .62 } } }),
  bar: { params: { bar: .6 } },
  arms: { params: { arms: 3 } },
  seed: { params: { seed: 797 } },
  merger: { preset: 'antennae_merger', params: { mTime: 6 } },
  time: { params: { mTime: 6.1 } },
};
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-crash-reporter'],
});
try {
  console.log('mobile,iteration,edit,firstMs,settledMs,frames,stellarBudget');
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile,
    });
    if (mobile) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    }
    // GPU completion is an upper bound on render work, not a display scan-out timestamp.
    await page.addInitScript(() => {
      const submit = GPUQueue.prototype.submit;
      window.submissions = 0;
      GPUQueue.prototype.submit = function (...args) {
        submit.apply(this, args);
        window.submissions++;
        window.lastQueue = this;
      };
    });
    await page.goto(new URL('headless.html', origin).href);
    await page.waitForFunction(() => window.__galaxySession && window.lastQueue, undefined, { timeout: 60000 });
    for (let iteration = 0; iteration < 4; iteration++) {
      for (const [name, scene] of Object.entries(edits)) {
        const timing = await page.evaluate(async patch => {
          const api = window.__galaxySession;
          api.setInstrument({ obs: { freezeDetectorNoise: true, exposureProgram: 'M' } });
          let previous = window.submissions, first;
          const start = performance.now();
          api.setScene(patch);
          for (let frames = 1; frames <= 250; frames++) {
            await new Promise(requestAnimationFrame);
            if (previous === window.submissions) continue;
            previous = window.submissions;
            const t = api.telemetry();
            await window.lastQueue.onSubmittedWorkDone();
            const elapsed = performance.now() - start;
            first ??= elapsed;
            if (!t.hierarchy.spawnsThisFrame && !t.starfield.budgetExhausted && !t.starfield.fadingIn) {
              return [first, elapsed, frames, api.state().params.nStellar];
            }
          }
          throw new Error('Scene did not settle within 250 frames');
        }, process.env.FRESH ? {
          ...scene, params: { ...scene.params, kpcPerUnit: 4 + iteration * .04 },
        } : scene);
        console.log([+mobile, iteration, name, ...timing].join(','));
      }
    }
    if (process.env.ORBIT) {
      const fps = await page.evaluate(async () => {
        const api = window.__galaxySession;
        api.setScene({ preset: 'spiral' });
        const frame = () => new Promise(requestAnimationFrame);
        for (let i = 0; i < 15; i++) await frame();
        await window.lastQueue.onSubmittedWorkDone();
        const start = performance.now();
        let frames = 0;
        for (let i = 0; i < 90; i++) {
          const previous = window.submissions;
          api.setCamera({ mode: 'orbit', azDeg: i * .25 });
          await frame();
          if (window.submissions > previous) frames++;
        }
        await window.lastQueue.onSubmittedWorkDone();
        return frames * 1000 / (performance.now() - start);
      });
      console.error({ mobile, fps });
    }
    await page.close();
  }
} finally {
  await browser.close();
}
