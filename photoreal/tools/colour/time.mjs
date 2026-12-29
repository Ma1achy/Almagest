// GPU time per moving frame, and time to settle, of the Hubble recipe with and without its fourth filter:
//   GPU_EXCLUSIVE=1 gpulock.sh node tools/colour/time.mjs NEW_ROOT [OLD_ROOT] [view,view]
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { join } from 'node:path';

const [root, old, views = 'sun,face'] = process.argv.slice(2);
const arms = [['with F658N', root, 1], ['without', root, 0], ...(old ? [['before', old, null]] : [])];
const servers = new Map();
for (const r of new Set(arms.map(a => a[1]))) {
  const s = await createServer({ root: r, configFile: false, envFile: false, cacheDir: join(process.env.TMPDIR, 'vite-time-' + process.pid + '-' + servers.size),
    define: { __ROSSE_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error' });
  await s.listen();
  servers.set(r, s);
}
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
try {
  for (const view of views.split(',')) {
    const out = arms.map(() => ({ move: [], settle: [] }));
    for (let round = 0; round < 3; round++) for (const [k, [name, r, strength]] of arms.entries()) {
      const page = await browser.newPage({ viewport: { width: 1512, height: 945 }, deviceScaleFactor: 2 });
      page.on('pageerror', (e) => console.error(name, e.message));
      await page.goto(servers.get(r).resolvedUrls.local[0] + 'headless.html');
      await page.waitForFunction(() => window.__galaxySession, null, { timeout: 120000 });
      const res = await page.evaluate(async ({ view, strength }) => {
        const s = window.__galaxySession, m = await import('/tests/motion-paths.ts');
        s.setScene({ preset: 'milky_way' });
        s.setInstrument({ surveyPreset: 'hst_true_halpha', obs: { freezeDetectorNoise: true, ...(strength === null ? {} : { extraFilterStrength: strength }) } });
        s.setCamera(m.origin(view, s.state().params));
        s.setCamera({ width: innerWidth * devicePixelRatio, height: innerHeight * devicePixelRatio });
        const path = m.trajectory(view, structuredClone(s.state().camera));
        const frame = () => new Promise(requestAnimationFrame);
        const settle = async () => {
          const t0 = performance.now(); let quiet = t0;
          while (performance.now() - quiet < 700 && performance.now() - t0 < 30000) {
            await frame();
            if (s.telemetry()?.dustAccumulating !== false || globalThis.__vtReady === false) quiet = performance.now();
          }
          return quiet - t0;
        };
        await settle(); await new Promise(r => setTimeout(r, 4000)); await settle();
        const spans = [];
        let last;
        for (let i = 0; i < 150; i++) {
          s.setCamera(path[i % path.length].pose);
          await frame();
          const g = s.telemetry()?.gpuPasses;
          if (i > 20 && g && g !== last) { last = g; spans.push(g.gpuSpanMs); }
        }
        return { move: spans, settle: await settle(), passes: last };
      }, { view, strength });
      out[k].move.push(...res.move); out[k].settle.push(res.settle);
      if (round === 0) console.log(view, name, JSON.stringify(res.passes));
      await page.close();
    }
    arms.forEach(([name], k) => console.log(`${view} ${name}: moving ${median(out[k].move).toFixed(2)} ms GPU a frame (${out[k].move.length} frames), settled after ${median(out[k].settle).toFixed(0)} ms`));
  }
} finally { await browser.close(); for (const s of servers.values()) await s.close(); }
process.exit(0);
