// Pictures of the running renderer at any wavelength, through the headless session:
//   node tools/spectrum/capture.mjs OUTPUT_DIR jobs.json
// A job: {id, preset?, params?, camera?, survey?, obs?, bands?: [{um, width?} x3], width?, height?, dpr?, root? (another checkout)}.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { freePort } from './free-port.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildId, guardPage, judge, mayStart, STOPPED } from './gpu-safe/guard.mjs';
import { handMarch } from './gpu-safe/hook.mjs';

const [out, jobFile] = process.argv.slice(2);
if (!jobFile) throw Error('usage: capture.mjs OUTPUT_DIR jobs.json');
if (out !== '--check') mkdirSync(out, { recursive: true });
const here = fileURLToPath(new URL('..', import.meta.url));
const servers = new Map();
async function serve(root) {
  if (servers.has(root)) return servers.get(root).resolvedUrls.local[0];
  const server = await createServer({
    root, configFile: false, envFile: false, cacheDir: join(out, '.vite', String(servers.size)),
    plugins: [ownMarch()], define: { __ROSSE_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) },
    server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, fs: { strict: false } }, logLevel: 'error',
  });
  servers.set(root, server);
  await server.listen();
  return server.resolvedUrls.local[0];
}
// This branch draws its march inside encodeUnits; the shared hook wants the method ksMarch that the shells lane made of it. Same calls, same order.
const ownMarch = () => ({ name: 'own-march', enforce: 'pre', transform(code, id) {
  if (!id.split('?')[0].endsWith('/photometric/dust-volume.ts')) return;
  if (!/\bksMarch\(/.test(code)) {
    const a = code.indexOf('        const kp = { ...this.ksPipes!, ...layers?.pipes };'), end = '          p.dispatchWorkgroupsIndirect(ind, 48);\n        }\n', b = code.indexOf(end, a) + end.length, m = code.lastIndexOf('  private encodeUnits('), at = code.lastIndexOf('  /**', m);
    if (a < 0 || b < a || m < 0) throw Error('own-march: the march is not where it was');
    const body = code.slice(a, b).replace('...layers?.pipes', '...pipes').replace('layers?.bg ?? this.marchBgs[j]!', 'bg');
    if (/\blayers\b|\[j\]|\bb\b *\*/.test(body) || !body.includes('const mBg = bg;')) throw Error('own-march: the march uses something new');
    code = code.slice(0, at) + '  private ksMarch(p: GPUComputePassEncoder, bg: GPUBindGroup, y0: number, rows: number, width: number, pipes?: any): void {\n' + body.replaceAll('this.halfW', 'width') + '  }\n' + code.slice(at, a)
      + '        this.ksMarch(p, layers?.bg ?? this.marchBgs[j]!, y0, rows, this.halfW, layers?.pipes);\n' + code.slice(b);
  }
  return handMarch().transform(code, id);
} });
if (process.argv[2] === '--check') { const id = resolve(process.argv[3], 'src/photometric/dust-volume.ts'), { transformWithEsbuild } = await import('vite'); const out = ownMarch().transform(readFileSync(id, 'utf8'), id).code; await transformWithEsbuild(out, 'x.ts'); console.log('march handed over', out.split('ksMarch(').length - 1, 'places'); process.exit(0); }
// SOFT: a software chip, whose own times mean nothing. PACED with it: the guard's path is tried there, without its limits.
const PACED = !process.env.SOFT || !!process.env.PACED;
/** What the canvas shows, as a PNG. A paced page draws into a texture of its own, so a screenshot would be empty. */
async function shoot(page, path) {
  if (!PACED) return page.screenshot({ path, timeout: 900000 });
  const png = await page.evaluate(async () => {
    const c = [...document.querySelectorAll('canvas')].filter(c => c.width * c.height).sort((a, b) => b.width * b.height - a.width * a.height)[0], d = await globalThis.paced.pixels(c), o = new OffscreenCanvas(c.width, c.height);
    o.getContext('2d').putImageData(new ImageData(d, c.width, c.height), 0, 0);
    const b = new Uint8Array(await (await o.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(t);
  });
  writeFileSync(path, Buffer.from(png, 'base64'));
}
if (PACED) mayStart();
const builds = new Map(), buildOf = (root) => { if (!builds.has(root)) builds.set(root, buildId(join(root, 'src'))); return builds.get(root); };
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', args: [...(process.env.SOFT ? ['--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal']), '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
  // Each pose at a quarter and at half of its size first (gpu-safe/guard.mjs).
  for (const [asked, size] of JSON.parse(readFileSync(jobFile, 'utf8').replaceAll('$LAB', process.env.LAB ?? '')).flatMap((j) => process.env.SOFT ? [[j, 1]] : [[j, 0.25], [j, 0.5], [j, 1]])) {
    const job = size < 1 ? { ...asked, shots: (asked.shots ?? [{ id: 'n' }]).slice(0, 1), views: asked.views?.slice(0, 1), gas: false, count: 0, time: 0 } : asked;
    const page = await browser.newPage({ viewport: { width: Math.round((job.width ?? 1512) * size), height: Math.round((job.height ?? 945) * size) }, deviceScaleFactor: job.dpr ?? 1 });
    const state = !PACED ? null : await guardPage(page, { ...(process.env.SOFT ? { limit: 1e6, stop: 1e7 } : {}), lane: 'nebulae', job: job.id, build: buildOf(job.root ? resolve(job.root) : here), probing: process.env.SOFT ? true : size < 1 && size, end: () => process.exit(STOPPED) });
    const done = async () => { if (!state) return; console.log(job.id, size, 'pace', JSON.stringify(await state.finish())); if (size < 1) judge(await page.evaluate(() => globalThis.paced.costs()), size, { state }); };
    if (process.env.SOFT) await page.addInitScript(() => { const t = window.setTimeout; window.setTimeout = (f, ms, ...a) => t(f, ms === 15000 ? 9e5 : ms, ...a); });
    if (job.noSum) await page.addInitScript(() => { globalThis.__noSum = true; }); if (job.sum) await page.addInitScript(() => { globalThis.__sum = true; });
    // The gas the chip read round the region whose front map was built last (hb_sample), kept so that it can be read back.
    if (job.gas) await page.addInitScript(() => {
      const g = globalThis.__gas = {}, make = GPUDevice.prototype.createBuffer, write = GPUQueue.prototype.writeBuffer;
      GPUDevice.prototype.createBuffer = function (d) { const mine = d.label === 'hii work' || d.label === 'hii state', b = make.call(this, mine ? { ...d, usage: d.usage | GPUBufferUsage.COPY_SRC } : d); if (mine) { g[d.label] = b; g.device = this; } return b; };
      GPUQueue.prototype.writeBuffer = function (b, at, data, ...rest) { if (b.label === 'hii jobs') g.job = new Uint8Array(data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data.slice(0)); return write.call(this, b, at, data, ...rest); };
    });
    if (job.lines) await page.addInitScript((l) => { globalThis.__nebLines = l; }, job.lines);
    page.on('pageerror', (e) => console.error(job.id, e.message));
    page.on('console', (m) => { if (m.text().includes('scene build failed')) { console.log('STOP: no scene', m.text().slice(0, 600)); process.exit(3); } if (m.type() !== 'info' && m.type() !== 'debug' && !m.text().includes('404')) console.error(job.id, m.type(), m.text().slice(0, 1500)); });
    await page.goto(await serve(job.root ? resolve(job.root) : here) + 'headless.html');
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
        if (size === 1) await shoot(page, join(out, (view?.id ?? job.id) + '-' + shot.id + '.png'));
      }
    }
    if (PACED) console.log(job.id, 'dearest work, ms', JSON.stringify(await page.evaluate(() => globalThis.paced.costs().slice(0, 6))));
    if (job.gas) {
      const got = await page.evaluate(async () => {
        const g = globalThis.__gas, S = 32 * 32 * 48 * 4; if (!g.job || !g['hii work']) return null;
        const read = g.device.createBuffer({ size: S + 32, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), e = g.device.createCommandEncoder();
        e.copyBufferToBuffer(g['hii work'], 0, read, 0, S); e.copyBufferToBuffer(g['hii state'], 0, read, S, 32); g.device.queue.submit([e.finish()]);
        await read.mapAsync(GPUMapMode.READ); const v = Array.from(new Float32Array(read.getMappedRange())); read.destroy();
        return { job: Array.from(new Float32Array(g.job.buffer.slice(0, 512))), gas: v.slice(0, S / 4), state: v.slice(S / 4) };
      });
      writeFileSync(join(out, job.id + '.gas.json'), JSON.stringify(got)); console.log(job.id, 'gas', got ? got.gas.length : 'none');
    }
    if (job.count) { await page.evaluate(() => globalThis.__vtCount()); const c = await page.evaluate(async () => { const S = window.__galaxySession, c = structuredClone(S.state().camera); for (let k = 0; k < 6; k++) { const d = structuredClone(c); d.flyPos[0] += 2e-6 * (k + 1); S.setCamera(d); await new Promise(r => setTimeout(r, 400)); } return globalThis.__vtHost.readStats(); }); const [reg, sto, sp, sa] = c.raw; console.log('COUNT', job.id, 'spans', sp, 'samples/span', (sa / sp).toFixed(2), 'region reads/span', (reg / sp).toFixed(2), 'stored reads/span', (sto / sp).toFixed(2), 'caps', c.stepCaps, JSON.stringify(await page.evaluate(() => globalThis.__vtStats.sum))); }
    if (job.shots) { console.log(job.id, 'done', JSON.stringify(await page.evaluate(() => globalThis.__vtStats))); await done(); await page.close(); continue; }
    if (job.time) { const v = await page.evaluate(async ([n, wig]) => { const o = [], S = window.__galaxySession, c = structuredClone(S.state().camera); for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) { const d = structuredClone(c); d.flyPos[0] += wig * (1 + (4 * i + k) % 7); S.setCamera(d); await new Promise(r => setTimeout(r, 120)); } o.push(window.__galaxySession.telemetry()?.gpuPasses?.subpasses?.dustVolumeMs ?? 0); } return o.filter(x => x > 0); }, [job.time, job.wiggle ?? 1e-5]); v.sort((a, b) => a - b); console.log('TIME', job.id, 'median', v[v.length >> 1]?.toFixed(1), 'n', v.length, 'min', v[0]?.toFixed(1), 'max', v[v.length - 1]?.toFixed(1), 'different', new Set(v).size); await done(); await page.close(); continue; }
    await shoot(page, join(out, job.id + '.png'));
    writeFileSync(join(out, job.id + '.txt'), JSON.stringify(await page.evaluate(() => window.__galaxySession.telemetry()) ?? null));
    const rows = await page.evaluate(async () => globalThis.__hiiRows ? await globalThis.__hiiRows() : null);
    if (rows) { writeFileSync(join(out, job.id + '.rows.json'), JSON.stringify(rows)); for (const r of rows.slice(0, 6)) console.log(r.id, r.n, r.spitzer.toFixed(1), r.rows.map(x => +x.toPrecision(3)).join(' ')); }
    console.log('starlight', JSON.stringify(await page.evaluate(() => globalThis.__vtLight ?? null)));
    console.log(job.id, notes.length ? '\n  ' + notes.join('\n  ') : '');
    await done();
    await page.close();
  }
} finally {
  await browser?.close();
  for (const s of servers.values()) await s.close();
}
