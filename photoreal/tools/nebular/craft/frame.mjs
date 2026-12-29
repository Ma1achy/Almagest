// A real frame of one region through the renderer, on software Vulkan (docs/cloud-render.md):
//   node frame.mjs SHEET/10b.json OUT.f32 [size=256] [zoom=1]
// Run it in a working copy whose connect() start-up deadline is raised. Same region and view as the CPU sheet.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const { buildAndServe } = await import(pathToFileURL(path.resolve('tools/perf/lib.mjs')).href);
const [meta, out, sizeArg, zoomArg] = process.argv.slice(2), m = JSON.parse(fs.readFileSync(meta, 'utf8')), size = Number(sizeArg ?? 256), zoom = Number(zoomArg ?? 1);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a); return a.map(x => x / l); };
const fov = 40, D = m.half / zoom / Math.tan(fov * Math.PI / 360) / m.pc, d = m.dir, eye = m.centre.map((x, a) => x - d[a] * D);
const right = unit(cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), up = cross(right, d), start = Date.now(), say = t => console.log(`${((Date.now() - start) / 1000).toFixed(0)} s: ${t}`);
const quat = r => { // rows of a rotation to [x, y, z, w]
  const t = r[0][0] + r[1][1] + r[2][2], w = Math.sqrt(Math.max(0, 1 + t)) / 2;
  if (w > 1e-3) return [(r[2][1] - r[1][2]) / (4 * w), (r[0][2] - r[2][0]) / (4 * w), (r[1][0] - r[0][1]) / (4 * w), w];
  const x = Math.sqrt(Math.max(0, 1 + r[0][0] - r[1][1] - r[2][2])) / 2; return [x, (r[0][1] + r[1][0]) / (4 * x), (r[0][2] + r[2][0]) / (4 * x), 0]; };
const server = await buildAndServe(); say('built');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  page.setDefaultTimeout(1500000);
  page.on('console', c => { if (c.type() === 'error' || c.type() === 'warning') say(`[page] ${c.text().slice(0, 600)}`); });
  await page.addInitScript(() => { const f = GPUQueue.prototype.submit; GPUQueue.prototype.submit = function (...a) { window.lastQueue = this; return f.apply(this, a); };
    const make = GPUDevice.prototype.createBuffer; window.kept = {}; GPUDevice.prototype.createBuffer = function (d) { const b = make.call(this, d); if (d.label === 'vt tables') window.kept = { device: this, tables: b }; return b; }; });
  await page.goto(`${server.url}headless.html`);
  await page.waitForFunction(() => window.__galaxySession, undefined, { timeout: 1500000 }); say('session');
  // A left-handed camera flips the scene's x: its rows carry the flip, and the picture comes out mirrored.
  const winding = await page.evaluate(() => window.__galaxySession.state().camera.winding), back = d.map(x => -x);
  const rows = winding < 0 ? [right.map(x => -x), up, back].map(r => [-r[0], r[1], r[2]]) : [right, up, back];
  await page.evaluate(({ eye, q, fov, size }) => { const s = window.__galaxySession; s.setCameraMode('fly'); s.setCamera({ flyPos: eye, flyQuat: q, fovYDeg: fov, width: size, height: size, flyBankRad: 0, nearClip: 1e-5 }); }, { eye, q: quat(rows), fov, size });
  // A frame counts once the queue has drawn it; stop when the dust has settled or after `most` frames.
  const most = Number(process.env.FRAMES ?? 40);
  let still = 0;
  for (let i = 0, waits = 0; i < most && still < 3 && waits < 60000; i++) {
    const t = await page.evaluate(async () => {
      const s = window.__galaxySession; await new Promise(requestAnimationFrame); await window.lastQueue?.onSubmittedWorkDone();
      const l = s.telemetry(); return { drawn: !!l, busy: !l || !!l.dustAccumulating, mode: s.state().camera.mode, winding: s.state().camera.winding };
    });
    if (!t.drawn) { i--; waits++; await new Promise(ok => setTimeout(ok, 20)); continue; }
    still = t.busy ? 0 : still + 1;
    if (i < 5 || i % 5 === 0) say(`frame ${i} ${JSON.stringify(t)}`);
  }
  if (process.env.ROWS) {
    // The colour rows and every region that holds a map, as the march reads them (hii-march.wgsl).
    const words = await page.evaluate(async () => { const { device, tables } = window.kept, r = device.createBuffer({ size: tables.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), e = device.createCommandEncoder(); e.copyBufferToBuffer(tables, 0, r, 0, tables.size); device.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ); const b = new Uint8Array(r.getMappedRange()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(process.env.ROWS, Buffer.from(words, 'base64')); say('tables read');
    if (process.env.ONLY_ROWS) process.exit(0);
  }
  for (const [wide, name] of process.env.WIDE ? [[1, out], [Number(process.env.WIDE), out.replace(/f32$/, 'wide.f32')]] : [[1, out]]) {
    if (wide !== 1) await page.evaluate(({ eye }) => window.__galaxySession.setCamera({ flyPos: eye }), { eye: m.centre.map((x, a) => x - d[a] * D * wide) });
    const r = await page.evaluate(({ size }) => window.__galaxySession.readback({ width: size, height: size }), { size });
    // The readback counts rows from the bottom.
    const planar = new Float32Array(Uint8Array.from(Buffer.from(r.b64, 'base64')).buffer), n = size * size, rgb = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) rgb[3 * i + c] = planar[c * n + (size - 1 - Math.floor(i / size)) * size + i % size];
    fs.writeFileSync(name, Buffer.from(rgb.buffer));
    fs.writeFileSync(name.replace(/f32$/, 'json'), JSON.stringify({ size, half: m.half / zoom * wide, ageMyr: m.ageMyr, stars: [] }));
    say(`read ${name}`);
  }
  await page.screenshot({ path: out.replace(/f32$/, 'screen.png') });
  say('done');
} finally { await browser.close(); await server.close(); }
