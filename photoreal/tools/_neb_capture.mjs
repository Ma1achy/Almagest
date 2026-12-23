// Pictures of the running renderer at any wavelength, through the headless session:
//   node tools/spectrum/capture.mjs OUTPUT_DIR jobs.json
// A job: {id, preset?, params?, camera?, survey?, obs?, bands?: [{um, width?} x3], width?, height?, dpr?, root? (another checkout)}.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { QUERY, guard } from './frame-rest/guard.mjs';

const [out, jobFile] = process.argv.slice(2);
if (!jobFile) throw Error('usage: capture.mjs OUTPUT_DIR jobs.json');
mkdirSync(out, { recursive: true });
const here = fileURLToPath(new URL('..', import.meta.url));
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
  browser = await chromium.launch({ channel: 'chrome', args: [...(process.env.SOFT ? ['--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal']), '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
  for (const job of JSON.parse(readFileSync(jobFile, 'utf8'))) {
    const page = await browser.newPage({ viewport: { width: job.width ?? 1512, height: job.height ?? 945 }, deviceScaleFactor: job.dpr ?? 1 });
    if (process.env.SOFT) await page.addInitScript(() => { const t = window.setTimeout; window.setTimeout = (f, ms, ...a) => t(f, ms === 15000 ? 9e5 : ms, ...a); });
    if (job.noSum) await page.addInitScript(() => { globalThis.__noSum = true; }); if (job.sum) await page.addInitScript(() => { globalThis.__sum = true; });
    if (job.lines) await page.addInitScript((l) => { globalThis.__nebLines = l; }, job.lines);
    if (!process.env.SOFT) await guard(page, job.id, () => { browser?.process?.()?.kill('SIGKILL'); setTimeout(() => process.exit(3), 1000); });
    page.on('pageerror', (e) => console.error(job.id, e.message));
    page.on('console', (m) => { if (m.text().includes('scene build failed')) { console.log('STOP: no scene', m.text().slice(0, 600)); process.exit(3); } if (m.type() !== 'info' && m.type() !== 'debug' && !m.text().includes('404')) console.error(job.id, m.type(), m.text().slice(0, 1500)); });
    await page.goto(await serve(job.root ? resolve(job.root) : here) + 'headless.html' + QUERY);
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
    }, null, { timeout: +(process.env.READY ?? 60000), polling: 250 }).catch(async () => console.log('not ready', await page.evaluate(() => [globalThis.__vtReady, globalThis.__dustFieldReady])));
    await page.waitForTimeout(job.settle ?? 8000);
    if (!process.env.SOFT) await page.waitForFunction(() => window.__galaxySession.telemetry()?.dustAccumulating === false, null, { timeout: 60000, polling: 250 }).catch(() => console.log(job.id, 'still accumulating'));
    for (const view of job.shots ? job.views ?? [null] : []) {
      const pose = view?.camera ?? await page.evaluate(() => structuredClone(window.__galaxySession.state().camera));
      for (const shot of job.shots) {
        await page.evaluate(([x, c]) => { globalThis.__doing = 'shot ' + (x.id ?? ''); const s = window.__galaxySession; globalThis.__nebLines = x.lines ?? 0; globalThis.__hsDbg = x.dbg ?? 0; if (x.survey) s.setInstrument({ surveyPreset: x.survey }); if (x.obs) s.setInstrument({ obs: x.obs }); if (x.raise) s.setInstrument({ obs: { autoExposure: false, exposureScale: s.state().obs.exposureScale * x.raise } }); const e = structuredClone(c); e.flyPos[0] += 1e-6 * (1 + (x.dbg ?? 0)); s.setCamera(e); }, [shot, pose]);
        await page.waitForTimeout(1500);
        await page.waitForFunction(() => window.__galaxySession.telemetry()?.dustAccumulating === false, null, { timeout: 60000, polling: 250 }).catch(() => console.log(job.id, 'still accumulating'));
        await page.waitForTimeout(800);
        await page.screenshot({ path: join(out, (view?.id ?? job.id) + '-' + shot.id + '.png'), timeout: 900000 });
      }
    }
    console.log(job.id, 'longest passes, ms', JSON.stringify(await page.evaluate(() => Object.entries(globalThis.__passes ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => [k, Math.round(v)]))));
    if (job.count) { await page.evaluate(() => globalThis.__vtCount()); const c = await page.evaluate(async () => { const S = window.__galaxySession, c = structuredClone(S.state().camera); for (let k = 0; k < 6; k++) { const d = structuredClone(c); d.flyPos[0] += 2e-6 * (k + 1); S.setCamera(d); await new Promise(r => setTimeout(r, 400)); } return globalThis.__vtHost.readStats(); }); const [reg, sto, sp, sa] = c.raw; console.log('COUNT', job.id, 'spans', sp, 'samples/span', (sa / sp).toFixed(2), 'region reads/span', (reg / sp).toFixed(2), 'stored reads/span', (sto / sp).toFixed(2), 'caps', c.stepCaps, JSON.stringify(await page.evaluate(() => globalThis.__vtStats.sum))); }
    if (job.shots) { console.log(job.id, 'done', JSON.stringify(await page.evaluate(() => globalThis.__vtStats))); await page.close(); continue; }
    if (job.time) { const v = await page.evaluate(async ([n, wig]) => { const o = [], S = window.__galaxySession, c = structuredClone(S.state().camera); for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) { const d = structuredClone(c); d.flyPos[0] += wig * (1 + (4 * i + k) % 7); S.setCamera(d); await new Promise(r => setTimeout(r, 120)); } o.push(window.__galaxySession.telemetry()?.gpuPasses?.subpasses?.dustVolumeMs ?? 0); } return o.filter(x => x > 0); }, [job.time, job.wiggle ?? 1e-5]); v.sort((a, b) => a - b); console.log('TIME', job.id, 'median', v[v.length >> 1]?.toFixed(1), 'n', v.length, 'min', v[0]?.toFixed(1), 'max', v[v.length - 1]?.toFixed(1), 'different', new Set(v).size); await page.close(); continue; }
    await page.screenshot({ path: join(out, job.id + '.png'), timeout: 900000 });
    writeFileSync(join(out, job.id + '.txt'), JSON.stringify(await page.evaluate(() => window.__galaxySession.telemetry()) ?? null));
    const rows = await page.evaluate(async () => globalThis.__hiiRows ? await globalThis.__hiiRows() : null);
    if (rows) { writeFileSync(join(out, job.id + '.rows.json'), JSON.stringify(rows)); for (const r of rows.slice(0, 6)) console.log(r.id, r.n, r.spitzer.toFixed(1), r.rows.map(x => +x.toPrecision(3)).join(' ')); }
    console.log('starlight', JSON.stringify(await page.evaluate(() => globalThis.__vtLight ?? null)));
    console.log(job.id, notes.length ? '\n  ' + notes.join('\n  ') : '');
    await page.close();
  }
} finally {
  await browser?.close();
  for (const s of servers.values()) await s.close();
}
