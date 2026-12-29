// Run against a production headless build. Optional arguments are local
// build URLs, in baseline/candidate order. Keep the same desktop content
// at both viewports. Report raw host times, not the assumed phone factor.
import { chromium } from 'playwright';
import { buildAndServe } from './lib.mjs';

const urls = process.argv.slice(2);
const server = urls.length ? null : await buildAndServe();
if (server) urls.push(server.url);
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu'] });
try {
  for (const mobile of [false, true]) {
    const pages = [];
    for (const url of urls) {
      const page = await browser.newPage({
        viewport: mobile ? { width: 390, height: 844 } : { width: 1920, height: 1080 },
        deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile,
      });
      await page.addInitScript(() => {
        // Include GPU work, not just CPU submission. Presentation by the
        // OS compositor can add another refresh interval.
        const submit = GPUQueue.prototype.submit;
        GPUQueue.prototype.submit = function (...args) {
          submit.apply(this, args);
          window.submission = (window.submission ?? 0) + 1;
          window.lastQueue = this;
        };
      });
      await page.goto(new URL('headless.html', url).href);
      await page.waitForFunction(() => window.__galaxySession?.telemetry());
      pages.push(page);
    }
    for (let run = 0; run < 3; run++) {
      for (const page of run % 2 ? [...pages].reverse() : pages) {
        await page.bringToFront();
        const data = await page.evaluate(async () => {
          const s = window.__galaxySession;
          if (s.backend !== 'webgpu') throw Error(s.backend);
          const raf = () => new Promise(requestAnimationFrame);
          async function edit(patch) {
            const prior = window.submission, t = performance.now();
            let first;
            s.setScene(patch);
            for (let i = 0; i < 240; i++) {
              await raf();
              if (prior === window.submission) continue;
              await window.lastQueue.onSubmittedWorkDone();
              first ??= performance.now() - t;
              const { hierarchy, starfield } = s.telemetry();
              if (!hierarchy.spawnsThisFrame && !starfield.budgetExhausted && !starfield.fadingIn)
                return [first, performance.now() - t];
            }
            throw Error('Refinement did not settle');
          }
          // Hold detector noise and metering fixed to measure regeneration.
          s.setInstrument({ obs: { freezeDetectorNoise: true, exposureProgram: 'M' } });
          await edit({ preset: 'spiral' });
          for (let i = 0; i < 12; i++) await raf();
          const preset = await edit({ preset: 'barred' });
          const { params: p } = s.state();
          const mass = await edit({ params: { intrinsicLum1e6LsunR: p.intrinsicLum1e6LsunR * 10 ** .05 } });
          const knots = await edit({ params: { knots: p.knots + .05 } });
          const bar = await edit({ params: { bar: p.bar - .05 } });
          const arms = await edit({ params: { arms: 3 } });
          const seed = await edit({ params: { seed: 715 } });
          await edit({ preset: 'Merger: long tails' });
          if (!s.state().params.mergerActive) throw Error('Expected a dynamical scene');
          const time = await edit({ params: { mTime: (s.state().params.mTime ?? 10) + .1 } });
          return { preset, mass, knots, bar, arms, seed, time };
        });
        console.log(JSON.stringify({ mobile, build: pages.indexOf(page), run, data }));
      }
    }
    for (const page of pages) await page.close();
  }
} finally {
  await browser.close();
  await server?.close();
}
